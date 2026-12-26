import { randomBytes, randomUUID } from "node:crypto";
import { hashSecret, verifySecret } from "./crypto";
import { sql } from "./db";
import { openCode, sealCode } from "./portal";

export type TeamRole = "admin" | "coach" | "team";
export type TeamStatus = "active" | "disabled";

export type TeamMember = {
  id: string;
  username: string;
  name: string;
  role: TeamRole;
  title: string;
  status: TeamStatus;
  access_hash: string;
  access_code_enc: string;
};

const SEED: Array<{ username: string; name: string; role: TeamRole; title: string }> = [
  { username: "suraj", name: "Suraj More", role: "admin", title: "Founder & God of Sales" },
  { username: "pawan", name: "Pawan Madhuriya", role: "coach", title: "Head Business Coach" },
  { username: "shivani.sahu", name: "Shivani Sahu", role: "team", title: "Closer (Internal Employee)" },
  { username: "prananjay", name: "Prananjay", role: "team", title: "Closer" },
  { username: "anjali.yadav", name: "Anjali Yadav", role: "team", title: "Setter (Internal Team & Client)" },
  { username: "ritesh", name: "Ritesh Madhuriya", role: "coach", title: "Head of Ads & Funnels" },
];

const ROLES = new Set<TeamRole>(["admin", "coach", "team"]);

export function randomTeamCode(): string {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = randomBytes(8);
  return `HTS-TEAM-${Array.from(bytes, (byte) => alphabet[byte % alphabet.length]).join("")}`;
}

export function isTeamRole(value: string): value is TeamRole {
  return ROLES.has(value as TeamRole);
}

export function normalizeUsername(value: string): string {
  return value.trim().toLowerCase();
}

export function validUsername(value: string): boolean {
  return /^[a-z0-9._-]{2,40}$/.test(value);
}

export async function ensureTeamSeed(): Promise<void> {
  for (const member of SEED) {
    const existing = await sql<{ id: string }>(`select id from team_members where username = $1`, [member.username]);
    if (existing[0]) continue;
    const code = randomTeamCode();
    await sql(
      `insert into team_members (id, username, name, role, title, status, access_hash, access_code_enc)
       values ($1,$2,$3,$4,$5,'active',$6,$7)`,
      [randomUUID(), member.username, member.name, member.role, member.title, hashSecret(code), await sealCode(code)],
    );
  }
}

export async function getTeamMemberByUsername(username: string): Promise<TeamMember | null> {
  const rows = await sql<TeamMember>(`select * from team_members where username = $1`, [normalizeUsername(username)]);
  return rows[0] ?? null;
}

export async function getTeamMemberById(id: string): Promise<TeamMember | null> {
  const rows = await sql<TeamMember>(`select * from team_members where id = $1`, [id]);
  return rows[0] ?? null;
}

export async function verifyTeamCode(member: TeamMember, code: string): Promise<boolean> {
  return verifySecret(code.trim(), member.access_hash);
}

export async function listTeamAccess(): Promise<
  Array<{
    id: string;
    username: string;
    name: string;
    role: TeamRole;
    title: string;
    status: TeamStatus;
    code: string;
  }>
> {
  await ensureTeamSeed();
  const rows = await sql<TeamMember>(`select * from team_members order by name`);
  const out = [];
  for (const row of rows) {
    out.push({
      id: row.id,
      username: row.username,
      name: row.name,
      role: row.role,
      title: row.title,
      status: row.status,
      code: await openCode(row.access_code_enc),
    });
  }
  return out;
}

export async function setSurajAdminCode(code: string): Promise<{ username: string; code: string }> {
  const next = code.trim();
  if (next.length < 8) throw new Error("Use at least 8 characters for the admin code.");
  if (next.length > 80) throw new Error("Keep the admin code under 80 characters.");
  await ensureTeamSeed();
  const member = await getTeamMemberByUsername("suraj");
  if (!member) throw new Error("Suraj admin account is not ready.");
  await sql(
    `update team_members set access_hash = $1, access_code_enc = $2, updated_at = now() where id = $3`,
    [hashSecret(next), await sealCode(next), member.id],
  );
  return { username: "suraj", code: next };
}

