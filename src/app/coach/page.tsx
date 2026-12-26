"use client";

import { useEffect, useState } from "react";
import { ScoreGraph } from "@/components/ScoreGraph";
import { Segmented } from "@/components/Segmented";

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
  const [newName, setNewName] = useState("");
  const [newUsername, setNewUsername] = useState("");
  const [newRole, setNewRole] = useState("team");
  const [newTitle, setNewTitle] = useState("");
  const [adminCode, setAdminCode] = useState("");

  async function load() {
    const response = await fetch("/api/coach");
    const payload = (await response.json()) as GroupPayload & { error?: string };
    if (!response.ok) throw new Error(payload.error || "The team page didn't load. Refresh it.");
    setData(payload);
  }

  useEffect(() => {
    load().catch((err: Error) => setError(err.message));
  }, []);

  async function act(body: Record<string, string>) {
    setError("");
    setNotice("");
    setIssued("");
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
      setError(payload.error || "That didn't work. Try again.");
      return;
    }
    if (payload.accessCode) setIssued(`Access code for ${payload.email}: ${payload.accessCode}`);
    if (payload.code && payload.username) setIssued(`New team code for ${payload.username}: ${payload.code}`);
    if (body.action === "simulate-cancel") setNotice("The test client is cancelled and signed out.");
    if (body.action === "restore-demo") setNotice("Test clients are active again.");
    if (body.action === "set-team-status") setNotice("Login updated.");
    if (body.action === "add-team-member") setNotice("Added. Copy their login below.");
    if (body.action === "set-admin-code") {
      setNotice("Saved. Use this code with the username suraj next time you sign in.");
      setAdminCode("");
    }
    await load();
  }

  async function openProfile(kind: "clientId" | "teamId", id: string) {
    const response = await fetch(`/api/coach?${kind}=${encodeURIComponent(id)}`);
    const payload = (await response.json()) as Profile & { error?: string };
    if (!response.ok) {
      setError(payload.error || "That profile didn't load. Try again.");
      return;
    }
    setProfile(payload);
  }

  async function copy(text: string, done: string) {
    await navigator.clipboard.writeText(text);
    setNotice(done);
  }

  async function copyCredentials(member: TeamAccess) {
    const text = [
      "HTSyndicate Call Analyser",
      `${window.location.origin}/login`,
      `Username: ${member.username}`,
      `Team code: ${member.code}`,
    ].join("\n");
    await copy(text, `Copied ${member.name}'s login. Paste it into WhatsApp.`);
  }

  const canManage = Boolean(data?.viewer.canManageClients);
  const tabs: Array<{ value: Tab; label: string }> = [
    { value: "clients", label: "Clients" },
    ...(data?.viewer.canViewTeam ? [{ value: "team" as const, label: "Team" }] : []),
    ...(data?.viewer.canManageTeam ? [{ value: "access" as const, label: "Logins" }] : []),
  ];
  const summary = tab === "team" ? data?.team : data?.group;
  const surajCode = data?.teamAccess.find((member) => member.username === "suraj")?.code;

  return (
    <main className="wrap page stack-lg">
      <div className="between">
        <h1>Team</h1>
        {tabs.length > 1 ? (
          <Segmented label="View" value={tab} options={tabs} onChange={(value) => { setTab(value); setIssued(""); setNotice(""); }} />
        ) : null}
      </div>

      {error || notice || issued ? (
        <div role="status">
          {error ? <p className="error">{error}</p> : null}
          {notice ? <p className="ok">{notice}</p> : null}
          {issued ? <p className="ok">{issued}</p> : null}
        </div>
      ) : null}
      {!data && !error ? <p className="soft">Loading…</p> : null}

      {data && summary && tab !== "access" ? (
        <>
          <section className="panel stack">
            <dl className="figures">
              <div><dt>Average score</dt><dd className="num">{summary.averageScore}</dd></div>
              <div><dt>Improvement</dt><dd className="num">{summary.averageImprovement > 0 ? "+" : ""}{summary.averageImprovement}</dd></div>
              <div><dt>Calls</dt><dd className="num">{summary.totalReps}</dd></div>
              <div><dt>Hours</dt><dd className="num">{summary.totalHours}</dd></div>
              <div><dt>Fixes practised</dt><dd className="num">{summary.feedbackAppliedPct}%</dd></div>
            </dl>
            <ScoreGraph points={summary.graph} />
          </section>

          {tab === "clients" ? (
            <section className="stack">
              <h2>Clients</h2>
              {data.group.leaderboard.length === 0 ? <p className="soft">No clients have practised yet.</p> : null}
              <ul className="list">
                {data.group.leaderboard.map((client) => (
                  <li className="list-row" key={client.id}>
                    <div>
                      <button className="link" style={{ padding: 0, color: "inherit" }} type="button" onClick={() => void openProfile("clientId", client.id)}>
                        <strong>{client.name}</strong>
                      </button>
                      <p className="faint">
                        {client.reps} {client.reps === 1 ? "call" : "calls"}, {client.hours} hours{client.status === "active" ? "" : `, ${client.status}`}
                        {client.atRisk ? <span className="error">. Needs a nudge</span> : null}
                      </p>
                    </div>
                    <div className="row">
                      <span className="pill num">{client.averageScore}</span>
                      {canManage ? (
                        <button
                          className="btn small"
                          type="button"
                          onClick={() => void act({ action: "set-status", clientId: client.id, status: client.status === "active" ? "paused" : "active" })}
                        >
                          {client.status === "active" ? "Pause" : "Restore"}
                        </button>
                      ) : null}
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          ) : (
            <section className="stack">
              <h2>Your team</h2>
              <ul className="list">
                {data.team?.leaderboard.map((member) => (
                  <li key={member.id}>
                    <button className="list-row" type="button" onClick={() => void openProfile("teamId", member.id)}>
                      <div>
                        <strong>{member.name}</strong>
                        <p className="faint">{member.title}. {member.reps} {member.reps === 1 ? "call" : "calls"}, {member.hours} hours</p>
                      </div>
                      <span className="pill num">{member.averageScore}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
      ) : null}

      {data && tab === "clients" && canManage ? (
        <section>
          <details className="more">
            <summary>Add a client login</summary>
            <form className="stack narrow" style={{ marginInline: 0 }} onSubmit={(event) => { event.preventDefault(); void act({ action: "create-client", name, email }); }}>
              <label className="field">Name<input required value={name} onChange={(event) => setName(event.target.value)} /></label>
              <label className="field">Email<input required type="email" value={email} onChange={(event) => setEmail(event.target.value)} /></label>
              <div><button className="btn primary" type="submit">Create login</button></div>
            </form>
          </details>
          <details className="more">
            <summary>Tracker sync and test clients</summary>
            <div className="stack">
              <p className="soft">
                Practice is sent to the Delivery Tracker automatically.
                {Object.keys(data.sync ?? {}).length ? ` Queue: ${Object.entries(data.sync).map(([key, count]) => `${count} ${key}`).join(", ")}.` : " Nothing is waiting."}
              </p>
              <div><button className="btn small" type="button" onClick={() => void act({ action: "flush-sync" })}>Send again now</button></div>
              {data.demoClients.length ? (
                <>
                  <h3>Test clients</h3>
                  {data.demoClients.map((client) => (
                    <p className="soft" key={client.email}>{client.name}, {client.email}, {client.status}, code {client.code}</p>
                  ))}
                  <div className="row">
                    <button className="btn small danger" type="button" onClick={() => void act({ action: "simulate-cancel" })}>Test a cancelled client</button>
                    <button className="btn small" type="button" onClick={() => void act({ action: "restore-demo" })}>Restore test clients</button>
                  </div>
                </>
              ) : null}
            </div>
          </details>
        </section>
      ) : null}

      {data && tab === "access" && data.viewer.canManageTeam ? (
        <>
          <section className="stack">
            <h2>Team logins</h2>
            <ul className="list">
              {data.teamAccess.map((member) => (
                <li className="list-row" style={{ flexWrap: "wrap" }} key={member.id}>
                  <div>
                    <strong>{member.name}</strong>
                    <p className="faint">{member.username}, {member.title}{member.status === "active" ? "" : ", turned off"}</p>
                  </div>
                  <div className="row">
                    <button className="btn small" type="button" onClick={() => void copyCredentials(member)}>Copy login</button>
                    <button className="btn small" type="button" onClick={() => void act({ action: "rotate-team-code", memberId: member.id })}>New code</button>
                    {member.username === "suraj" ? null : (
                      <button
                        className={member.status === "active" ? "btn small danger" : "btn small"}
                        type="button"
                        onClick={() => void act({ action: "set-team-status", memberId: member.id, status: member.status === "active" ? "disabled" : "active" })}
                      >
                        {member.status === "active" ? "Turn off" : "Turn on"}
                      </button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          </section>
          <section>
            <details className="more">
              <summary>Add a team member</summary>
              <form
                className="stack narrow"
                style={{ marginInline: 0 }}
                onSubmit={(event) => { event.preventDefault(); void act({ action: "add-team-member", name: newName, username: newUsername, role: newRole, title: newTitle }); }}
              >
                <label className="field">Name<input required value={newName} onChange={(event) => setNewName(event.target.value)} /></label>
                <label className="field">Username<input required value={newUsername} onChange={(event) => setNewUsername(event.target.value)} autoCapitalize="none" /></label>
                <label className="field">Job title<input value={newTitle} onChange={(event) => setNewTitle(event.target.value)} /></label>
                <label className="field">
                  Access
                  <select value={newRole} onChange={(event) => setNewRole(event.target.value)}>
                    <option value="team">Team</option>
                    <option value="coach">Coach</option>
                    <option value="admin">Admin</option>
                  </select>
                </label>
                <div><button className="btn primary" type="submit">Add team member</button></div>
              </form>
            </details>
            <details className="more">
              <summary>Change your admin code</summary>
              <form className="stack narrow" style={{ marginInline: 0 }} onSubmit={(event) => { event.preventDefault(); void act({ action: "set-admin-code", code: adminCode }); }}>
                <label className="field">
                  New code, at least 8 characters
                  <input required minLength={8} value={adminCode} onChange={(event) => setAdminCode(event.target.value)} autoComplete="new-password" />
                </label>
                <div className="row">
                  <button className="btn primary" type="submit">Save code</button>
                  {surajCode ? <button className="btn" type="button" onClick={() => void copy(surajCode, "Copied your current code.")}>Copy current code</button> : null}
                </div>
              </form>
            </details>
          </section>
        </>
      ) : null}

      {profile ? (
        <div className="scrim" onClick={() => setProfile(null)}>
          <aside className="side stack" role="dialog" aria-label={profile.client?.name || profile.member?.name} onClick={(event) => event.stopPropagation()}>
            <div className="between">
              <h2>{profile.client?.name || profile.member?.name}</h2>
              <button className="btn small" type="button" autoFocus onClick={() => setProfile(null)}>Close</button>
            </div>
            <p className="faint">{profile.client ? profile.client.email : `${profile.member?.username}, ${profile.member?.title}`}</p>
            <dl className="figures">
              <div><dt>Calls</dt><dd className="num">{profile.reps}</dd></div>
              <div><dt>Hours</dt><dd className="num">{profile.hours}</dd></div>
              <div><dt>Improvement</dt><dd className="num">{profile.improvement > 0 ? "+" : ""}{profile.improvement}</dd></div>
              <div><dt>Fixes practised</dt><dd className="num">{profile.feedbackAppliedPct}%</dd></div>
            </dl>
            <ScoreGraph points={profile.graph} />
            {profile.blindSpots.length ? (
              <p><span className="soft">Keeps slipping on: </span>{profile.blindSpots.map((spot) => spot.label).join(", ")}</p>
            ) : null}
            <ul className="list">
              {profile.history.map((item) => (
                <li className="list-row" key={item.id}>
                  <div><strong>{item.title}</strong><p className="faint">{item.durationMinutes} min</p></div>
                  <span className="pill num">{item.score}</span>
                </li>
              ))}
            </ul>
          </aside>
        </div>
      ) : null}
    </main>
  );
}
