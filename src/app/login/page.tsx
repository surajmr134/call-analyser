"use client";

import { useEffect, useState } from "react";
import { isInternal } from "@/components/user";

export default function LoginPage() {
  const [identity, setIdentity] = useState("");
  const [accessCode, setAccessCode] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [coachName, setCoachName] = useState("");

  useEffect(() => {
    fetch("/api/auth/coach-offer")
      .then((response) => (response.ok ? response.json() : null))
      .then((data: { available?: boolean; name?: string } | null) => {
        if (data?.available) setCoachName(data.name || "Suraj");
      })
      .catch(() => undefined);
  }, []);

  async function enter(url: string, body?: unknown) {
    setBusy(true);
    setError("");
    try {
      const response = await fetch(url, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: body ? JSON.stringify(body) : undefined,
      });
      const data = (await response.json().catch(() => ({}))) as { ok?: boolean; error?: string; role?: string };
      if (!response.ok || data.ok === false || (body && !data.role)) throw new Error(data.error || "That didn't match. Check both and try again.");
      window.location.href = !data.role || isInternal({ role: data.role }) ? "/coach" : "/";
    } catch (err) {
      setError(err instanceof Error ? err.message : "Sign-in didn't work. Try again.");
      setBusy(false);
    }
  }

  function submit(event: React.FormEvent) {
    event.preventDefault();
    const name = identity.trim();
    // Clients sign in with an email, the team with a username.
    void enter("/api/auth/login", name.includes("@") ? { email: name, accessCode, role: "client" } : { username: name, accessCode, role: "coach" });
  }

  return (
    <main className="wrap page" style={{ maxWidth: 420, paddingTop: "max(56px, 14vh)" }}>
      <div className="stack-lg">
        <div className="stack">
          <p className="brand"><i aria-hidden="true" />HTSyndicate</p>
          <h1>Practise the call before it counts</h1>
        </div>
        <form className="stack" onSubmit={submit}>
          <label className="field">
            Email or team username
            <input value={identity} onChange={(event) => setIdentity(event.target.value)} autoComplete="username" autoCapitalize="none" />
          </label>
          <label className="field">
            Access code
            <input type="password" value={accessCode} onChange={(event) => setAccessCode(event.target.value)} autoComplete="current-password" required />
          </label>
          {error ? <p className="error" role="alert">{error}</p> : null}
          <button className="btn primary big" type="submit" disabled={busy}>{busy ? "Signing in…" : "Sign in"}</button>
          {coachName ? (
            <button className="btn" type="button" disabled={busy} onClick={() => void enter("/api/auth/coach-continue")}>
              Continue as {coachName}
            </button>
          ) : null}
          <p className="faint">Clients: your access code comes from your HTSyndicate coach.</p>
        </form>
      </div>
    </main>
  );
}
