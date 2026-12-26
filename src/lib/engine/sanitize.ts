const DEVANAGARI = /[\u0900-\u097F]/g;
const RETIRED = /\b(M\.?A\.?G\.?I\.?C\.?|A\.?C\.?C\.?|CBTQ)\b/gi;

export function sanitizeCoachText(input: string): string {
  return input
    .replace(DEVANAGARI, "")
    .replace(RETIRED, "C3")
    .replace(/\s{2,}/g, " ")
    .trim();
}

/** Prospect lines are ordinary speech, so only the script rule applies to them. */
export function sanitizeProspectText(input: string): string {
  return input
    .replace(DEVANAGARI, "")
    .replace(/^\s*(prospect|[A-Z][a-z]+)\s*:\s*/, "")
    .replace(/\*[^*]*\*/g, "")
    .replace(/\s{2,}/g, " ")
    .trim();
}

export function sanitizeDeep<T>(value: T): T {
  if (typeof value === "string") return sanitizeCoachText(value) as T;
  if (Array.isArray(value)) return value.map((item) => sanitizeDeep(item)) as T;
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [key, item] of Object.entries(value)) out[key] = sanitizeDeep(item);
    return out as T;
  }
  return value;
}

export function containsDevanagari(input: string): boolean {
  return /[\u0900-\u097F]/.test(input);
}
