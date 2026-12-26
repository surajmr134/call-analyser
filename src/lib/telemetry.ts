import { randomUUID } from "node:crypto";
import { sql } from "./db";
import { openCode, sealCode, type PortalUser } from "./portal";
import { logCallAnalyser, trackerConfig } from "./tracker";

export type PracticeEventInput = {
  user: PortalUser;
  activityType: "mock_call" | "call_audit" | "feedback_applied";
  callType?: string;
  prospectType?: string;
  difficulty?: string;
  score?: number;
  durationMinutes: number;
  blindSpots?: string[];
  weakMoments?: string[];
  feedbackAppliedCount?: number;
  feedbackTotalCount?: number;
  recordId?: string;
};

export async function clientRollup(clientId: string) {
  const events = await sql<{
    activity_type: string;
    score: number | null;
    duration_minutes: string | number;
    created_at: string | Date;
  }>(
    `select activity_type, score, duration_minutes, created_at
     from practice_events where client_id = $1 and actor_type = 'client' order by created_at asc`,
    [clientId],
  );
  const scored = events.filter((event) => event.activity_type !== "feedback_applied" && event.score !== null);
  const steps = await sql<{ done: boolean }>(`select done from action_steps where owner_sub = $1`, [clientId]);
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

export async function logPracticeEvent(input: PracticeEventInput): Promise<string> {
  const id = randomUUID();
  const actorType = input.user.role === "client" ? "client" : "internal_team";
  const rollup = actorType === "client" ? await clientRollup(input.user.clientId) : null;
  await sql(
    `insert into practice_events
      (id, client_id, client_email, client_name, activity_type, call_type, prospect_type, difficulty, score,
       duration_minutes, blind_spots, weak_moments, feedback_applied_count, feedback_total_count, record_id, payload_json, sync_status, actor_type)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,'pending',$17)`,
    [
      id,
      input.user.clientId,
      input.user.email,
      input.user.name,
      input.activityType,
      input.callType ?? null,
      input.prospectType ?? null,
      input.difficulty ?? null,
      input.score ?? null,
      input.durationMinutes,
      JSON.stringify(input.blindSpots ?? []),
      JSON.stringify(input.weakMoments ?? []),
      input.feedbackAppliedCount ?? rollup?.feedbackAppliedCount ?? 0,
      input.feedbackTotalCount ?? rollup?.feedbackTotalCount ?? 0,
      input.recordId ?? null,
      JSON.stringify({ rollup }),
      actorType,
    ],
  );
  await enqueueSync(id, input.user);
  return id;
}

async function enqueueSync(eventId: string, user: PortalUser): Promise<void> {
  if (user.role !== "client" || user.demo || !user.accessCode) {
    await sql(`update practice_events set sync_status = 'local' where id = $1`, [eventId]);
    return;
  }
  const event = await sql<{
    activity_type: string;
    call_type: string | null;
    duration_minutes: string | number;
    score: number | null;
    feedback_applied_count: number;
    feedback_total_count: number;
    prospect_type: string | null;
    blind_spots: string;
    created_at: string | Date;
  }>(
    `select activity_type, call_type, duration_minutes, score, feedback_applied_count, feedback_total_count,
            prospect_type, blind_spots, created_at
     from practice_events where id = $1`,
    [eventId],
  );
  const row = event[0];
  if (!row) return;
  const payload = {
    email: user.email,
    code_enc: await sealCode(user.accessCode),
    activity_type: row.activity_type,
    call_type: row.call_type,
    duration_minutes: Number(row.duration_minutes || 0),
    score: row.score,
    feedback_applied: Number(row.feedback_applied_count || 0),
    feedback_total: Number(row.feedback_total_count || 0),
    prospect_type: row.prospect_type,
    blind_spots: JSON.parse(row.blind_spots || "[]") as string[],
    created_at: new Date(row.created_at).toISOString(),
  };
  const queueId = randomUUID();
  await sql(
    `insert into sync_queue (id, event_id, payload_json, status) values ($1,$2,$3,'pending')`,
    [queueId, eventId, JSON.stringify(payload)],
  );
  await flushSyncQueue();
}

export async function flushSyncQueue(): Promise<{ synced: number; failed: number; pending: number }> {
  const config = await trackerConfig();
  if (!config.configured) {
    const pending = await sql<{ count: string }>(`select count(*)::text as count from sync_queue where status = 'pending'`);
    return { synced: 0, failed: 0, pending: Number(pending[0]?.count ?? 0) };
  }
  const rows = await sql<{ id: string; event_id: string | null; payload_json: string; attempts: number }>(
    `select id, event_id, payload_json, attempts from sync_queue where status = 'pending' order by created_at asc limit 10`,
  );
  let synced = 0;
  let failed = 0;
  for (const row of rows) {
    try {
      const payload = JSON.parse(row.payload_json) as {
        email: string;
        code?: string;
        code_enc?: string;
        activity_type: string;
        call_type?: string | null;
        duration_minutes: number;
        score?: number | null;
        feedback_applied: number;
        feedback_total: number;
        prospect_type?: string | null;
        blind_spots: string[];
        created_at: string;
      };
      const code = payload.code_enc ? await openCode(payload.code_enc) : payload.code ?? "";
      if (!code) throw new Error("Missing client access code for tracker sync.");
      await logCallAnalyser({ ...payload, code });
      await sql(`update sync_queue set status = 'synced', updated_at = now() where id = $1`, [row.id]);
      if (row.event_id) await sql(`update practice_events set sync_status = 'synced' where id = $1`, [row.event_id]);
      synced += 1;
    } catch (error) {
      const message = error instanceof Error ? error.message : "Sync failed";
      const attempts = Number(row.attempts) + 1;
      await sql(
        `update sync_queue set attempts = $1, last_error = $2, status = $3, updated_at = now() where id = $4`,
        [attempts, message.slice(0, 240), attempts >= 5 ? "failed" : "pending", row.id],
      );
      if (row.event_id) {
        await sql(`update practice_events set sync_status = $1 where id = $2`, [
          attempts >= 5 ? "failed" : "pending",
          row.event_id,
        ]);
      }
      failed += 1;
    }
  }
  const pending = await sql<{ count: string }>(`select count(*)::text as count from sync_queue where status = 'pending'`);
  return { synced, failed, pending: Number(pending[0]?.count ?? 0) };
}

export function estimateAuditMinutes(transcript: string): number {
  const words = transcript.trim().split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.round((words / 130) * 10) / 10);
}
