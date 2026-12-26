import { sql } from "@/lib/db";
import { transcriptFromTurns } from "@/lib/engine/analyze";
import { analyzeWithEngine } from "@/lib/engine/llm";
import { getPersona } from "@/lib/engine/personas";
import type { MockState } from "@/lib/engine/types";
import { assertSameOrigin, json } from "@/lib/http";
import { isPortalUser, requirePortal } from "@/lib/portal";
import { allowRequest } from "@/lib/rate-limit";
import { saveRecord } from "@/lib/records";
import { logPracticeEvent } from "@/lib/telemetry";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(request: Request) {
  const blocked = assertSameOrigin(request);
  if (blocked) return blocked;
  const user = await requirePortal(request);
  if (!isPortalUser(user)) return user;
  if (user.role !== "client" && user.role !== "admin" && user.role !== "coach" && user.role !== "team") {
    return json({ error: "Sign in to finish the practice call." }, 403);
  }
  if (!(await allowRequest(`debrief:${user.clientId}`, 20, 60 * 60 * 1000))) {
    return json({ error: "Review limit reached for this hour." }, 429);
  }

  const body = (await request.json().catch(() => null)) as { sessionId?: string } | null;
  const sessionId = body?.sessionId ?? "";
  const rows = await sql<{
    state_json: string;
    call_type: "setting" | "closing";
    persona_id: string;
    difficulty: string;
    niche: string | null;
    status: string;
    created_at: string | Date;
  }>(
    `select state_json, call_type, persona_id, difficulty, niche, status, created_at from mock_sessions where id = $1 and owner_sub = $2`,
    [sessionId, user.clientId],
  );
  const row = rows[0];
  if (!row) return json({ error: "Practice call not found." }, 404);

  const state = JSON.parse(row.state_json) as MockState;
  const persona = getPersona(row.persona_id);
  const transcript = transcriptFromTurns(state.history);
  if (state.history.filter((item) => item.role === "rep").length < 1) {
    return json({ error: "Say at least one line before you end the call." }, 400);
  }

  const result = await analyzeWithEngine({
    transcript,
    callType: row.call_type,
    niche: row.niche ?? "",
    prospectType: persona?.type ?? "auto",
  });
  // The prospect said it on the call, so the review doesn't have to guess how it ended.
  if (state.outcome === "yes" || state.outcome === "no") result.ending = state.outcome;
  if (state.outcome === "think") result.ending = "open-loop";
  const durationMinutes = Math.max(
    0.2,
    Math.round(((Date.now() - new Date(row.created_at).getTime()) / 60000) * 10) / 10,
  );

  const id = await saveRecord({
    owner: user.clientId,
    kind: "mock",
    callType: row.call_type,
    niche: row.niche ?? "",
    prospectType: result.prospectType,
    personaId: row.persona_id,
    difficulty: row.difficulty,
    title: `Practice call with ${persona?.name ?? "Prospect"}`,
    transcript,
    result,
    durationMinutes,
  });
  const weakest = [...result.stages].sort((a, b) => a.score / a.max - b.score / b.max)[0];
  await logPracticeEvent({
    user,
    activityType: "mock_call",
    callType: row.call_type,
    prospectType: result.prospectType,
    difficulty: row.difficulty,
    score: result.overallScore,
    durationMinutes,
    blindSpots: weakest ? [weakest.label] : [],
    weakMoments: result.moments.slice(0, 3).map((moment) => moment.issue),
    feedbackTotalCount: result.actions.length,
    recordId: id,
  });

  await sql(
    `update mock_sessions set status = 'closed', updated_at = now() where id = $1 and owner_sub = $2`,
    [sessionId, user.clientId],
  );

  return json({ id, result, transcript, outcome: state.outcome, durationMinutes });
}
