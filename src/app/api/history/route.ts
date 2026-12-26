import { assertSameOrigin, json } from "@/lib/http";
import { isInternalRole, isPortalUser, requirePortal } from "@/lib/portal";
import { listRecords, setStepDone } from "@/lib/records";
import { teamRollup } from "@/lib/team";
import { clientRollup, logPracticeEvent } from "@/lib/telemetry";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const user = await requirePortal(request);
  if (!isPortalUser(user)) return user;
  const records = await listRecords(user.clientId);
  const scores = records.map((record) => record.score);
  const average = scores.length ? Math.round(scores.reduce((sum, score) => sum + score, 0) / scores.length) : 0;
  const blindSpots = new Map<string, number>();
  for (const record of records) {
    const weakest = [...record.result.stages].sort((a, b) => a.score / a.max - b.score / b.max)[0];
    if (weakest) blindSpots.set(weakest.label, (blindSpots.get(weakest.label) ?? 0) + 1);
  }
  const recurring = [...blindSpots.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([label, count]) => ({ label, count }));
  const rollup = isInternalRole(user.role) ? await teamRollup(user.clientId) : await clientRollup(user.clientId);

  return json({
    viewer: { name: user.name, simulated: false },
    records,
    average,
    recurring,
    rollup,
  });
}

export async function PATCH(request: Request) {
  const blocked = assertSameOrigin(request);
  if (blocked) return blocked;
  const user = await requirePortal(request);
  if (!isPortalUser(user)) return user;
  const body = (await request.json().catch(() => null)) as { stepId?: string; done?: boolean } | null;
  if (!body?.stepId || typeof body.done !== "boolean") return json({ error: "Mark a real action step." }, 400);
  const updated = await setStepDone(user.clientId, body.stepId, body.done);
  if (!updated) return json({ error: "Action step not found." }, 404);
  const rollup = isInternalRole(user.role) ? await teamRollup(user.clientId) : await clientRollup(user.clientId);
  if (body.done) {
    await logPracticeEvent({
      user,
      activityType: "feedback_applied",
      durationMinutes: 0,
      feedbackAppliedCount: rollup.feedbackAppliedCount,
      feedbackTotalCount: rollup.feedbackTotalCount,
      score: rollup.feedbackAppliedPct,
    });
  }
  return json({ ok: true, rollup });
}
