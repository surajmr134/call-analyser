export type SpeechResultLike = {
  isFinal?: boolean;
  0?: { transcript?: string };
  length?: number;
};

export type SpeechSnapshot = {
  finalText: string;
  interimText: string;
  display: string;
  sawFinal: boolean;
};

export const SILENCE_SEND_MS = 1900;

function clean(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

function absorb(existing: string, next: string): string {
  if (!existing) return next;
  if (!next || next === existing) return existing;
  if (next.startsWith(existing)) return next;
  if (existing.startsWith(next)) return existing;
  if (existing.endsWith(next)) return existing;
  return clean(`${existing} ${next}`);
}

export function mergeSpeechResults(results: ArrayLike<SpeechResultLike>): SpeechSnapshot {
  let finalText = "";
  let interimText = "";
  let sawFinal = false;
  for (let index = 0; index < results.length; index += 1) {
    const result = results[index];
    const piece = clean(result?.[0]?.transcript ?? "");
    if (!piece) continue;
    if (result?.isFinal) {
      finalText = absorb(finalText, piece);
      interimText = "";
      sawFinal = true;
    } else if (piece.startsWith(finalText) && finalText) {
      interimText = clean(piece.slice(finalText.length));
    } else {
      interimText = absorb(interimText, piece);
    }
  }
  return {
    finalText,
    interimText,
    display: clean(`${finalText} ${interimText}`),
    sawFinal,
  };
}

export function shouldSendAfterSilence(input: {
  listening: boolean;
  sending: boolean;
  sawFinal: boolean;
  text: string;
  silentMs: number;
  thresholdMs?: number;
}): boolean {
  if (!input.listening || input.sending || !input.sawFinal) return false;
  if (!clean(input.text)) return false;
  return input.silentMs >= (input.thresholdMs ?? SILENCE_SEND_MS);
}

export function createTurnLock() {
  let sending = false;
  let sequence = 0;
  return {
    begin(): number | null {
      if (sending) return null;
      sending = true;
      sequence += 1;
      return sequence;
    },
    isCurrent(token: number): boolean {
      return sending && token === sequence;
    },
    end(token: number): void {
      if (token === sequence) sending = false;
    },
    get busy(): boolean {
      return sending;
    },
  };
}
