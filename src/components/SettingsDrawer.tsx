"use client";

import { useEffect, useState } from "react";

type EnginePayload = {
  engine: { mode: string; provider: string | null };
  viewer: { name: string; simulated: boolean };
};

export function SettingsDrawer({ onClose }: { onClose: () => void }) {
  const [data, setData] = useState<EnginePayload | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    fetch("/api/engine")
      .then(async (response) => {
        if (!response.ok) throw new Error("Engine status unavailable.");
        return response.json() as Promise<EnginePayload>;
      })
      .then(setData)
      .catch((err: Error) => setError(err.message));
  }, []);

  return (
    <div className="drawer" onClick={onClose}>
      <aside className="drawer-panel stack" onClick={(event) => event.stopPropagation()}>
        <div className="row" style={{ justifyContent: "space-between" }}>
          <h2>Coaching Engine</h2>
          <button className="ghost" type="button" onClick={onClose}>
            Close
          </button>
        </div>
        <p className="muted">
          The room runs on the C3 coaching engine even before a live model key is added. When a key is present on the server, audits and sparring use it, and fall back if the model fails.
        </p>
        {error ? <p className="error">{error}</p> : null}
        {data ? (
          <>
            <div className="card">
              <p className="kicker">Active mode</p>
              <h3>{data.engine.mode === "llm" ? `Live model · ${data.engine.provider}` : "C3 deterministic engine"}</h3>
              <p>
                Keys are read from server secrets: XAI_API_KEY, then OPENAI_API_KEY, then ANTHROPIC_API_KEY. Nothing is stored in the browser.
              </p>
            </div>
            <p className="muted">
              Signed in as {data.viewer.name}.
            </p>
          </>
        ) : (
          <p className="muted">Checking the engine…</p>
        )}
      </aside>
    </div>
  );
}