export async function rotateTeamCode(memberId: string): Promise<{ username: string; code: string }> {
  const member = await getTeamMemberById(memberId);
  if (!member) throw new Error("Team member not found.");
  const code = randomTeamCode();
  await sql(
    `update team_members set access_hash = $1, access_code_enc = $2, updated_at = now() where id = $3`,
    [hashSecret(code), await sealCode(code), member.id],
  );
  await sql(`delete from portal_sessions where client_id = $1`, [member.id]);
  return { username: member.username, code };
}

export async function setTeamStatus(memberId: string, status: TeamStatus): Promise<void> {
  const member = await getTeamMemberById(memberId);
  if (!member) throw new Error("Team member not found.");
  if (member.username === "suraj" && status === "disabled") {
    throw new Error("Suraj's admin login stays available.");
  }
  await sql(`update team_members set status = $1, updated_at = now() where id = $2`, [status, member.id]);
  if (status === "disabled") {
    await sql(`delete from portal_sessions where client_id = $1`, [member.id]);
  }
}

export async function addTeamMember(input: {
  name: string;
  username: string;
  role: string;
  title: string;
}): Promise<{ id: string; username: string; name: string; role: TeamRole; title: string; code: string }> {
  const name = input.name.trim();
  const username = normalizeUsername(input.username);
  const title = input.title.trim();
  if (!name) throw new Error("Enter the team member's name.");
  if (!validUsername(username)) throw new Error("Use a short username with letters, numbers, dots, or hyphens.");
  if (!isTeamRole(input.role)) throw new Error("Choose admin, coach, or team.");
  if (!title) throw new Error("Enter a title.");
  const existing = await getTeamMemberByUsername(username);
  if (existing) throw new Error("That username is already in use.");
  const code = randomTeamCode();
  const id = randomUUID();
  await sql(
    `insert into team_members (id, username, name, role, title, status, access_hash, access_code_enc)
     values ($1,$2,$3,$4,$5,'active',$6,$7)`,
    [id, username, name, input.role, title, hashSecret(code), await sealCode(code)],
  );
  return { id, username, name, role: input.role, title, code };
}

type EventRow = {
  client_id: string;
  activity_type: string;
  score: number | null;
  duration_minutes: string | number;
  blind_spots: string;
  created_at: string | Date;
};

export async function teamRollup(memberId: string) {
  const events = await sql<EventRow>(
    `select client_id, activity_type, score, duration_minutes, blind_spots, created_at
     from practice_events
     where client_id = $1 and actor_type = 'internal_team'
     order by created_at asc`,
    [memberId],
  );
  const scored = events.filter((event) => event.activity_type !== "feedback_applied" && event.score !== null);
  const steps = await sql<{ done: boolean }>(`select done from action_steps where owner_sub = $1`, [memberId]);
  const applied = steps.filter((step) => step.done).length;
  const hours = events.reduce((sum, event) => sum + Number(event.duration_minutes || 0), 0) / 60;
  return {
    hours: Math.round(hours * 100) / 100,
    reps: scored.length,
    averageScore: scored.length
      ? Math.round(scored.reduce((sum, event) => sum + Number(event.score), 0) / scored.length)
      : 0,
    firstScore: scored[0] ? Number(scored[0].score) : null,
    latestScore: scored.length ? Number(scored[scored.length - 1].score) : null,
    feedbackAppliedCount: applied,
    feedbackTotalCount: steps.length,
    feedbackAppliedPct: steps.length ? Math.round((applied / steps.length) * 100) : 0,
  };
}

