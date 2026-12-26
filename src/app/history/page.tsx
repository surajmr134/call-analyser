"use client";

import { useEffect, useState } from "react";
import { AuditView } from "@/components/AuditView";
import type { AuditResult } from "@/lib/engine/types";

type RecordItem = {
  id: string;
  kind: "audit" | "mock";
  callType: string;
  score: number;
  title: string;
  createdAt: string;
  result: AuditResult;
  steps: Array<{ id: string; title: string; detail: string; done: boolean }>;
};

type HistoryPayload = {
  coach?: boolean;
  records: RecordItem[];
  average: number;
  recurring: Array<{ label: string; count: number }>;
  viewer: { name: string; simulated: boolean };
};

export default function HistoryPage() {
  const [data, setData] = useState<HistoryPayload | null>(null);
  const [error, setError] = useState("");
  const [openId, setOpenId] = useState("");

  async function load() {
    const response = await fetch("/api/history");
    const payload = (await response.json()) as HistoryPayload & { error?: string };
    if (!response.ok) throw new Error(payload.error || "Progress could not be loaded.");
    setData(payload);
  }

  useEffect(() => {
    load().catch((err: Error) => setError(err.message));
  }, []);

  async function toggleStep(stepId: string, done: boolean) {
    const response = await fetch("/api/history", {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ stepId, done }),
    });
    if (!response.ok) {
      setError("That action step could not be updated.");
      return;
    }
    await load();
  }

  const open = data?.records.find((record) => record.id === openId);

  return (
    <main className="shell page stack">
      <div>
        <p className="kicker">Module 03 · Progress</p>
        <h1>Call record</h1>
        <p className="lede">Score movement, recurring blind spots, and the drills still open from your last audits.</p>
      </div>

      {error ? <p className="error">{error}</p> : null}

      {data ? (
        <>
          <section className="grid-3">
            <article className="card">
              <p className="kicker">Calls on record</p>
              <h2>{data.records.length}</h2>
            </article>
            <article className="card">
              <p className="kicker">Average certainty</p>
              <h2>{data.average}</h2>
            </article>
            <article className="card">
              <p className="kicker">Recurring blind spot</p>
              <h2>{data.recurring[0]?.label ?? "None yet"}</h2>
            </article>
          </section>

          <section className="card stack">
            {data.records.length === 0 ? <p className="muted">No calls yet. Audit a sample, or enter the sparring room.</p> : null}
            {data.records.map((record) => (
              <div className="history-item" key={record.id}>
                <div>
                  <strong>{record.title}</strong>
                  <p className="muted">
                    {record.kind} · {record.callType} · {new Date(record.createdAt).toLocaleString()}
                  </p>
                </div>
                <div className="row">
                  <strong>{record.score}</strong>
                  <button className="ghost" type="button" onClick={() => setOpenId(record.id)}>
                    Open review
                  </button>
                </div>
              </div>
            ))}
          </section>
        </>
      ) : (
        <p className="muted">Loading progress…</p>
      )}

      {open ? (
        <section className="stack">
          <div className="card stack">
            <h3>Action steps</h3>
            {open.steps.map((step) => (
              <label key={step.id} style={{ textTransform: "none", letterSpacing: 0, flexDirection: "row", alignItems: "flex-start" }}>
                <input
                  type="checkbox"
                  checked={step.done}
                  onChange={(event) => void toggleStep(step.id, event.target.checked)}
                  style={{ width: 18, marginTop: 4 }}
                />
                <span>
                  <strong>{step.title}</strong>
                  <br />
                  {step.detail}
                </span>
              </label>
            ))}
          </div>
          <AuditView result={open.result} />
        </section>
      ) : null}
    </main>
  );
}
