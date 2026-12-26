import { randomBytes, randomUUID } from "node:crypto";
import {
  decryptSecret,
  encryptSecret,
  hashSecret,
  hashToken,
  randomAccessCode,
  randomToken,
  safeEqual,
  verifySecret,
} from "./crypto";
import { sql } from "./db";
import { INACTIVE_MESSAGE, json, readCookie } from "./http";
import { isBlockedStatus, shouldRevokeClientSession } from "./access-status";
import { checkClientAccess, getSetting, setSetting } from "./tracker";
import {
  ensureTeamSeed,
  getTeamMemberById,
  getTeamMemberByUsername,
  normalizeUsername,
  verifyTeamCode,
  type TeamRole,
} from "./team";

export type PortalRole = "admin" | "coach" | "team" | "client";

export type PortalUser = {
  role: PortalRole;
  clientId: string;
  email: string;
  name: string;
  sessionId: string;
  accessCode?: string;
  demo?: boolean;
  username?: string;
  title?: string;
};

export function isInternalRole(role: string): boolean {
  return role === "admin" || role === "coach" || role === "team";
}

type ClientRow = {
  id: string;
  email: string;
  name: string;
  access_hash: string;
  status: string;
  source: string;
  demo: boolean;
  tracker_client_id: string | null;
  last_checked_at: string | Date | null;
};

const SESSION_HOURS = 12;
const CHECK_TTL_MS = 5 * 60 * 1000;
const COACH_EMAILS = new Set(["suraj@salessystembuilder.com", "surajmr134@gmail.com"]);

function published(): boolean {
  return (process.env.CURSOR_APP_ID?.trim() ?? "") !== "";
}

export function coachAccessCode(): string {
  const fromEnv = process.env.CALL_ANALYSER_COACH_ACCESS?.trim() ?? "";
  if (fromEnv) return fromEnv;
  if (!published()) return "LOCAL-COACH-PREVIEW";
  return "";
}

export function isCoachIdentity(email: string): boolean {
  return COACH_EMAILS.has(email.trim().toLowerCase());
}

async function sessionKey(): Promise<Buffer> {
  const existing = await getSetting("session_enc_key");
  if (existing) return Buffer.from(existing, "hex");
  const created = randomBytes(32).toString("hex");
  await sql(
    `insert into portal_settings (key, value) values ('session_enc_key', $1)
     on conflict (key) do nothing`,
    [created],
  );
  const stored = (await getSetting("session_enc_key")) || created;
  return Buffer.from(stored, "hex");
}

export async function sealCode(code: string): Promise<string> {
  return encryptSecret(code, await sessionKey());
}

export async function openCode(payload: string | null | undefined): Promise<string> {
  if (!payload) return "";
  try {
    return decryptSecret(payload, await sessionKey());
  } catch {
    return "";
  }
}

export async function ensurePortalSeed(): Promise<void> {
  const existing = await sql<{ count: string }>(`select count(*)::text as count from portal_clients`);
  if (Number(existing[0]?.count ?? 0) > 0) return;

  const demos = [
    { email: "ananya.demo@htsyndicate.local", name: "Ananya Demo", status: "active" },
    { email: "rohan.demo@htsyndicate.local", name: "Rohan Demo", status: "active" },
  ];
  for (const demo of demos) {
    const code = randomAccessCode();
    await sql(
      `insert into portal_clients (id, email, name, access_hash, status, source, demo)
       values ($1,$2,$3,$4,$5,'demo', true)`,
      [randomUUID(), demo.email, demo.name, hashSecret(code), demo.status],
    );
    await setSetting(`demo_code:${demo.email}`, code);
  }
}

export async function listDemoCodes(): Promise<Array<{ email: string; name: string; code: string; status: string }>> {
  await ensurePortalSeed();
  const clients = await sql<ClientRow>(`select * from portal_clients where demo = true order by name`);
  const out = [];
  for (const client of clients) {
    out.push({
      email: client.email,
      name: client.name,
      code: await getSetting(`demo_code:${client.email}`),
      status: client.status,
    });
  }
  return out;
}

