import { json } from "@/lib/http";
import { isPortalUser, requirePortal } from "@/lib/portal";
import { trackerConfig } from "@/lib/tracker";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const user = await requirePortal(request);
    if (!isPortalUser(user)) {
      const payload = (await user.clone().json().catch(() => ({}))) as { error?: string; revoked?: boolean };
      return json({ signedIn: false, revoked: Boolean(payload.revoked), error: payload.error ?? "" });
    }
    const tracker = await trackerConfig();
    return json({
      signedIn: true,
      role: user.role,
      name: user.name,
      email: user.email,
      username: user.username ?? "",
      title: user.title ?? "",
      trackerConnected: tracker.configured,
    });
  } catch {
    return json({ signedIn: false, transient: true, error: "Could not check the session right now." }, 503);
  }
}
