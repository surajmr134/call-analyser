import { randomUUID } from "node:crypto";
import { sql } from "./db";
import type { AuditResult, CallType } from "./engine/types";

export type CallRecord = {
  id: string;
  kind: "audit" | "mock";
  callType: CallType;
  niche: string | null;
  prospectType: string | null;
  personaId: string | null;
  difficulty: string | null;
  score: number;
  title: string;
  transcript: string;
  result: AuditResult;
  createdAt: string;
  steps: Array<{ id: string; title: string; detail: string; done: boolean; stepIndex: number }>;
};

export async function saveRecord(input: {
  owner: string;
  kind: "audit" | "mock";
  callType: CallType;
  niche?: string;
  prospectType?: string;
  personaId?: string;
  difficulty?: string;
  title: string;
  transcript: string;
  result: AuditResult;
  durationMinutes?: number;
}): Promise<string> {
  const id = randomUUID();
  await sql(
    `insert into call_records
      (id, owner_sub, kind, call_type, niche, prospect_type, persona_id, difficulty, score, title, transcript, result_json, client_id, duration_minutes)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)`,
    [
      id,
      input.owner,
      input.kind,
      input.callType,
      input.niche ?? null,
      input.prospectType ?? null,
      input.personaId ?? null,
      input.difficulty ?? null,
      input.result.overallScore,
      input.title,
      input.transcript,
      JSON.stringify(input.result),
      input.owner,
      input.durationMinutes ?? null,
    ],
  );
  for (const [index, step] of input.result.actions.entries()) {
    await sql(
      `insert into action_steps (id, record_id, owner_sub, step_index, title, detail, done, client_id)
       values ($1,$2,$3,$4,$5,$6,false,$7)`,
      [randomUUID(), id, input.owner, index, step.title, `${step.detail} Drill: ${step.drill}`, input.owner],
    );
  }
  return id;
}

export async function listRecords(owner: string): Promise<CallRecord[]> {
  const rows = await sql<{
    id: string;
    kind: "audit" | "mock";
    call_type: CallType;
    niche: string | null;
    prospect_type: string | null;
    persona_id: string | null;
    difficulty: string | null;
    score: number;
    title: string;
    transcript: string;
    result_json: string;
    created_at: string | Date;
  }>(
    `select id, kind, call_type, niche, prospect_type, persona_id, difficulty, score, title, transcript, result_json, created_at
     from call_records where owner_sub = $1 order by created_at desc limit 50`,
    [owner],
  );
  const steps = await sql<{
    id: string;
    record_id: string;
    title: string;
    detail: string;
    done: boolean;
    step_index: number;
  }>(
    `select id, record_id, title, detail, done, step_index from action_steps where owner_sub = $1 order by step_index asc`,
    [owner],
  );
  return rows.map((row) => ({
    id: row.id,
    kind: row.kind,
    callType: row.call_type,
    niche: row.niche,
    prospectType: row.prospect_type,
    personaId: row.persona_id,
    difficulty: row.difficulty,
    score: Number(row.score),
    title: row.title,
    transcript: row.transcript,
    result: JSON.parse(row.result_json) as AuditResult,
    createdAt: new Date(row.created_at).toISOString(),
    steps: steps
      .filter((step) => step.record_id === row.id)
      .map((step) => ({
        id: step.id,
        title: step.title,
        detail: step.detail,
        done: Boolean(step.done),
        stepIndex: Number(step.step_index),
      })),
  }));
}

export async function setStepDone(owner: string, stepId: string, done: boolean): Promise<boolean> {
  const rows = await sql<{ id: string }>(
    `update action_steps set done = $1 where id = $2 and owner_sub = $3 returning id`,
    [done, stepId, owner],
  );
  return rows.length > 0;
}
