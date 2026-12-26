"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { CallReviewView } from "@/components/CallReviewView";
import { ScoreGraph } from "@/components/ScoreGraph";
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
  records: RecordItem[];
  average: number;
  recurring: Array<{ label: string; count: number }>;
};

function dayOf(date: string): string {
  return new Date(date).toLocaleDateString("en-IN", { day: "numeric", month: "short" });
}

export default function ProgressPage() {
  const [data, setData] = useState<HistoryPayload | null>(null);
  const [error, setError] = useState("");
  const [openId, setOpenId] = useState("");

  const load = useCallback(async () => {
    const response = await fetch("/api/history");
    const payload = (await response.json()) as HistoryPayload & { error?: string };
    if (!response.ok) throw new Error(payload.error || "Your calls didn't load. Refresh the page.");
    setData(payload);
  }, []);

  useEffect(() => {
    load().catch((err: Error) => setError(err.message));
  }, [load]);

  async function setStep(stepId: string, done: boolean) {
    const response = await fetch("/api/history", {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ stepId, done }),
    });
    if (!response.ok) {
      setError("That didn't save. Try again.");
      return;
    }
    await load().catch((err: Error) => setError(err.message));
  }

  const open = data?.records.find((record) => record.id === openId);

  if (open) {
    return (
      <main className="wrap page narrow stack-lg">
        <div className="stack">
          <button className="link" type="button" onClick={() => setOpenId("")}>Back to all calls</button>
          <p className="soft">{open.title}, {dayOf(open.createdAt)}. Tick each fix once you&apos;ve practised it.</p>
          {error ? <p className="error" role="alert">{error}</p> : null}
        </div>
        <CallReviewView result={open.result} steps={open.steps} onStep={(id, done) => void setStep(id, done)} />
      </main>
    );
  }

  const byDate = [...(data?.records ?? [])].sort((a, b) => a.createdAt.localeCompare(b.createdAt));

  return (
    <main className="wrap page narrow stack-lg">
      <h1>Your progress</h1>
      {error ? <p className="error" role="alert">{error}</p> : null}
      {!data ? (error ? null : <p className="soft">Loading your calls…</p>) : data.records.length === 0 ? (
        <div className="empty">
          <h2>Your first score shows up here</h2>
          <p className="soft">Finish one practice call and you&apos;ll see what to work on.</p>
          <Link className="btn primary" href="/">Start a practice call</Link>
        </div>
      ) : (
        <>
          <section className="panel stack">
            <dl className="figures">
              <div><dt>Average score</dt><dd className="num">{data.average}</dd></div>
              <div><dt>Calls</dt><dd className="num">{data.records.length}</dd></div>
              <div><dt>Work on next</dt><dd>{data.recurring[0]?.label ?? "Nothing yet"}</dd></div>
            </dl>
            {byDate.length > 1 ? <ScoreGraph points={byDate.map((record) => ({ date: record.createdAt, score: record.score }))} /> : null}
          </section>
          <section className="stack">
            <h2>Your calls</h2>
            <ul className="list">
              {data.records.map((record) => {
                const left = record.steps.filter((step) => !step.done).length;
                return (
                  <li key={record.id}>
                    <button className="list-row" type="button" onClick={() => { setOpenId(record.id); window.scrollTo({ top: 0 }); }}>
                      <div>
                        <strong>{record.title}</strong>
                        <p className="faint">
                          {dayOf(record.createdAt)}, {record.callType} call{left ? `, ${left} ${left === 1 ? "fix" : "fixes"} to practise` : ", all fixes done"}
                        </p>
                      </div>
                      <span className="pill num">{record.score}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        </>
      )}
    </main>
  );
}
