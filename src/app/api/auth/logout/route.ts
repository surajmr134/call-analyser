import { assertSameOrigin, clearSessionCookie, json } from "@/lib/http";
import { destroySession } from "@/lib/portal";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const blocked = assertSameOrigin(request);
  if (blocked) return blocked;
  await destroySession(request);
  const response = json({ ok: true });
  response.headers.set("set-cookie", clearSessionCookie());
  return response;
}
