import { isBlockedStatus, shouldRevokeClientSession } from "./access-status";
import { sql } from "./db";

export { isBlockedStatus, shouldRevokeClientSession };

export type TrackerAccess = {
  allowed: boolean;
  status: string;
  reason?: string;
  clientId?: string;
  name?: string;
  email?: string;
  source: "tracker" | "local" | "demo";
};

export type CallAnalyserLog = {
  email: string;
  code: string;
  activity_type: string;
  call_type?: string | null;
  duration_minutes: number;
  score?: number | null;
  feedback_applied: number;
  feedback_total: number;
  prospect_type?: string | null;
  blind_spots: string[];
  created_at: string;
};

export async function getSetting(key: string): Promise<string> {
  const rows = await sql<{ value: string }>(`select value from portal_settings where key = $1`, [key]);
  return rows[0]?.value ?? "";
}

export async function setSetting(key: string, value: string): Promise<void> {
  await sql(
    `insert into portal_settings (key, value, updated_at) values ($1, $2, now())
     on conflict (key) do update set value = excluded.value, updated_at = now()`,
    [key, value],
  );
}

export async function trackerConfig(): Promise<{ url: string; configured: boolean; source: "environment" | "default" }> {
  const fromEnv = process.env.DELIVERY_TRACKER_WEBHOOK_URL?.trim() ?? "";
  return { url: fromEnv, configured: fromEnv !== "", source: fromEnv ? "environment" : "default" };
}

export function assertTrackerUrl(raw: string): string {
  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    throw new Error("Enter a valid Delivery Tracker web app URL.");
  }
  if (parsed.protocol !== "https:") throw new Error("The Delivery Tracker URL must use https.");
  const host = parsed.hostname.toLowerCase();
  const allowed =
    host === "script.google.com" ||
    host.endsWith(".googleusercontent.com") ||
    host === "script.googleusercontent.com";
  if (!allowed) throw new Error("Use the Google Apps Script web app URL for the Delivery Tracker.");
  return parsed.toString();
}

async function postTracker(body: Record<string, unknown>): Promise<unknown> {
  const config = await trackerConfig();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    let url = assertTrackerUrl(config.url);
    let method: "POST" | "GET" = "POST";
    let payload: string | undefined = JSON.stringify(body);
    for (let hop = 0; hop < 5; hop += 1) {
      const response = await fetch(url, {
        method,
        signal: controller.signal,
        headers: method === "POST" ? { "content-type": "application/json" } : undefined,
        body: method === "POST" ? payload : undefined,
        redirect: "manual",
      });
      if (response.status >= 300 && response.status < 400) {
        const location = response.headers.get("location");
        if (!location) throw new Error("Delivery Tracker redirected without a destination.");
        url = assertTrackerUrl(new URL(location, url).toString());
        if (response.status === 301 || response.status === 302 || response.status === 303) {
          method = "GET";
          payload = undefined;
        }
        continue;
      }
      const text = await response.text();
      try {
        return JSON.parse(text) as unknown;
      } catch {
        throw new Error("Delivery Tracker returned a non-JSON response.");
      }
    }
    throw new Error("Delivery Tracker redirected too many times.");
  } finally {
    clearTimeout(timer);
  }
}

function readAccess(payload: unknown): TrackerAccess {
  const data = payload && typeof payload === "object" ? (payload as Record<string, unknown>) : {};
  const status = String(data.status ?? "").trim();
  const reason = typeof data.reason === "string" ? data.reason : undefined;
  const allowedFlag = data.allowed;
  const allowed =
    allowedFlag === true && !isBlockedStatus(status || "active")
      ? true
      : allowedFlag === true && status === ""
        ? true
        : false;
  return {
    allowed: allowed && !isBlockedStatus(status),
    status: status || (allowed ? "active" : "unknown"),
    reason,
    clientId:
      typeof data.client_id === "string"
        ? data.client_id
        : typeof data.clientId === "string"
          ? data.clientId
          : typeof data.id === "string"
            ? data.id
            : undefined,
    name:
      typeof data.client_name === "string"
        ? data.client_name
        : typeof data.name === "string"
          ? data.name
          : undefined,
    email: typeof data.email === "string" ? data.email : undefined,
    source: "tracker",
  };
}

export async function checkClientAccess(email: string, code: string): Promise<TrackerAccess> {
  const payload = await postTracker({
    action: "checkClientAccess",
    email,
    code,
  });
  return readAccess(payload);
}

export async function logCallAnalyser(payload: CallAnalyserLog): Promise<void> {
  const result = await postTracker({
    action: "logCallAnalyser",
    email: payload.email,
    code: payload.code,
    activity_type: payload.activity_type,
    call_type: payload.call_type ?? "",
    duration_minutes: payload.duration_minutes,
    score: payload.score ?? null,
    feedback_applied: payload.feedback_applied,
    feedback_total: payload.feedback_total,
    prospect_type: payload.prospect_type ?? "",
    blind_spots: payload.blind_spots,
    created_at: payload.created_at,
  });
  const data = result && typeof result === "object" ? (result as Record<string, unknown>) : {};
  if (data.ok !== true || data.allowed === false) {
    throw new Error(typeof data.reason === "string" ? data.reason : "Delivery Tracker rejected the practice event.");
  }
}
