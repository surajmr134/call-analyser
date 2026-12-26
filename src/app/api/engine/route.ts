import { engineStatus } from "@/lib/engine/llm";
import { SAMPLE_META } from "@/lib/engine/samples";
import { json } from "@/lib/http";
import { isPortalUser, requirePortal } from "@/lib/portal";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const user = await requirePortal(request);
  if (!isPortalUser(user)) return user;
  return json({
    engine: engineStatus(),
    samples: [
      { id: "setting", title: SAMPLE_META.setting.title, callType: "setting" },
      { id: "closing", title: SAMPLE_META.closing.title, callType: "closing" },
    ],
    viewer: { name: user.name, simulated: false, role: user.role },
  });
}