export async function teamAnalytics() {
  await ensureTeamSeed();
  const members = await sql<TeamMember>(`select * from team_members order by name`);
  const events = await sql<EventRow>(
    `select client_id, activity_type, score, duration_minutes, blind_spots, created_at
     from practice_events where actor_type = 'internal_team' order by created_at asc`,
  );
  const scored = events.filter((event) => event.activity_type !== "feedback_applied" && event.score !== null);
  const hours = events.reduce((sum, event) => sum + Number(event.duration_minutes || 0), 0) / 60;
  const leaderboard = [];
  for (const member of members) {
    const rollup = await teamRollup(member.id);
    const improvement =
      rollup.firstScore !== null && rollup.latestScore !== null ? rollup.latestScore - rollup.firstScore : 0;
    leaderboard.push({
      id: member.id,
      name: member.name,
      username: member.username,
      role: member.role,
      title: member.title,
      status: member.status,
      ...rollup,
      improvement,
    });
  }
  const improvements = leaderboard.filter((row) => row.firstScore !== null && row.latestScore !== null);
  const feedbackApplied = leaderboard.reduce((sum, row) => sum + row.feedbackAppliedCount, 0);
  const feedbackTotal = leaderboard.reduce((sum, row) => sum + row.feedbackTotalCount, 0);
  return {
    totalHours: Math.round(hours * 100) / 100,
    totalReps: scored.length,
    averageScore: scored.length
      ? Math.round(scored.reduce((sum, event) => sum + Number(event.score), 0) / scored.length)
      : 0,
    averageImprovement: improvements.length
      ? Math.round(improvements.reduce((sum, row) => sum + row.improvement, 0) / improvements.length)
      : 0,
    feedbackAppliedPct: feedbackTotal ? Math.round((feedbackApplied / feedbackTotal) * 100) : 0,
    graph: scored.map((event) => ({
      date: new Date(event.created_at).toISOString(),
      score: Number(event.score),
    })),
    leaderboard,
  };
}

export async function teamMemberAnalytics(memberId: string) {
  const member = await getTeamMemberById(memberId);
  if (!member) return null;
  const rollup = await teamRollup(memberId);
  const events = await sql<EventRow>(
    `select client_id, activity_type, score, duration_minutes, blind_spots, created_at
     from practice_events
     where client_id = $1 and actor_type = 'internal_team' and activity_type <> 'feedback_applied'
     order by created_at asc`,
    [memberId],
  );
  const spots = new Map<string, number>();
  for (const event of events) {
    const labels = JSON.parse(event.blind_spots || "[]") as string[];
    for (const label of labels) spots.set(label, (spots.get(label) ?? 0) + 1);
  }
  const records = await sql<{
    id: string;
    kind: string;
    call_type: string;
    score: number;
    title: string;
    duration_minutes: string | number | null;
    created_at: string | Date;
  }>(
    `select id, kind, call_type, score, title, duration_minutes, created_at
     from call_records where owner_sub = $1 order by created_at desc limit 40`,
    [memberId],
  );
  return {
    member: {
      id: member.id,
      name: member.name,
      username: member.username,
      role: member.role,
      title: member.title,
      status: member.status,
    },
    ...rollup,
    improvement:
      rollup.firstScore !== null && rollup.latestScore !== null ? rollup.latestScore - rollup.firstScore : 0,
    graph: events
      .filter((event) => event.score !== null)
      .map((event) => ({
        date: new Date(event.created_at).toISOString(),
        score: Number(event.score),
        activity: event.activity_type,
      })),
    blindSpots: [...spots.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([label, count]) => ({ label, count })),
    history: records.map((record) => ({
      id: record.id,
      kind: record.kind,
      callType: record.call_type,
      score: Number(record.score),
      title: record.title,
      durationMinutes: Number(record.duration_minutes ?? 0),
      createdAt: new Date(record.created_at).toISOString(),
    })),
  };
}
