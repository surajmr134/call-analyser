import { json } from "@/lib/http";
import { isCoachIdentity } from "@/lib/portal";
import { getIdentity } from "../../../../../cursor/identity.js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const identity = await getIdentity(request);
  if (!identity.verified || identity.kind !== "person" || identity.simulated) {
    return json({ available: false });
  }
  const email = identity.email.trim().toLowerCase();
  if (!identity.emailVerified || !isCoachIdentity(email)) {
    return json({ available: false });
  }
  return json({
    available: true,
    name: identity.name.trim() || "Suraj",
    email,
  });
}
