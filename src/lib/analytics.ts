import { sql } from "./db";
import { clientRollup } from "./telemetry";

type EventRow = {
  client_id: string;
  client_name: string;
  client_email: string;
  activity_type: string;
  score: number | null;
  duration_minutes: string | number;
  blind_spots: string;
  created_at: string | Date;
};

export async function groupAnalytics() {
  const clients = await sql<{
    id: string;
    name: string;
    email: string;
    status: string;
    demo: boolean;
  }>(`select id, name, email, status, demo from portal_clients order by name`);
  const events = await sql<EventRow>(
    `select client_id, client_name, client_email, activity_type, score, duration_minutes, blind_spots, created_at
     from practice_events where actor_type = 'client' order by created_at asc`,
  );
  const scored = events.filter((event) => event.activity_type !== "feedback_applied" && event.score !== null);
  const hours = events.reduce((sum, event) => sum + Number(event.duration_minutes || 0), 0) / 60;
  const leaderboard = [];
  for (const client of clients) {
    const rollup = await clientRollup(client.id);
    const last = [...events].reverse().find((event) => event.client_id === client.id);
    const improvement =
      rollup.firstScore !== null && rollup.latestScore !== null ? rollup.latestScore - rollup.firstScore : 0;
    const inactiveDays = last
      ? Math.floor((Date.now() - new Date(last.created_at).getTime()) / 86400000)
      : 999;
    const atRisk =
      client.status.toLowerCase() === "active" &&
      (rollup.reps === 0 || inactiveDays >= 7 || (rollup.feedbackTotalCount > 0 && rollup.feedbackAppliedPct < 40));
    leaderboard.push({
      id: client.id,
      name: client.name,
      email: client.email,
      status: client.status,
      demo: client.demo,
      ...rollup,
      improvement,
      inactiveDays: inactiveDays === 999 ? null : inactiveDays,
      atRisk,
    });
  }
  leaderboard.sort((a, b) => b.averageScore - a.averageScore || b.reps - a.reps);

  const graph = scored.map((event) => ({
    date: new Date(event.created_at).toISOString(),
    score: Number(event.score),
  }));

  const improvements = leaderboard.filter((row) => row.firstScore !== null && row.latestScore !== null);
  const feedbackApplied = leaderboard.reduce((sum, row) => sum + row.feedbackAppliedCount, 0);
  const feedbackTotal = leaderboard.reduce((sum, row) => sum + row.feedbackTotalCount, 0);

  return {
    totalHours: Math.round(hours * 100) / 100,
    totalReps: scored.length,
    averageScore: scored.length
      ? Math.round(scored.reduce((sum, event) => sum + Number(event.score), 0) / scored.length)
      : 0,
    averageImprovement: improvements.length
      ? Math.round(improvements.reduce((sum, row) => sum + row.improvement, 0) / improvements.length)
      : 0,
    feedbackAppliedPct: feedbackTotal ? Math.round((feedbackApplied / feedbackTotal) * 100) : 0,
    graph,
    leaderboard,
    atRisk: leaderboard.filter((row) => row.atRisk),
  };
}

export async function clientAnalytics(clientId: string) {
  const clients = await sql<{ id: string; name: string; email: string; status: string; demo: boolean }>(
    `select id, name, email, status, demo from portal_clients where id = $1`,
    [clientId],
  );
  const client = clients[0];
  if (!client) return null;
  const rollup = await clientRollup(clientId);
  const events = await sql<EventRow>(
    `select client_id, client_name, client_email, activity_type, score, duration_minutes, blind_spots, created_at
     from practice_events where client_id = $1 and actor_type = 'client' and activity_type <> 'feedback_applied' order by created_at asc`,
    [clientId],
  );
  const spots = new Map<string, number>();
  for (const event of events) {
    const labels = JSON.parse(event.blind_spots || "[]") as string[];
    for (const label of labels) spots.set(label, (spots.get(label) ?? 0) + 1);
  }
  const records = await sql<{
    id: string;
    kind: string;
    call_type: string;
    score: number;
    title: string;
    duration_minutes: string | number | null;
    created_at: string | Date;
  }>(
    `select id, kind, call_type, score, title, duration_minutes, created_at
     from call_records where owner_sub = $1 order by created_at desc limit 40`,
    [clientId],
  );
  return {
    client,
    ...rollup,
    improvement:
      rollup.firstScore !== null && rollup.latestScore !== null ? rollup.latestScore - rollup.firstScore : 0,
    graph: events
      .filter((event) => event.score !== null)
      .map((event) => ({
        date: new Date(event.created_at).toISOString(),
        score: Number(event.score),
        activity: event.activity_type,
      })),
    blindSpots: [...spots.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([label, count]) => ({ label, count })),
    history: records.map((record) => ({
      id: record.id,
      kind: record.kind,
      callType: record.call_type,
      score: Number(record.score),
      title: record.title,
      durationMinutes: Number(record.duration_minutes ?? 0),
      createdAt: new Date(record.created_at).toISOString(),
    })),
  };
}
