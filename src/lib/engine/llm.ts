import { analyzeCall } from "./analyze";
import { advanceMock, hintFor, repeatsEarlierLine } from "./mock";
import { getPersona } from "./personas";
import { prospectSystemPrompt, prospectTurnPrompt } from "./prospect-prompt";
import { sanitizeDeep, sanitizeProspectText } from "./sanitize";
import type { AnalyzeInput, AuditResult, MockState, ObjectionKind } from "./types.ts";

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

type Job = "turn" | "audit";
type ModelChoice = { model: string; effort?: "low" | "medium" };

/** Tried in order. The second entry covers an account that cannot use the first. */
const MODELS: Record<Provider["name"], Record<Job, ModelChoice[]>> = {
  xai: {
    turn: [{ model: "grok-4.3", effort: "low" }, { model: "grok-4.3" }],
    audit: [{ model: "grok-4.7" }, { model: "grok-4.3" }],
  },
  openai: {
    turn: [{ model: "gpt-6.1-terra", effort: "low" }, { model: "gpt-4o-mini" }],
    audit: [{ model: "gpt-6.1-terra", effort: "medium" }, { model: "gpt-4o-mini" }],
  },
  anthropic: {
    turn: [{ model: "claude-opus-5-6", effort: "low" }, { model: "claude-haiku-5-5", effort: "low" }],
    audit: [{ model: "claude-opus-5-6", effort: "medium" }, { model: "claude-haiku-5-5", effort: "medium" }],
  },
};

const LIMITS: Record<Job, { timeoutMs: number; maxTokens: number }> = {
  turn: { timeoutMs: 20_000, maxTokens: 3000 },
  audit: { timeoutMs: 50_000, maxTokens: 12000 },
};

function choicesFor(provider: Provider, job: Job): ModelChoice[] {
  const chosen = process.env[job === "turn" ? "PROSPECT_MODEL" : "AUDIT_MODEL"]?.trim();
  const defaults = MODELS[provider.name][job];
  return chosen ? [{ model: chosen }, ...defaults] : defaults;
}

async function callModel(
  provider: Provider,
  choice: ModelChoice,
  job: Job,
  system: string,
  user: string,
  signal: AbortSignal,
): Promise<{ text: string | null; tryNext: boolean }> {
  const anthropic = provider.name === "anthropic";
  const url = anthropic
    ? "https://api.anthropic.com/v1/messages"
    : provider.name === "xai"
      ? "https://api.x.ai/v1/chat/completions"
      : "https://api.openai.com/v1/chat/completions";
  const response = await fetch(url, {
    method: "POST",
    signal,
    headers: anthropic
      ? { "content-type": "application/json", "x-api-key": provider.key, "anthropic-version": "2023-06-01" }
      : { "content-type": "application/json", authorization: `Bearer ${provider.key}` },
    body: JSON.stringify(
      anthropic
        ? {
            model: choice.model,
            max_tokens: LIMITS[job].maxTokens,
            system: [{ type: "text", text: system, cache_control: { type: "ephemeral" } }],
            messages: [{ role: "user", content: user }],
            ...(choice.effort ? { output_config: { effort: choice.effort } } : {}),
          }
        : {
            model: choice.model,
            messages: [
              { role: "system", content: system },
              { role: "user", content: user },
            ],
            ...(choice.effort ? { reasoning_effort: choice.effort } : {}),
          },
    ),
  });
  if (!response.ok) {
    const detail = (await response.text().catch(() => "")).slice(0, 300);
    console.error(`[engine] ${provider.name} ${choice.model} ${job} failed: ${response.status} ${detail}`);
    return { text: null, tryNext: response.status === 400 || response.status === 403 || response.status === 404 };
  }
  if (anthropic) {
    const data = (await response.json()) as { content?: Array<{ type?: string; text?: string }> };
    const text = (data.content ?? []).filter((block) => block.type === "text").map((block) => block.text ?? "").join("");
    return { text: text || null, tryNext: false };
  }
  const data = (await response.json()) as { choices?: Array<{ message?: { content?: string } }> };
  return { text: data.choices?.[0]?.message?.content ?? null, tryNext: false };
}

