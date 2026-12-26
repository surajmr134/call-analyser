const BLOCKED = new Set(["cancelled", "canceled", "paused", "churned", "inactive", "removed"]);

export function isBlockedStatus(status: string): boolean {
  return BLOCKED.has(status.trim().toLowerCase());
}

export function shouldRevokeClientSession(access: { allowed: boolean; status: string }): boolean {
  return !access.allowed && isBlockedStatus(access.status);
}