async function upsertTrackerClient(input: {
  email: string;
  name: string;
  code: string;
  status: string;
  trackerClientId?: string;
}): Promise<ClientRow> {
  const existing = await sql<ClientRow>(`select * from portal_clients where email = $1`, [input.email]);
  if (existing[0] && !existing[0].demo) {
    await sql(
      `update portal_clients
       set name = $1, access_hash = $2, status = $3, tracker_client_id = coalesce($4, tracker_client_id),
           last_checked_at = now(), source = 'tracker', demo = false
       where id = $5`,
      [input.name, hashSecret(input.code), input.status, input.trackerClientId ?? null, existing[0].id],
    );
    return {
      ...existing[0],
      name: input.name,
      status: input.status,
      tracker_client_id: input.trackerClientId ?? existing[0].tracker_client_id,
      source: "tracker",
      demo: false,
    };
  }
  const id = existing[0]?.id ?? randomUUID();
  if (existing[0]?.demo) {
    await sql(
      `update portal_clients
       set name = $1, access_hash = $2, status = $3, tracker_client_id = $4, last_checked_at = now(), source = 'tracker', demo = false
       where id = $5`,
      [input.name, hashSecret(input.code), input.status, input.trackerClientId ?? null, id],
    );
  } else {
    await sql(
      `insert into portal_clients (id, email, name, access_hash, status, source, demo, tracker_client_id, last_checked_at)
       values ($1,$2,$3,$4,$5,'tracker', false, $6, now())`,
      [id, input.email, input.name, hashSecret(input.code), input.status, input.trackerClientId ?? null],
    );
  }
  const rows = await sql<ClientRow>(`select * from portal_clients where id = $1`, [id]);
  return rows[0];
}

async function refreshClientAccess(client: ClientRow, code: string, force = false): Promise<ClientRow> {
  if (client.demo) return client;
  const last = client.last_checked_at ? new Date(client.last_checked_at).getTime() : 0;
  if (!force && Date.now() - last < CHECK_TTL_MS) return client;
  if (!code) {
    if (force) throw new Error("Missing client access code.");
    return client;
  }
  try {
    const access = await checkClientAccess(client.email, code);
    if (access.allowed) {
      await sql(
        `update portal_clients
         set status = 'active', tracker_client_id = coalesce($1, tracker_client_id), name = coalesce($2, name), last_checked_at = now(), source = 'tracker'
         where id = $3`,
        [access.clientId ?? null, access.name ?? null, client.id],
      );
      return {
        ...client,
        status: "active",
        tracker_client_id: access.clientId ?? client.tracker_client_id,
        name: access.name ?? client.name,
      };
    }
    if (!shouldRevokeClientSession(access)) {
      await sql(`update portal_clients set last_checked_at = now() where id = $1`, [client.id]);
      return client;
    }
    await sql(
      `update portal_clients
       set status = $1, tracker_client_id = coalesce($2, tracker_client_id), name = coalesce($3, name), last_checked_at = now(), source = 'tracker'
       where id = $4`,
      [access.status, access.clientId ?? null, access.name ?? null, client.id],
    );
    return {
      ...client,
      status: access.status,
      tracker_client_id: access.clientId ?? client.tracker_client_id,
      name: access.name ?? client.name,
    };
  } catch (error) {
    if (force) throw error;
    return client;
  }
}

export async function loginClient(email: string, accessCode: string): Promise<(PortalUser & { token: string }) | Response> {
  await ensurePortalSeed();
  const normalized = email.trim().toLowerCase();
  const code = accessCode.trim();
  const rows = await sql<ClientRow>(`select * from portal_clients where email = $1`, [normalized]);
  const local = rows[0];

  if (local?.demo) {
    if (!verifySecret(code, local.access_hash)) {
      return json({ error: "Email or access code is not recognised." }, 401);
    }
    if (isBlockedStatus(local.status) || local.status.toLowerCase() !== "active") {
      return json({ error: INACTIVE_MESSAGE, revoked: true }, 403);
    }
    return createSession({
      role: "client",
      clientId: local.id,
      email: local.email,
      name: local.name,
      accessCode: code,
      demo: true,
    });
  }

  let access;
  try {
    access = await checkClientAccess(normalized, code);
  } catch {
    return json({ error: "Could not verify HTSyndicate client access right now. Try again shortly." }, 503);
  }
  if (!access.allowed) {
    if (isBlockedStatus(access.status)) return json({ error: INACTIVE_MESSAGE, revoked: true }, 403);
    return json({ error: "Email or access code is not recognised." }, 401);
  }
  const client = await upsertTrackerClient({
    email: access.email?.trim().toLowerCase() || normalized,
    name: access.name?.trim() || local?.name || normalized,
    code,
    status: "active",
    trackerClientId: access.clientId,
  });
  return createSession({
    role: "client",
    clientId: client.id,
    email: client.email,
    name: client.name,
    accessCode: code,
    demo: false,
  });
}

