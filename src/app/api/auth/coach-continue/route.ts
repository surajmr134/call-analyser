import { assertSameOrigin, json, sessionCookie } from "@/lib/http";
import { isCoachIdentity, isPortalUser, loginCoachIdentity } from "@/lib/portal";
import { getIdentity } from "../../../../../cursor/identity.js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const blocked = assertSameOrigin(request);
  if (blocked) return blocked;
  const identity = await getIdentity(request);
  if (!identity.verified || identity.kind !== "person" || identity.simulated) {
    return json({ error: "Coach identity is not available on this visit." }, 403);
  }
  const email = identity.email.trim().toLowerCase();
  if (!identity.emailVerified || !isCoachIdentity(email)) {
    return json({ error: "This signed-in account is not an HTSyndicate coach." }, 403);
  }
  const result = await loginCoachIdentity(email, identity.name.trim() || "Suraj More");
  if (!isPortalUser(result)) return result;
  const response = json({ role: result.role, name: result.name, email: result.email });
  response.headers.set("set-cookie", sessionCookie(result.token, 12 * 60 * 60));
  return response;
}
