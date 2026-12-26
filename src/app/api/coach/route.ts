import { clientAnalytics, groupAnalytics } from "@/lib/analytics";
import { assertSameOrigin, json } from "@/lib/http";
import {
  createClientAccount,
  isInternalRole,
  isPortalUser,
  listDemoCodes,
  requirePortal,
  setClientStatus,
} from "@/lib/portal";
import { sql } from "@/lib/db";
import { trackerConfig } from "@/lib/tracker";
import { flushSyncQueue } from "@/lib/telemetry";
import { allowRequest } from "@/lib/rate-limit";
import {
  addTeamMember,
  listTeamAccess,
  rotateTeamCode,
  setSurajAdminCode,
  setTeamStatus,
  teamAnalytics,
  teamMemberAnalytics,
} from "@/lib/team";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const user = await requirePortal(request, "internal");
  if (!isPortalUser(user)) return user;
  const url = new URL(request.url);
  const clientId = url.searchParams.get("clientId");
  const teamId = url.searchParams.get("teamId");
  if (clientId) {
    const profile = await clientAnalytics(clientId);
    if (!profile) return json({ error: "Client not found." }, 404);
    return json(profile);
  }
  if (teamId) {
    if (user.role !== "admin" && user.role !== "coach") {
      return json({ error: "Team analytics are for coaches and admin." }, 403);
    }
    const profile = await teamMemberAnalytics(teamId);
    if (!profile) return json({ error: "Team member not found." }, 404);
    return json(profile);
  }
  const tracker = await trackerConfig();
  const sync = await sql<{ status: string; count: string }>(
    `select status, count(*)::text as count from sync_queue group by status`,
  );
  const canManage = user.role === "admin";
  return json({
    viewer: {
      role: user.role,
      name: user.name,
      username: user.username ?? "",
      canManageClients: canManage,
      canViewTeam: user.role === "admin" || user.role === "coach",
      canManageTeam: canManage,
    },
    group: await groupAnalytics(),
    team: user.role === "admin" || user.role === "coach" ? await teamAnalytics() : null,
    teamAccess: canManage ? await listTeamAccess() : [],
    demoClients: canManage ? await listDemoCodes() : [],
    tracker: {
      connected: tracker.configured,
      source: tracker.source,
    },
    sync: Object.fromEntries(sync.map((row) => [row.status, Number(row.count)])),
  });
}

export async function POST(request: Request) {
  const blocked = assertSameOrigin(request);
  if (blocked) return blocked;
  const user = await requirePortal(request, "internal");
  if (!isPortalUser(user) || !isInternalRole(user.role)) return isPortalUser(user) ? json({ error: "This room is for the coaching team." }, 403) : user;
  if (!(await allowRequest(`coach:${user.sessionId}`, 40, 15 * 60 * 1000))) {
    return json({ error: "Too many coach actions. Wait a few minutes." }, 429);
  }
  if (user.role !== "admin") return json({ error: "Only Suraj can change client or team access." }, 403);
  const body = (await request.json().catch(() => null)) as {
    action?: string;
    email?: string;
    name?: string;
    clientId?: string;
    status?: string;
    memberId?: string;
    username?: string;
    role?: string;
    title?: string;
    code?: string;
  } | null;

  if (body?.action === "create-client") {
    if (!body.email || !body.name) return json({ error: "Enter client name and email." }, 400);
    try {
      const created = await createClientAccount({ email: body.email, name: body.name });
      return json(created);
    } catch (error) {
      return json({ error: error instanceof Error ? error.message : "Could not create that client login." }, 400);
    }
  }

  if (body?.action === "set-status") {
    if (!body.clientId || !body.status) return json({ error: "Choose a client and status." }, 400);
    await setClientStatus(body.clientId, body.status);
    return json({ ok: true });
  }

  if (body?.action === "simulate-cancel") {
    const demos = await listDemoCodes();
    const target = demos.find((item) => item.email.startsWith("rohan.demo@")) ?? demos[0];
    if (!target) return json({ error: "No demo client is available." }, 400);
    const rows = await sql<{ id: string }>(`select id from portal_clients where email = $1`, [target.email]);
    if (!rows[0]) return json({ error: "Demo client missing." }, 404);
    await setClientStatus(rows[0].id, "cancelled");
    return json({ ok: true, email: target.email, status: "cancelled" });
  }

  if (body?.action === "restore-demo") {
    const rows = await sql<{ id: string }>(`select id from portal_clients where demo = true`);
    for (const row of rows) await setClientStatus(row.id, "active");
    return json({ ok: true });
  }

  if (body?.action === "flush-sync") {
    return json(await flushSyncQueue());
  }

  if (body?.action === "set-admin-code") {
    try {
      return json(await setSurajAdminCode(body.code ?? ""));
    } catch (error) {
      return json({ error: error instanceof Error ? error.message : "Could not set the admin code." }, 400);
    }
  }

  if (body?.action === "rotate-team-code") {
    if (!body.memberId) return json({ error: "Choose a team member." }, 400);
    try {
      return json(await rotateTeamCode(body.memberId));
    } catch (error) {
      return json({ error: error instanceof Error ? error.message : "Could not rotate that code." }, 400);
    }
  }

  if (body?.action === "set-team-status") {
    if (!body.memberId || (body.status !== "active" && body.status !== "disabled")) {
      return json({ error: "Choose a team member and status." }, 400);
    }
    try {
      await setTeamStatus(body.memberId, body.status);
      return json({ ok: true });
    } catch (error) {
      return json({ error: error instanceof Error ? error.message : "Could not update that team login." }, 400);
    }
  }

  if (body?.action === "add-team-member") {
    try {
      return json(
        await addTeamMember({
          name: body.name ?? "",
          username: body.username ?? "",
          role: body.role ?? "team",
          title: body.title ?? "",
        }),
      );
    } catch (error) {
      return json({ error: error instanceof Error ? error.message : "Could not add that team member." }, 400);
    }
  }

  return json({ error: "Unknown coach action." }, 400);
}
