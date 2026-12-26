import { analyzeWithEngine } from "@/lib/engine/llm";
import { stripCaptionMarkup } from "@/lib/engine/parse";
import { SAMPLE_META } from "@/lib/engine/samples";
import type { CallType, ProspectChoice } from "@/lib/engine/types";
import { assertSameOrigin, json } from "@/lib/http";
import { isPortalUser, requirePortal } from "@/lib/portal";
import { allowRequest } from "@/lib/rate-limit";
import { saveRecord } from "@/lib/records";
import { estimateAuditMinutes, logPracticeEvent } from "@/lib/telemetry";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const CALL_TYPES = new Set(["setting", "closing"]);
const PROSPECTS = new Set(["auto", "A", "B", "C", "4"]);

export async function POST(request: Request) {
  const blocked = assertSameOrigin(request);
  if (blocked) return blocked;
  const user = await requirePortal(request);
  if (!isPortalUser(user)) return user;
  if (user.role !== "client" && user.role !== "admin" && user.role !== "coach" && user.role !== "team") {
    return json({ error: "Sign in to audit a call." }, 403);
  }
  if (!(await allowRequest(`analyze:${user.clientId}`, 20, 60 * 60 * 1000))) {
    return json({ error: "Audit limit reached for this hour. Review the last call, then come back." }, 429);
  }

  const body = (await request.json().catch(() => null)) as {
    transcript?: string;
    callType?: string;
    niche?: string;
    prospectType?: string;
    sample?: "setting" | "closing";
    title?: string;
    durationMinutes?: number;
  } | null;

  const sample = body?.sample === "setting" || body?.sample === "closing" ? SAMPLE_META[body.sample] : null;
  const transcript = stripCaptionMarkup(sample?.transcript ?? body?.transcript ?? "").slice(0, 60000);
  const callType = (sample?.callType ?? body?.callType ?? "") as CallType;
  const prospectType = (body?.prospectType ?? "auto") as ProspectChoice;
  const niche = (sample?.niche ?? body?.niche ?? "").slice(0, 80);

  if (!CALL_TYPES.has(callType)) return json({ error: "Choose whether this was a setting or a closing call." }, 400);
  if (!PROSPECTS.has(prospectType)) return json({ error: "Choose a prospect type, or leave it on auto-detect." }, 400);
  if (transcript.trim().length < 40) return json({ error: "Paste or upload a real transcript before the audit." }, 400);

  const result = await analyzeWithEngine({ transcript, callType, niche, prospectType });
  // The example is only for looking at. It must not change anyone's scores or reach the tracker.
  if (sample) return json({ id: null, result, transcript, durationMinutes: 0 });
  const durationMinutes =
    typeof body?.durationMinutes === "number" && body.durationMinutes > 0
      ? Math.min(body.durationMinutes, 240)
      : estimateAuditMinutes(transcript);
  const id = await saveRecord({
    owner: user.clientId,
    kind: "audit",
    callType,
    niche,
    prospectType: result.prospectType,
    title: (body?.title || `${callType === "setting" ? "Setting" : "Closing"} call audit`).slice(0, 120),
    transcript,
    result,
    durationMinutes,
  });
  const weakest = [...result.stages].sort((a, b) => a.score / a.max - b.score / b.max)[0];
  await logPracticeEvent({
    user,
    activityType: "call_audit",
    callType,
    prospectType: result.prospectType,
    score: result.overallScore,
    durationMinutes,
    blindSpots: weakest ? [weakest.label] : [],
    weakMoments: result.moments.slice(0, 3).map((moment) => moment.issue),
    feedbackTotalCount: result.actions.length,
    recordId: id,
  });

  return json({ id, result, transcript, durationMinutes });
}
