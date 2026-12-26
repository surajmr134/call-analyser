"use client";

import { useEffect, useState } from "react";
import { ScoreGraph } from "@/components/ScoreGraph";

type Leader = {
  id: string;
  name: string;
  email: string;
  status: string;
  hours: number;
  reps: number;
  averageScore: number;
  latestScore?: number | null;
  improvement: number;
  feedbackAppliedPct: number;
  atRisk: boolean;
};

type TeamLeader = {
  id: string;
  name: string;
  username: string;
  role: string;
  title: string;
  status: string;
  hours: number;
  reps: number;
  averageScore: number;
  latestScore: number | null;
  improvement: number;
  feedbackAppliedPct: number;
};

type TeamAccess = {
  id: string;
  username: string;
  name: string;
  role: string;
  title: string;
  status: string;
  code: string;
};

type GroupPayload = {
  viewer: {
    role: string;
    name: string;
    username: string;
    canManageClients: boolean;
    canViewTeam: boolean;
    canManageTeam: boolean;
  };
  group: {
    totalHours: number;
    totalReps: number;
    averageScore: number;
    averageImprovement: number;
    feedbackAppliedPct: number;
    graph: Array<{ date: string; score: number }>;
    leaderboard: Leader[];
    atRisk: Leader[];
  };
  team: {
    totalHours: number;
    totalReps: number;
    averageScore: number;
    averageImprovement: number;
    feedbackAppliedPct: number;
    graph: Array<{ date: string; score: number }>;
    leaderboard: TeamLeader[];
  } | null;
  teamAccess: TeamAccess[];
  demoClients: Array<{ email: string; name: string; code: string; status: string }>;
  tracker: { connected: boolean; source: string };
  sync: Record<string, number>;
};

type Profile = {
  client?: { id: string; name: string; email: string; status: string };
  member?: { id: string; name: string; username: string; role: string; title: string; status: string };
  hours: number;
  reps: number;
  feedbackAppliedPct: number;
  improvement: number;
  latestScore?: number | null;
  graph: Array<{ date: string; score: number }>;
  blindSpots: Array<{ label: string; count: number }>;
  history: Array<{ id: string; title: string; kind: string; score: number; durationMinutes: number; createdAt: string }>;
};

type Tab = "clients" | "team" | "access";

