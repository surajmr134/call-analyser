import { assertSameOrigin } from "@/lib/http";
import { isPortalUser, requirePortal } from "@/lib/portal";
import { allowRequest } from "@/lib/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const blocked = assertSameOrigin(request);
  if (blocked) return blocked;
  const user = await requirePortal(request);
  if (!isPortalUser(user)) return user;
  if (!(await allowRequest(`transcribe:${user.clientId}`, 8, 60 * 60 * 1000))) {
    return Response.json({ error: "Transcription limit reached for this hour." }, { status: 429 });
  }

  const key = process.env.OPENAI_API_KEY?.trim();
  if (!key) {
    return Response.json(
      {
        error:
          "Audio file transcription needs an OpenAI key on the server. Use the mic, or paste a .txt, .vtt, or .srt transcript.",
      },
      { status: 400 },
    );
  }

  const form = await request.formData().catch(() => null);
  const file = form?.get("audio");
  if (!(file instanceof File)) {
    return Response.json({ error: "Attach an audio file." }, { status: 400 });
  }
  if (file.size > 8_000_000) {
    return Response.json({ error: "Keep audio under 8 MB." }, { status: 400 });
  }

  const outbound = new FormData();
  outbound.set("file", file, file.name || "call.webm");
  outbound.set("model", "whisper-1");
  const response = await fetch("https://api.openai.com/v1/audio/transcriptions", {
    method: "POST",
    headers: { authorization: `Bearer ${key}` },
    body: outbound,
  });
  if (!response.ok) {
    return Response.json({ error: "The audio could not be transcribed. Paste the transcript instead." }, { status: 502 });
  }
  const data = (await response.json()) as { text?: string };
  return Response.json(
    { transcript: data.text ?? "" },
    { headers: { "cache-control": "private, no-store" } },
  );
}
