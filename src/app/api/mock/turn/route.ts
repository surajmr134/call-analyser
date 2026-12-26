import { randomUUID } from "node:crypto";
import { sql } from "@/lib/db";
import { engineStatus, mockTurnWithEngine } from "@/lib/engine/llm";
import { createMockState, hintFor, hydrateState } from "@/lib/engine/mock";
import { getPersona, publicPersonas } from "@/lib/engine/personas";
import type { CallType, Difficulty, MockState } from "@/lib/engine/types";
import { assertSameOrigin, json } from "@/lib/http";
import { isPortalUser, requirePortal } from "@/lib/portal";
import { allowRequest } from "@/lib/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** A full closing call runs 40 to 90 exchanges. */
const MAX_TURNS = 200;
const MAX_LINE = 6000;

const CALL_TYPES = new Set(["setting", "closing"]);
const DIFFICULTIES = new Set(["warmup", "real", "boss"]);

export async function GET(request: Request) {
  const user = await requirePortal(request);
  if (!isPortalUser(user)) return user;
  return json({ personas: publicPersonas() });
}

export async function POST(request: Request) {
  const blocked = assertSameOrigin(request);
  if (blocked) return blocked;
  const user = await requirePortal(request);
  if (!isPortalUser(user)) return user;
  if (user.role !== "client" && user.role !== "admin" && user.role !== "coach" && user.role !== "team") {
    return json({ error: "Sign in to enter the practice room." }, 403);
  }
  if (!(await allowRequest(`mock:${user.clientId}`, 500, 60 * 60 * 1000))) {
    return json({ error: "You've reached the practice limit for this hour." }, 429);
  }

  const body = (await request.json().catch(() => null)) as {
    action?: "start" | "reply";
    sessionId?: string;
    callType?: string;
    personaId?: string;
    difficulty?: string;
    niche?: string;
    text?: string;
  } | null;

  if (body?.action === "start") {
    const callType = body.callType as CallType;
    const difficulty = body.difficulty as Difficulty;
    const persona = getPersona(body.personaId ?? "");
    if (!CALL_TYPES.has(callType) || !DIFFICULTIES.has(difficulty) || !persona) {
      return Response.json({ error: "Choose call type, prospect, and difficulty." }, { status: 400 });
    }
    const sessionId = randomUUID();
    const created = createMockState({
      sessionId,
      personaId: persona.id,
      callType,
      difficulty,
      niche: body.niche,
    });
    await sql(
      `insert into mock_sessions (id, owner_sub, call_type, persona_id, difficulty, niche, state_json, transcript, status)
       values ($1,$2,$3,$4,$5,$6,$7,$8,'live')`,
      [
        sessionId,
        user.clientId,
        callType,
        persona.id,
        difficulty,
        body.niche?.slice(0, 80) ?? null,
        JSON.stringify(created.state),
        `Prospect: ${created.opening}`,
      ],
    );
    return Response.json(
      {
        sessionId,
        persona: {
          id: persona.id,
          name: persona.name,
          role: persona.role,
          typeLabel: persona.typeLabel,
          city: persona.city,
        },
        opening: created.opening,
        phase: created.state.phase,
        whisper: hintFor(created.state),
        live: engineStatus().mode === "llm",
      },
      { headers: { "cache-control": "private, no-store" } },
    );
  }

  const sessionId = body?.sessionId ?? "";
  const text = (body?.text ?? "").trim();
  if (!sessionId || text.length < 1) {
    return Response.json({ error: "Say something before the prospect answers." }, { status: 400 });
  }
  if (text.length > MAX_LINE) {
    return Response.json({ error: "That was too long to send in one go. Break it up." }, { status: 400 });
  }

  const rows = await sql<{ state_json: string; status: string }>(
    `select state_json, status from mock_sessions where id = $1 and owner_sub = $2`,
    [sessionId, user.clientId],
  );
  const row = rows[0];
  if (!row || row.status !== "live") {
    return Response.json({ error: "This practice call is closed." }, { status: 404 });
  }
  const state = hydrateState(JSON.parse(row.state_json) as MockState);
  if (state.turns >= MAX_TURNS) {
    return Response.json({ error: "This call has reached its limit. End it to see your review." }, { status: 400 });
  }

  const advanced = await mockTurnWithEngine(state, text);
  const transcript = advanced.state.history
    .map((item) => `${item.role === "rep" ? "Rep" : "Prospect"}: ${item.text}`)
    .join("\n");
  await sql(
    `update mock_sessions set state_json = $1, transcript = $2, updated_at = now() where id = $3 and owner_sub = $4`,
    [JSON.stringify(advanced.state), transcript, sessionId, user.clientId],
  );

  return Response.json(
    {
      reply: advanced.reply,
      phase: advanced.state.phase,
      outcome: advanced.state.outcome,
      whisper: advanced.whisper,
      turns: advanced.state.turns,
      live: advanced.live,
    },
    { headers: { "cache-control": "private, no-store" } },
  );
}