async function surajMember() {
  await ensureTeamSeed();
  const member = await getTeamMemberByUsername("suraj");
  if (!member) throw new Error("Suraj admin account is not ready.");
  return member;
}

async function teamSession(member: { id: string; username: string; name: string; role: TeamRole; title: string }) {
  return createSession({
    role: member.role,
    clientId: member.id,
    email: member.username,
    name: member.name,
    username: member.username,
    title: member.title,
  });
}

export async function loginTeam(username: string, accessCode: string): Promise<(PortalUser & { token: string }) | Response> {
  await ensureTeamSeed();
  const code = accessCode.trim();
  const handle = normalizeUsername(username);
  const master = coachAccessCode();
  if (master && code && safeEqual(code, master) && (handle === "" || handle === "suraj")) {
    return teamSession(await surajMember());
  }
  if (!handle) return json({ error: "Enter the team username." }, 400);
  const member = await getTeamMemberByUsername(handle);
  if (!member || !(await verifyTeamCode(member, code))) {
    return json({ error: "Team username or access code is not recognised." }, 401);
  }
  if (member.status !== "active") {
    return json({ error: "This team login is disabled. Ask Suraj to restore it." }, 403);
  }
  return teamSession(member);
}

export async function loginCoachIdentity(email: string, name: string): Promise<PortalUser & { token: string }> {
  void email;
  void name;
  return teamSession(await surajMember());
}

async function createSession(
  input: Omit<PortalUser, "sessionId">,
): Promise<PortalUser & { token: string }> {
  const token = randomToken();
  const sessionId = randomUUID();
  const expires = new Date(Date.now() + SESSION_HOURS * 60 * 60 * 1000).toISOString();
  const sealed = input.accessCode ? await sealCode(input.accessCode) : null;
  await sql(
    `insert into portal_sessions (id, token_hash, role, client_id, email, name, expires_at, access_code_enc)
     values ($1,$2,$3,$4,$5,$6,$7,$8)`,
    [sessionId, hashToken(token), input.role, input.clientId, input.email, input.name, expires, sealed],
  );
  return { ...input, sessionId, token };
}

export async function destroySession(request: Request): Promise<void> {
  const token = readCookie(request, "hts_session");
  if (!token) return;
  await sql(`delete from portal_sessions where token_hash = $1`, [hashToken(token)]);
}