async function complete(job: Job, system: string, user: string): Promise<string | null> {
  const provider = activeProvider();
  if (!provider) return null;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), LIMITS[job].timeoutMs);
  try {
    for (const choice of choicesFor(provider, job)) {
      const { text, tryNext } = await callModel(provider, choice, job, system, user, controller.signal);
      if (text) return text;
      if (!tryNext) return null;
    }
    return null;
  } catch (error) {
    console.error(`[engine] ${provider.name} ${job} did not answer:`, error instanceof Error ? error.message : error);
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
    "audit",
    COACH_RULES,
    `Audit this ${input.callType} call. Niche: ${input.niche || "unspecified"}. Prospect type hint: ${input.prospectType || "auto"}.
Return JSON with keys: overallScore, band, verdict, prospectType, prospectLabel, prospectAdaptation, prospectSignals, stages, moments, objections, actions, ending, talkRatio, criticalFails, signOff, callType, niche, engine.
stages items: key, label, score, max, note.
moments items: quote, speaker, issue, rewrite, principle.
objections items: quote, kind, handled, c3Move, surajLine.
actions items: title, detail, drill. Exactly 3 actions.
Transcript:
${input.transcript.slice(0, 60000)}`,
  );
  if (!raw) return fallback;
  const parsed = extractJson(raw);
  if (!isAudit(parsed)) return fallback;
  // A list the model left out or sent in another shape keeps the rule-based version.
  const lists = ["prospectSignals", "objections", "actions", "criticalFails"] as const;
  for (const key of lists) {
    if (!Array.isArray(parsed[key])) delete (parsed as Partial<AuditResult>)[key];
  }
  return sanitizeDeep({
    ...fallback,
    ...parsed,
    talkRatio: fallback.talkRatio,
    engine: "llm",
    callType: input.callType,
    niche: input.niche?.trim() ?? "",
    overallScore: Math.max(0, Math.min(100, Math.round(parsed.overallScore))),
  });
}

type ProspectReply = {
  say?: string;
  certainty?: number;
  objection?: string;
  outcome?: string;
};

const OUTCOMES = new Set(["open", "yes", "no", "think"]);
const OBJECTIONS = new Set(["think", "money", "partner", "time", "trust", "diy"]);

/** One prospect turn. `live` is false when the built-in prospect had to answer. */
export async function mockTurnWithEngine(
  state: MockState,
  repText: string,
): Promise<{ state: MockState; reply: string; whisper: string; live: boolean }> {
  const builtIn = advanceMock(state, repText);
  const persona = getPersona(state.personaId);
  if (!persona || !activeProvider()) return { ...builtIn, live: false };

  const system = prospectSystemPrompt(persona, state);
  let parsed: ProspectReply | null = null;
  let reply = "";
  let note = "";
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const raw = await complete("turn", system, prospectTurnPrompt(state, repText, note));
    if (!raw) break;
    const candidate = extractJson(raw) as ProspectReply | null;
    const line = sanitizeProspectText(candidate?.say ?? "").slice(0, 900);
    if (!line) continue;
    parsed = candidate;
    reply = line;
    if (!repeatsEarlierLine(line, state.said)) break;
    note = `You were about to say "${line}", which repeats yourself. Say something new that answers them.`;
  }
  if (!parsed || !reply || repeatsEarlierLine(reply, state.said)) return { ...builtIn, live: false };

  const tracked = builtIn.state;
  const objection = OBJECTIONS.has(parsed.objection ?? "") ? (parsed.objection as ObjectionKind) : null;
  const outcome = OUTCOMES.has(parsed.outcome ?? "") ? (parsed.outcome as MockState["outcome"]) : "open";
  const next: MockState = {
    ...tracked,
    outcome,
    phase: outcome !== "open" ? "decided" : objection ? "objection" : tracked.phase === "decided" ? "decision" : tracked.phase,
    certainty:
      typeof parsed.certainty === "number"
        ? Math.max(0, Math.min(100, Math.round(parsed.certainty)))
        : tracked.certainty,
    objection: objection
      ? {
          id: persona.objections.find((item) => item.kind === objection)?.id ?? persona.objections[0].id,
          kind: objection,
          stage: state.objection?.kind === objection ? "isolated" : "raised",
          pushes: 0,
        }
      : null,
    said: [...state.said, reply],
    history: [...tracked.history.slice(0, -1), { role: "prospect", text: reply }],
  };
  return { state: next, reply, whisper: hintFor(next), live: true };
}
