import { assertSameOrigin, json, sessionCookie } from "@/lib/http";
import { isPortalUser, loginClient, loginTeam } from "@/lib/portal";
import { allowRequest, requestAddress } from "@/lib/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const blocked = assertSameOrigin(request);
  if (blocked) return blocked;
  const body = (await request.json().catch(() => null)) as {
    email?: string;
    username?: string;
    accessCode?: string;
    role?: "client" | "coach";
  } | null;
  const email = body?.email?.trim() ?? "";
  const username = body?.username?.trim() ?? "";
  const accessCode = body?.accessCode?.trim() ?? "";
  const teamLogin = body?.role === "coach";
  const address = requestAddress(request);
  const loginKey = teamLogin ? username.toLowerCase() || "suraj-master" : email.toLowerCase() || "unknown";
  if (
    !(await allowRequest("login:global", 80, 15 * 60 * 1000)) ||
    !(await allowRequest(`login:ip:${address}`, 20, 15 * 60 * 1000)) ||
    !(await allowRequest(`login:email:${loginKey}`, 12, 15 * 60 * 1000))
  ) {
    return json({ error: "Too many sign-in attempts. Wait a few minutes." }, 429);
  }
  if (teamLogin) {
    if (!accessCode) return json({ error: "Enter the team access code." }, 400);
  } else if (!email || !accessCode) {
    return json({ error: "Enter email and access code." }, 400);
  }

  const result = teamLogin ? await loginTeam(username, accessCode) : await loginClient(email, accessCode);
  if (!isPortalUser(result)) {
    const payload = (await result.clone().json().catch(() => ({}))) as { error?: string; revoked?: boolean };
    if (result.status === 401 || result.status === 403) {
      return json({ ok: false, error: payload.error || "Sign-in failed.", revoked: Boolean(payload.revoked) });
    }
    return result;
  }
  const response = json({
    ok: true,
    role: result.role,
    name: result.name,
    email: result.email,
  });
  response.headers.set("set-cookie", sessionCookie(result.token, 12 * 60 * 60));
  return response;
}