export async function requirePortal(
  request: Request,
  role?: "coach" | "client" | "internal" | "admin",
): Promise<PortalUser | Response> {
  await ensurePortalSeed();
  await ensureTeamSeed();
  const token = readCookie(request, "hts_session");
  if (!token) return json({ error: "Sign in to the HTSyndicate client portal." }, 401);
  const rows = await sql<{
    id: string;
    role: PortalRole;
    client_id: string;
    email: string;
    name: string;
    checked_at: string | Date;
    expires_at: string | Date;
    access_code_enc: string | null;
  }>(
    `select id, role, client_id, email, name, checked_at, expires_at, access_code_enc from portal_sessions where token_hash = $1`,
    [hashToken(token)],
  );
  const session = rows[0];
  if (!session || new Date(session.expires_at).getTime() < Date.now()) {
    if (session) await sql(`delete from portal_sessions where id = $1`, [session.id]);
    return json({ error: "Sign in to the HTSyndicate client portal." }, 401);
  }

  let accessCode = "";
  let demo = false;
  let username: string | undefined;
  let title: string | undefined;
  let liveRole = session.role;
  let liveName = session.name;
  let liveClientId = session.client_id;

  if (session.role === "client") {
    const clients = await sql<ClientRow>(`select * from portal_clients where id = $1`, [session.client_id]);
    const client = clients[0];
    if (!client) {
      await sql(`delete from portal_sessions where id = $1`, [session.id]);
      return json({ error: INACTIVE_MESSAGE, revoked: true }, 403);
    }
    demo = Boolean(client.demo);
    accessCode = await openCode(session.access_code_enc);
    const checkedAt = new Date(session.checked_at).getTime();
    const fresh = Date.now() - checkedAt < CHECK_TTL_MS ? client : await refreshClientAccess(client, accessCode);
    if (Date.now() - checkedAt >= CHECK_TTL_MS) {
      await sql(`update portal_sessions set checked_at = now() where id = $1`, [session.id]);
    }
    if (isBlockedStatus(fresh.status)) {
      await sql(`delete from portal_sessions where client_id = $1`, [client.id]);
      return json({ error: INACTIVE_MESSAGE, revoked: true }, 403);
    }
  } else if (isInternalRole(session.role) || session.client_id.startsWith("coach:")) {
    let member = await getTeamMemberById(session.client_id);
    const legacyCoachSession =
      !member && (session.role === "coach" || session.client_id.startsWith("coach:"));
    if (legacyCoachSession) {
      member = await getTeamMemberByUsername("suraj");
    }
    if (!member || member.status !== "active") {
      await sql(`delete from portal_sessions where id = $1`, [session.id]);
      return json({ error: "This team login is disabled. Ask Suraj to restore it.", revoked: true }, 403);
    }
    liveRole = member.role;
    liveName = member.name;
    liveClientId = member.id;
    username = member.username;
    title = member.title;
    if (session.client_id !== member.id || session.role !== member.role) {
      await sql(`update portal_sessions set client_id = $1, role = $2, email = $3, name = $4 where id = $5`, [
        member.id,
        member.role,
        member.username,
        member.name,
        session.id,
      ]);
    }
  } else {
    await sql(`delete from portal_sessions where id = $1`, [session.id]);
    return json({ error: "Sign in to the HTSyndicate client portal." }, 401);
  }

  if (role === "client" && liveRole !== "client") return json({ error: "This room is for client practice." }, 403);
  if (role === "internal" && !isInternalRole(liveRole)) return json({ error: "This room is for the coaching team." }, 403);
  if (role === "coach" && !isInternalRole(liveRole)) return json({ error: "This room is for the coaching team." }, 403);
  if (role === "admin" && liveRole !== "admin") return json({ error: "This room is for Suraj." }, 403);

  return {
    role: liveRole,
    clientId: liveClientId,
    email: isInternalRole(liveRole) ? username || session.email : session.email,
    name: liveName,
    sessionId: session.id,
    accessCode: accessCode || undefined,
    demo,
    username,
    title,
  };
}

export function isPortalUser(value: PortalUser | Response): value is PortalUser {
  return !(value instanceof Response);
}

export async function createClientAccount(input: {
  email: string;
  name: string;
  status?: string;
}): Promise<{ id: string; email: string; name: string; accessCode: string }> {
  const email = input.email.trim().toLowerCase();
  if (!email.includes("@")) throw new Error("Enter a valid client email.");
  const existing = await sql<{ id: string }>(`select id from portal_clients where email = $1`, [email]);
  if (existing[0]) throw new Error("That client email already has a portal login.");
  const accessCode = randomAccessCode();
  const id = randomUUID();
  await sql(
    `insert into portal_clients (id, email, name, access_hash, status, source, demo)
     values ($1,$2,$3,$4,$5,'local', false)`,
    [id, email, input.name.trim(), hashSecret(accessCode), input.status ?? "active"],
  );
  return { id, email, name: input.name.trim(), accessCode };
}

export async function setClientStatus(clientId: string, status: string): Promise<void> {
  await sql(`update portal_clients set status = $1, last_checked_at = now() where id = $2`, [status, clientId]);
}