export default function CoachPage() {
  const [tab, setTab] = useState<Tab>("clients");
  const [data, setData] = useState<GroupPayload | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [error, setError] = useState("");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [issued, setIssued] = useState("");
  const [notice, setNotice] = useState("");
  const [copied, setCopied] = useState("");
  const [newName, setNewName] = useState("");
  const [newUsername, setNewUsername] = useState("");
  const [newRole, setNewRole] = useState("team");
  const [newTitle, setNewTitle] = useState("");
  const [adminCode, setAdminCode] = useState("");

  async function load() {
    const response = await fetch("/api/coach");
    const payload = (await response.json()) as GroupPayload & { error?: string };
    if (!response.ok) throw new Error(payload.error || "Coach dashboard unavailable.");
    setData(payload);
  }

  useEffect(() => {
    load().catch((err: Error) => setError(err.message));
  }, []);

  async function act(body: Record<string, string>) {
    setError("");
    setNotice("");
    const response = await fetch("/api/coach", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    const payload = (await response.json()) as {
      error?: string;
      accessCode?: string;
      email?: string;
      username?: string;
      code?: string;
    };
    if (!response.ok) {
      setError(payload.error || "That coach action failed.");
      return;
    }
    if (payload.accessCode) setIssued(`Access code for ${payload.email}: ${payload.accessCode}`);
    if (payload.code && payload.username) setIssued(`New team code for ${payload.username}: ${payload.code}`);
    if (body.action === "simulate-cancel") setNotice("Demo client cancelled. Their next login and any live session are revoked.");
    if (body.action === "restore-demo") setNotice("Demo clients restored to active.");
    if (body.action === "set-team-status") setNotice("Team access updated.");
    if (body.action === "add-team-member") setNotice("Team member added. Copy their credentials from Team Access.");
    if (body.action === "set-admin-code") {
      setNotice("Suraj admin code updated. Use username suraj with this code on the next sign-in.");
      setAdminCode("");
    }
    await load();
  }

  async function openClient(id: string) {
    const response = await fetch(`/api/coach?clientId=${encodeURIComponent(id)}`);
    const payload = (await response.json()) as Profile & { error?: string };
    if (!response.ok) {
      setError(payload.error || "Client profile unavailable.");
      return;
    }
    setProfile(payload);
  }

  async function openTeamMember(id: string) {
    const response = await fetch(`/api/coach?teamId=${encodeURIComponent(id)}`);
    const payload = (await response.json()) as Profile & { error?: string };
    if (!response.ok) {
      setError(payload.error || "Team profile unavailable.");
      return;
    }
    setProfile(payload);
  }

  async function copySurajCode(code: string) {
    await navigator.clipboard.writeText(code);
    setCopied("Copied Suraj's admin code.");
  }

  async function copyCredentials(member: TeamAccess) {
    const text = [
      "HTSyndicate Call Analyser",
      `${window.location.origin}/login`,
      `Username: ${member.username}`,
      `Team code: ${member.code}`,
    ].join("\n");
    await navigator.clipboard.writeText(text);
    setCopied(`Copied ${member.name}'s login for WhatsApp.`);
  }

  const canManage = Boolean(data?.viewer.canManageClients);

  return (
    <main className="shell page stack">
      <div>
        <p className="kicker">Coach Dashboard</p>
        <h1>Clients and internal team</h1>
        <p className="lede">Client cohort metrics stay separate from internal sales-team practice.</p>
      </div>
      {error ? <p className="error">{error}</p> : null}
      {notice ? <p className="ok">{notice}</p> : null}
      {copied ? <p className="ok">{copied}</p> : null}

      <div className="row">
        <button className={tab === "clients" ? "gold" : "ghost"} type="button" onClick={() => { setTab("clients"); setProfile(null); }}>
          Clients
        </button>
        {data?.viewer.canViewTeam ? (
          <button className={tab === "team" ? "gold" : "ghost"} type="button" onClick={() => { setTab("team"); setProfile(null); }}>
            Internal Team
          </button>
        ) : null}
        {data?.viewer.canManageTeam ? (
          <button className={tab === "access" ? "gold" : "ghost"} type="button" onClick={() => { setTab("access"); setProfile(null); }}>
            Team Access
          </button>
        ) : null}
      </div>

      {!data ? <p className="muted">Loading coach telemetry…</p> : null}

      {data && tab === "clients" ? (
        <>
          <section className="grid-3">
            <article className="card"><p className="kicker">Hours practiced</p><h2>{data.group.totalHours}</h2></article>
            <article className="card"><p className="kicker">Total reps</p><h2>{data.group.totalReps}</h2></article>
            <article className="card"><p className="kicker">Average C3 score</p><h2>{data.group.averageScore}</h2></article>
            <article className="card"><p className="kicker">Average improvement</p><h2>{data.group.averageImprovement}</h2></article>
            <article className="card"><p className="kicker">Feedback applied</p><h2>{data.group.feedbackAppliedPct}%</h2></article>
            <article className="card"><p className="kicker">At-risk clients</p><h2>{data.group.atRisk.length}</h2></article>
          </section>

          <section className="card stack">
            <h3>Group improvement</h3>
            <ScoreGraph points={data.group.graph} />
          </section>

          <section className="card stack">
            <h3>Client leaderboard</h3>
            {data.group.leaderboard.map((client) => (
              <div className="history-item" key={client.id}>
                <div>
                  <strong>{client.name}</strong>
                  <p className="muted">
                    {client.email} · {client.status} · {client.reps} reps · {client.hours}h · feedback {client.feedbackAppliedPct}%
                    {client.atRisk ? " · at risk" : ""}
                  </p>
                </div>
                <div className="row">
                  <button className="ghost" type="button" onClick={() => void openClient(client.id)}>
                    Open profile
                  </button>
                  {canManage ? (
                    client.status === "active" ? (
                      <button className="ghost" type="button" onClick={() => void act({ action: "set-status", clientId: client.id, status: "paused" })}>
                        Pause
                      </button>
                    ) : (
                      <button className="ghost" type="button" onClick={() => void act({ action: "set-status", clientId: client.id, status: "active" })}>
                        Restore
                      </button>
                    )
                  ) : null}
                </div>
              </div>
            ))}
          </section>

          <section className="card stack">
            <h3>Low-activity flags</h3>
            {data.group.atRisk.length === 0 ? <p className="muted">No at-risk flags right now.</p> : null}
            {data.group.atRisk.map((client) => (
              <p key={client.id}>{client.name} needs a nudge. Status {client.status}, {client.reps} reps.</p>
            ))}
          </section>

          {canManage ? (
            <>
              <section className="card stack">
                <h3>Issue a client login</h3>
                <label>Name<input value={name} onChange={(event) => setName(event.target.value)} /></label>
                <label>Email<input value={email} onChange={(event) => setEmail(event.target.value)} /></label>
                <button className="gold" type="button" onClick={() => void act({ action: "create-client", name, email })}>
                  Create client access
                </button>
                {issued ? <p className="ok">{issued}</p> : null}
              </section>

              <section className="card stack">
                <h3>Demo lockout test</h3>
                <p className="muted">
                  Sample client roster for testing lockout. Live HTSyndicate clients sign in with their Delivery Tracker email and access code.
                </p>
                {data.demoClients.map((client) => (
                  <p key={client.email}>
                    {client.name} · {client.email} · {client.status} · code {client.code}
                  </p>
                ))}
                <div className="row">
                  <button className="danger" type="button" onClick={() => void act({ action: "simulate-cancel" })}>
                    Simulate Client Cancelled → Verify Auto-Revoke
                  </button>
                  <button className="ghost" type="button" onClick={() => void act({ action: "restore-demo" })}>
                    Restore demo clients
                  </button>
                </div>
              </section>

              <section className="card stack">
                <h3>Delivery Tracker sync</h3>
                <p className="muted">
                  Live HTSyndicate Delivery Tracker sync is on. Client practice posts automatically with each client&apos;s email and access code.
                </p>
                <p className="muted">Sync queue: {JSON.stringify(data.sync ?? {})}</p>
                <button className="ghost" type="button" onClick={() => void act({ action: "flush-sync" })}>
                  Retry sync
                </button>
              </section>
            </>
          ) : (
            <p className="muted">Client metrics are read-only for the internal team.</p>
          )}
        </>
      ) : null}

      {data && tab === "team" && data.team ? (
        <>
          <section className="grid-3">
            <article className="card"><p className="kicker">Team hours practiced</p><h2>{data.team.totalHours}</h2></article>
            <article className="card"><p className="kicker">Team reps</p><h2>{data.team.totalReps}</h2></article>
            <article className="card"><p className="kicker">Team average C3 score</p><h2>{data.team.averageScore}</h2></article>
            <article className="card"><p className="kicker">Team improvement</p><h2>{data.team.averageImprovement}</h2></article>
            <article className="card"><p className="kicker">Feedback applied</p><h2>{data.team.feedbackAppliedPct}%</h2></article>
          </section>

          <section className="card stack">
            <h3>Team improvement graph</h3>
            <ScoreGraph points={data.team.graph} />
          </section>

          <section className="card stack">
            <h3>Internal team breakdown</h3>
            {data.team.leaderboard.map((member) => (
              <div className="history-item" key={member.id}>
                <div>
                  <strong>{member.name}</strong>
                  <p className="muted">
                    {member.username} · {member.title} · {member.hours}h · {member.reps} reps · latest {member.latestScore ?? "—"} · improvement {member.improvement} · feedback {member.feedbackAppliedPct}%
                  </p>
                </div>
                <button className="ghost" type="button" onClick={() => void openTeamMember(member.id)}>
                  Open profile
                </button>
              </div>
            ))}
          </section>
        </>
      ) : null}

      {data && tab === "access" && data.viewer.canManageTeam ? (
        <>
          <section className="card stack">
            <h3>Suraj admin code</h3>
            <p className="muted">
              Current suraj code: {data.teamAccess.find((member) => member.username === "suraj")?.code || "Not ready yet"}
            </p>
            <div className="row">
              <button
                className="gold"
                type="button"
                onClick={() => {
                  const code = data.teamAccess.find((member) => member.username === "suraj")?.code;
                  if (code) void copySurajCode(code);
                }}
              >
                Copy admin code
              </button>
            </div>
            <label>
              Set custom admin code
              <input
                value={adminCode}
                onChange={(event) => setAdminCode(event.target.value)}
                autoComplete="new-password"
                placeholder="At least 8 characters"
              />
            </label>
            <button className="gold" type="button" onClick={() => void act({ action: "set-admin-code", code: adminCode })}>
              Set Custom Admin Code
            </button>
          </section>

          <section className="card stack">
            <h3>Internal team access</h3>
            <p className="muted">Copy a login, rotate a code, or disable access if someone leaves. Shivani Sahu is the internal closer, not a client.</p>
            {data.teamAccess.map((member) => (
              <div className="history-item" key={member.id}>
                <div>
                  <strong>{member.name}</strong>
                  <p className="muted">
                    {member.username} · {member.role} · {member.title} · {member.status === "active" ? "Active" : "Disabled"} · {member.code}
                  </p>
                </div>
                <div className="row">
                  <button className="gold" type="button" onClick={() => void copyCredentials(member)}>
                    Copy Credentials
                  </button>
                  <button className="ghost" type="button" onClick={() => void act({ action: "rotate-team-code", memberId: member.id })}>
                    Rotate code
                  </button>
                  {member.username === "suraj" ? null : member.status === "active" ? (
                    <button className="danger" type="button" onClick={() => void act({ action: "set-team-status", memberId: member.id, status: "disabled" })}>
                      Disable
                    </button>
                  ) : (
                    <button className="ghost" type="button" onClick={() => void act({ action: "set-team-status", memberId: member.id, status: "active" })}>
                      Restore
                    </button>
                  )}
                </div>
              </div>
            ))}
            {issued ? <p className="ok">{issued}</p> : null}
          </section>

          <section className="card stack">
            <h3>Add new team member</h3>
            <label>Name<input value={newName} onChange={(event) => setNewName(event.target.value)} /></label>
            <label>Username<input value={newUsername} onChange={(event) => setNewUsername(event.target.value)} /></label>
            <label>
              Role
              <select value={newRole} onChange={(event) => setNewRole(event.target.value)}>
                <option value="team">Team</option>
                <option value="coach">Coach</option>
                <option value="admin">Admin</option>
              </select>
            </label>
            <label>Title<input value={newTitle} onChange={(event) => setNewTitle(event.target.value)} /></label>
            <button
              className="gold"
              type="button"
              onClick={() => void act({ action: "add-team-member", name: newName, username: newUsername, role: newRole, title: newTitle })}
            >
              Add team member
            </button>
          </section>
        </>
      ) : null}

      {profile ? (
        <section className="card stack">
          <h3>{profile.client?.name || profile.member?.name}</h3>
          <p className="muted">
            {profile.client
              ? `${profile.client.email} · ${profile.client.status}`
              : `${profile.member?.username} · ${profile.member?.title} · ${profile.member?.status}`}
            {` · ${profile.hours} hours · ${profile.reps} reps · feedback ${profile.feedbackAppliedPct}% · improvement ${profile.improvement}`}
          </p>
          <ScoreGraph points={profile.graph} />
          <p>Recurring blind spots: {profile.blindSpots.map((spot) => `${spot.label} (${spot.count})`).join(", ") || "None yet"}</p>
          {profile.history.map((item) => (
            <p key={item.id} className="muted">
              {item.title} · {item.kind} · score {item.score} · {item.durationMinutes} min
            </p>
          ))}
        </section>
      ) : null}
    </main>
  );
}
