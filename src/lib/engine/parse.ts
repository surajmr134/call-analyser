import type { Turn } from "./types.ts";

const REP_LABEL =
  /^(rep|setter|closer|coach|agent|sales|me|suraj|advisor|consultant)\b/i;
const PROSPECT_LABEL =
  /^(prospect|client|lead|customer|buyer|them|priya|madhurima|arjun|raghav|vikrant|kavita|dr\.?\s*kavita)\b/i;

export function stripCaptionMarkup(raw: string): string {
  return raw
    .replace(/^\uFEFF/, "")
    .replace(/\r/g, "")
    .split("\n")
    .filter((line) => {
      const trimmed = line.trim();
      if (!trimmed) return true;
      if (/^WEBVTT/i.test(trimmed)) return false;
      if (/^\d+$/.test(trimmed)) return false;
      if (/^\d{2}:\d{2}:\d{2}[.,]\d{3}\s+-->/.test(trimmed)) return false;
      if (/^\d{2}:\d{2}[.,]\d{3}\s+-->/.test(trimmed)) return false;
      if (/^NOTE\b/.test(trimmed)) return false;
      return true;
    })
    .join("\n")
    .replace(/<[^>]+>/g, "")
    .trim();
}

export function parseTranscript(raw: string): Turn[] {
  const text = stripCaptionMarkup(raw);
  const lines = text.split("\n").map((line) => line.trim()).filter(Boolean);
  const turns: Turn[] = [];

  for (const line of lines) {
    const labeled = line.match(/^([A-Za-z][A-Za-z .'-]{0,40})\s*[:\-–]\s*(.+)$/);
    if (labeled) {
      const label = labeled[1].trim();
      const body = labeled[2].trim();
      let speaker: Turn["speaker"] = "unknown";
      if (REP_LABEL.test(label)) speaker = "rep";
      else if (PROSPECT_LABEL.test(label)) speaker = "prospect";
      else if (/^(speaker\s*1|s1)$/i.test(label)) speaker = "rep";
      else if (/^(speaker\s*2|s2)$/i.test(label)) speaker = "prospect";
      turns.push({ speaker, text: body, raw: line });
      continue;
    }
    turns.push({ speaker: "unknown", text: line, raw: line });
  }

  if (turns.every((turn) => turn.speaker === "unknown") && turns.length > 1) {
    return turns.map((turn, index) => ({
      ...turn,
      speaker: index % 2 === 0 ? "rep" : "prospect",
    }));
  }

  return turns;
}

export function joinSpeaker(turns: Turn[], speaker: Turn["speaker"]): string {
  return turns
    .filter((turn) => turn.speaker === speaker || turn.speaker === "unknown")
    .map((turn) => turn.text)
    .join(" ");
}

export function talkRatio(turns: Turn[]): { rep: number; prospect: number } {
  const words = (speaker: Turn["speaker"]) =>
    turns
      .filter((turn) => turn.speaker === speaker)
      .reduce((sum, turn) => sum + turn.text.split(/\s+/).filter(Boolean).length, 0);
  const rep = words("rep");
  const prospect = words("prospect");
  const total = rep + prospect;
  if (total === 0) return { rep: 50, prospect: 50 };
  return {
    rep: Math.round((rep / total) * 100),
    prospect: Math.round((prospect / total) * 100),
  };
}

export function firstRepTurns(turns: Turn[], count = 4): string {
  return turns
    .filter((turn) => turn.speaker === "rep" || turn.speaker === "unknown")
    .slice(0, count)
    .map((turn) => turn.text)
    .join(" ");
}

export function clipQuote(text: string, max = 220): string {
  const clean = text.replace(/\s+/g, " ").trim();
  if (clean.length <= max) return clean;
  return `${clean.slice(0, max - 1).trim()}…`;
}
