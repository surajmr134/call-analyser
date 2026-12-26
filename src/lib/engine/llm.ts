import { analyzeCall, transcriptFromTurns } from "./analyze";
import { advanceMock, whisperFor } from "./mock";
import { getPersona } from "./personas";
import { sanitizeDeep, sanitizeCoachText } from "./sanitize";
import type { AnalyzeInput, AuditResult, MockState } from "./types";

type Provider = { name: "xai" | "openai" | "anthropic"; key: string };

export function activeProvider(): Provider | null {
  const xai = process.env.XAI_API_KEY?.trim();
  if (xai) return { name: "xai", key: xai };
  const openai = process.env.OPENAI_API_KEY?.trim();
  if (openai) return { name: "openai", key: openai };
  const anthropic = process.env.ANTHROPIC_API_KEY?.trim();
  if (anthropic) return { name: "anthropic", key: anthropic };
  return null;
}

export function engineStatus(): { mode: "llm" | "c3-deterministic"; provider: string | null } {
  const provider = activeProvider();
  return provider
    ? { mode: "llm", provider: provider.name }
    : { mode: "c3-deterministic", provider: null };
}

const COACH_RULES = `You are Suraj More, India's Sales God, coaching a closer.
Coach only on C3 Certainty Selling (Control the Frame, Control the Questions, Control the Close), NEPQ/Socratic questioning, the Doctor/Control Frame, and Era 3.
Never name retired frameworks. Never use Devanagari. Write 80-95% English with a few Roman-script Hindi punches such as yaar, dekho, theek hai.
Be upfront, not sweet. Quote the transcript. Give word-for-word rewrites in Suraj's voice.
Setting calls qualify need, urgency, and intent. They do not pitch price.
Closing calls do not pitch before identity, cost of inaction, and responsibility.
Objections are isolated before they are handled. Money is usually fear.
A call ends in a yes or a no. An open loop is a leak.
Return JSON only.`;

async function complete(system: string, user: string): Promise<string | null> {
  const provider = activeProvider();
  if (!provider) return null;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 25000);
  try {
    if (provider.name === "anthropic") {
      const response = await fetch("https://api.anthropic.com/v1/messages", {
        method: "POST",
        signal: controller.signal,
        headers: {
          "content-type": "application/json",
          "x-api-key": provider.key,
          "anthropic-version": "2023-06-01",
        },
        body: JSON.stringify({
          model: "claude-3-5-sonnet-latest",
          max_tokens: 2500,
          system,
          messages: [{ role: "user", content: user }],
        }),
      });
      if (!response.ok) return null;
      const data = (await response.json()) as { content?: Array<{ text?: string }> };
      return data.content?.[0]?.text ?? null;
    }

    const url =
      provider.name === "xai"
        ? "https://api.x.ai/v1/chat/completions"
        : "https://api.openai.com/v1/chat/completions";
    const model = provider.name === "xai" ? "grok-4" : "gpt-4o-mini";
    const response = await fetch(url, {
      method: "POST",
      signal: controller.signal,
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${provider.key}`,
      },
      body: JSON.stringify({
        model,
        temperature: 0.4,
        messages: [
          { role: "system", content: system },
          { role: "user", content: user },
        ],
      }),
    });
    if (!response.ok) return null;
    const data = (await response.json()) as { choices?: Array<{ message?: { content?: string } }> };
    return data.choices?.[0]?.message?.content ?? null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function extractJson(text: string): unknown {
  const trimmed = text.trim();
  const start = trimmed.indexOf("{");
  const end = trimmed.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  try {
    return JSON.parse(trimmed.slice(start, end + 1));
  } catch {
    return null;
  }
}

function isAudit(value: unknown): value is AuditResult {
  if (!value || typeof value !== "object") return false;
  const item = value as AuditResult;
  return typeof item.overallScore === "number" && Array.isArray(item.stages) && Array.isArray(item.moments);
}

export async function analyzeWithEngine(input: AnalyzeInput): Promise<AuditResult> {
  const fallback = analyzeCall(input);
  const raw = await complete(
    COACH_RULES,
    `Audit this ${input.callType} call. Niche: ${input.niche || "unspecified"}. Prospect type hint: ${input.prospectType || "auto"}.
Return JSON with keys: overallScore, band, verdict, prospectType, prospectLabel, prospectAdaptation, prospectSignals, stages, moments, objections, actions, ending, talkRatio, criticalFails, signOff, callType, niche, engine.
stages items: key, label, score, max, note.
moments items: quote, speaker, issue, rewrite, principle.
objections items: quote, kind, handled, c3Move, surajLine.
actions items: title, detail, drill. Exactly 3 actions.
Transcript:
${input.transcript.slice(0, 18000)}`,
  );
  if (!raw) return fallback;
  const parsed = extractJson(raw);
  if (!isAudit(parsed)) return fallback;
  return sanitizeDeep({
    ...fallback,
    ...parsed,
    engine: "llm",
    callType: input.callType,
    niche: input.niche?.trim() ?? "",
    overallScore: Math.max(0, Math.min(100, Math.round(parsed.overallScore))),
  });
}

export async function mockTurnWithEngine(
  state: MockState,
  repText: string,
): Promise<{ state: MockState; reply: string; whisper: string }> {
  const fallback = advanceMock(state, repText);
  const persona = getPersona(state.personaId);
  if (!persona) return fallback;
  const raw = await complete(
    `You are roleplaying a prospect. Stay 100% in character. Speak Indian English with light Roman-script Hindi. Never use Devanagari.
Do not fold unless the rep earns certainty with questions, isolation, and responsibility. Weak questions get vague answers. Early pitch gets an objection. Discounting lowers trust.
Difficulty: ${state.difficulty}. Call type: ${state.callType}.
Persona: ${persona.name}, ${persona.role}, ${persona.typeLabel}. Pain: ${persona.pain}. Fear: ${persona.fear}. Second voice: ${persona.secondVoice}.
Return JSON: {"reply":"...","phase":"...","openness":0,"certainty":0,"outcome":"open|yes|no|think"}`,
    `Conversation so far:\n${transcriptFromTurns(state.history)}\nRep: ${repText}\nProspect reply only in character.`,
  );
  if (!raw) return fallback;
  const parsed = extractJson(raw) as { reply?: string; phase?: string; openness?: number; certainty?: number; outcome?: MockState["outcome"] } | null;
  if (!parsed?.reply) return fallback;
  const next: MockState = {
    ...fallback.state,
    phase: parsed.phase || fallback.state.phase,
    openness: typeof parsed.openness === "number" ? parsed.openness : fallback.state.openness,
    certainty: typeof parsed.certainty === "number" ? parsed.certainty : fallback.state.certainty,
    outcome: parsed.outcome || fallback.state.outcome,
    history: [
      ...state.history,
      { role: "rep", text: repText.trim().slice(0, 1200) },
      { role: "prospect", text: sanitizeCoachText(parsed.reply).slice(0, 800) },
    ],
  };
  return {
    state: next,
    reply: next.history[next.history.length - 1].text,
    whisper: sanitizeCoachText(whisperFor(next)),
  };
}
