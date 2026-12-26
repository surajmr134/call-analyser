"use client";

import { useEffect, useState } from "react";

function isInternalRole(role: string | undefined): boolean {
  return role === "admin" || role === "coach" || role === "team";
}

export default function LoginPage() {
  const [role, setRole] = useState<"client" | "coach">("client");
  const [email, setEmail] = useState("");
  const [username, setUsername] = useState("");
  const [accessCode, setAccessCode] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [coachOffer, setCoachOffer] = useState<{ name: string } | null>(null);

  useEffect(() => {
    fetch("/api/auth/coach-offer")
      .then(async (response) => {
        if (!response.ok) return { available: false };
        return response.json() as Promise<{ available?: boolean; name?: string }>;
      })
      .then((data) => {
        if (data.available) setCoachOffer({ name: data.name || "Suraj" });
      })
      .catch(() => undefined);
  }, []);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    const response = await fetch("/api/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(
        role === "coach" ? { username, accessCode, role } : { email, accessCode, role },
      ),
    });
    const data = (await response.json().catch(() => ({}))) as { ok?: boolean; error?: string; role?: string };
    setBusy(false);
    if (!response.ok || data.ok === false || !data.role) {
      setError(data.error || "Sign-in failed.");
      return;
    }
    window.location.href = isInternalRole(data.role) ? "/coach" : "/";
  }

  async function continueAsCoach() {
    setBusy(true);
    setError("");
    const response = await fetch("/api/auth/coach-continue", { method: "POST" });
    const data = (await response.json().catch(() => ({}))) as { error?: string };
    setBusy(false);
    if (!response.ok) {
      setError(data.error || "Coach sign-in failed.");
      return;
    }
    window.location.href = "/coach";
  }

  return (
    <main className="shell page">
      <section className="card stack" style={{ maxWidth: 520, margin: "40px auto" }}>
        <p className="kicker">HTSyndicate Client Portal</p>
        <h1>Enter the room</h1>
        <p className="muted">
          Active clients sign in with the email and access code from the HTSyndicate Delivery Tracker.
        </p>
        {coachOffer ? (
          <button className="gold" type="button" disabled={busy} onClick={() => void continueAsCoach()}>
            Continue as {coachOffer.name} (Coach / Admin)
          </button>
        ) : null}
        <div className="row">
          <button className={role === "client" ? "gold" : "ghost"} type="button" onClick={() => setRole("client")}>
            Client Login
          </button>
          <button className={role === "coach" ? "gold" : "ghost"} type="button" onClick={() => setRole("coach")}>
            Coach / Team Login
          </button>
        </div>
        {role === "coach" ? (
          <p className="muted">
            Internal team members sign in with a team username and personal team code. Suraj can sign in as suraj with the master admin code or his suraj team code, or leave the username blank and use the master admin code.
          </p>
        ) : null}
        <form className="stack" onSubmit={(event) => void submit(event)}>
          {role === "coach" ? (
            <label>
              Team username
              <input
                value={username}
                onChange={(event) => setUsername(event.target.value)}
                autoComplete="username"
                placeholder="suraj, pawan, shivani.sahu…"
              />
            </label>
          ) : (
            <label>
              Email
              <input value={email} onChange={(event) => setEmail(event.target.value)} autoComplete="username" />
            </label>
          )}
          <label>
            {role === "coach" ? "Team access code" : "Access code"}
            <input
              type="password"
              value={accessCode}
              onChange={(event) => setAccessCode(event.target.value)}
              autoComplete="current-password"
            />
          </label>
          <button className="gold" type="submit" disabled={busy}>
            {busy ? "Checking access…" : role === "coach" ? "Open Team Dashboard" : "Open Client Portal"}
          </button>
        </form>
        {role === "coach" ? (
          <p className="muted">
            First time as Admin? Leave Team username blank and enter your master admin code (CALL_ANALYSER_COACH_ACCESS). Once inside, open the Team Access tab to view and copy all 6 team codes.
          </p>
        ) : null}
        {error ? <p className="error">{error}</p> : null}
      </section>
    </main>
  );
}
