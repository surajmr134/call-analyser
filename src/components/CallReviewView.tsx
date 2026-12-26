"use client";

import type { AuditResult } from "@/lib/engine/types";

type Step = { id: string; title: string; done: boolean };

const RADIUS = 66;
const ROUND = 2 * Math.PI * RADIUS;

function headline(result: AuditResult, prospect?: string, outcome?: string): string {
  const who = prospect ?? "The prospect";
  if (outcome === "think") return `${who} left to think about it`;
  if (result.ending === "yes") return result.callType === "closing" ? `${who} said yes` : `${who} agreed to the next call`;
  if (result.ending === "no") return `${who} said no`;
  return prospect ? "The call ended without a decision" : result.band;
}

/** What to fix first, then the moments to redo, then everything else folded away. */
export function CallReviewView({
  result,
  transcript,
  prospect,
  outcome,
  steps,
  onStep,
}: {
  result: AuditResult;
  transcript?: string;
  prospect?: string;
  outcome?: string;
  steps?: Step[];
  onStep?: (id: string, done: boolean) => void;
}) {
  return (
    <div className="stack-lg">
      <header className="review-head">
        <div className="score" role="img" aria-label={`Score ${result.overallScore} out of 100`}>
          <svg viewBox="0 0 148 148" aria-hidden="true">
            <circle cx="74" cy="74" r={RADIUS} fill="none" stroke="var(--surface-2)" strokeWidth="9" />
            <circle
              cx="74" cy="74" r={RADIUS} fill="none" stroke="var(--gold)" strokeWidth="9" strokeLinecap="round"
              strokeDasharray={`${(result.overallScore / 100) * ROUND} ${ROUND}`}
            />
          </svg>
          <strong className="num">{result.overallScore}</strong>
        </div>
        <div className="stack">
          <h1>{headline(result, prospect, outcome)}</h1>
          <p className="soft">{result.verdict}</p>
        </div>
      </header>

      <section className="stack">
        <h2>Fix these first</h2>
        <ol className="focus" style={{ listStyle: "none", margin: 0, padding: 0 }}>
          {result.actions.map((action, index) => {
            const step = steps?.find((item) => item.title === action.title);
            return (
              <li key={action.title}>
                {step && onStep ? (
                  <input
                    className="check"
                    type="checkbox"
                    aria-label={`Done: ${action.title}`}
                    checked={step.done}
                    onChange={(event) => onStep(step.id, event.target.checked)}
                  />
                ) : (
                  <strong className="num soft">{index + 1}</strong>
                )}
                <div className="stack" style={{ gap: 6 }}>
                  <h3>{action.title}</h3>
                  <p className="soft">{action.detail}</p>
                  <p>{action.drill}</p>
                </div>
              </li>
            );
          })}
        </ol>
      </section>

      {result.moments.length ? (
        <section className="stack">
          <h2>Say it this way next time</h2>
          {result.moments.map((moment) => (
            <article className="redo" key={`${moment.issue}-${moment.quote}`}>
              <div>
                <b>{moment.speaker === "prospect" ? "They said" : "You said"}</b>
                <p>“{moment.quote}”</p>
                <p className="faint">{moment.issue}</p>
              </div>
              <div>
                <b>Suraj would say</b>
                <p>“{moment.rewrite}”</p>
                <p className="faint">{moment.principle}</p>
              </div>
            </article>
          ))}
        </section>
      ) : null}

      <section>
        <details className="more">
          <summary>Score by stage</summary>
          <div className="stack">
            {result.stages.map((stage) => (
              <div className="bar" key={stage.key}>
                <span>{stage.label}</span>
                <div className="track"><span style={{ width: `${Math.round((stage.score / stage.max) * 100)}%` }} /></div>
                <span className="num soft">{stage.score}/{stage.max}</span>
                <p className="faint">{stage.note}</p>
              </div>
            ))}
            <p className="soft">You spoke {result.talkRatio.rep}% of the time and they spoke {result.talkRatio.prospect}%.</p>
            {result.criticalFails.map((item) => <p key={item} className="error">{item}</p>)}
          </div>
        </details>
        {result.objections.length ? (
          <details className="more">
            <summary>Objections</summary>
            <div className="stack">
              {result.objections.map((item) => (
                <div className="stack" style={{ gap: 6 }} key={`${item.kind}-${item.quote}`}>
                  <h3>“{item.quote}”</h3>
                  <p className="soft">{item.handled} {item.c3Move}</p>
                  <p>Suraj would say: “{item.surajLine}”</p>
                </div>
              ))}
            </div>
          </details>
        ) : null}
        <details className="more">
          <summary>How to adapt to this person</summary>
          <div className="stack">
            <p>{result.prospectLabel}</p>
            <p className="soft">{result.prospectAdaptation}</p>
          </div>
        </details>
        {transcript ? (
          <details className="more">
            <summary>Transcript</summary>
            <div className="transcript">
              {transcript.split("\n").filter(Boolean).map((line, index) => {
                const match = line.match(/^(Rep|Prospect):\s*(.*)$/);
                return (
                  <p key={index}>
                    {match ? <b>{match[1] === "Rep" ? "You" : prospect ?? "Prospect"}</b> : null}
                    {match ? match[2] : line}
                  </p>
                );
              })}
            </div>
          </details>
        ) : null}
      </section>
    </div>
  );
}
