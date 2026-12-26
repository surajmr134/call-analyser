"use client";

import type { AuditResult } from "@/lib/engine/types";

export function AuditView({ result }: { result: AuditResult }) {
  return (
    <div className="stack">
      <section className="card score-wrap">
        <div className="ring" style={{ ["--score" as string]: result.overallScore }}>
          <strong>{result.overallScore}</strong>
        </div>
        <div className="stack">
          <p className="kicker">Overall Certainty Score</p>
          <h2>{result.band}</h2>
          <p>{result.verdict}</p>
          <p className="muted">
            {result.prospectLabel}. Talk ratio: rep {result.talkRatio.rep}% · prospect {result.talkRatio.prospect}%. Ending: {result.ending}.
          </p>
        </div>
      </section>

      <section className="card stack">
        <h3>Stage breakdown</h3>
        <div className="bars">
          {result.stages.map((stage) => (
            <div className="bar" key={stage.key}>
              <label>
                {stage.label} · {stage.score}/{stage.max}
              </label>
              <div className="track">
                <span style={{ width: `${Math.round((stage.score / stage.max) * 100)}%` }} />
              </div>
              <p className="muted">{stage.note}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="card stack">
        <h3>Prospect adaptation</h3>
        <p>{result.prospectAdaptation}</p>
        <p className="muted">{result.prospectSignals.join(" · ")}</p>
      </section>

      {result.criticalFails.length > 0 ? (
        <section className="card stack">
          <h3>Critical fails</h3>
          {result.criticalFails.map((item) => (
            <p key={item} className="error">
              {item}
            </p>
          ))}
        </section>
      ) : null}

      <section className="card stack">
        <h3>Call moments and exact rewrites</h3>
        {result.moments.length === 0 ? <p className="muted">No major leak was quoted. Keep the sequence tight on the next call.</p> : null}
        {result.moments.map((moment) => (
          <div className="moment" key={`${moment.issue}-${moment.quote}`}>
            <div className="quote">
              <p className="kicker">What happened</p>
              <p>“{moment.quote}”</p>
              <p className="muted">{moment.issue}</p>
            </div>
            <div className="quote">
              <p className="kicker">What Suraj would say instead</p>
              <p>
                <em>{moment.rewrite}</em>
              </p>
              <p className="muted">{moment.principle}</p>
            </div>
          </div>
        ))}
      </section>

      <section className="card stack">
        <h3>Objection handling</h3>
        {result.objections.length === 0 ? <p className="muted">No clear objection surfaced in this transcript.</p> : null}
        {result.objections.map((item) => (
          <div className="stack" key={`${item.kind}-${item.quote}`}>
            <p>
              <strong>{item.kind}.</strong> “{item.quote}”
            </p>
            <p className="muted">{item.handled}</p>
            <p>{item.c3Move}</p>
            <p>
              <em>{item.surajLine}</em>
            </p>
          </div>
        ))}
      </section>

      <section className="card stack">
        <h3>Top 3 action steps</h3>
        {result.actions.map((action) => (
          <div key={action.title}>
            <p>
              <strong>{action.title}</strong>
            </p>
            <p className="muted">{action.detail}</p>
            <p>{action.drill}</p>
          </div>
        ))}
        <p className="muted">{result.signOff}</p>
      </section>
    </div>
  );
}
