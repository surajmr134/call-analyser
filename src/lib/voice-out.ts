/** The prospect's voice. Browsers differ a lot here, so every step has a way out. */

const FEMALE = /neerja|heera|veena|kalpana|swara|isha|sangeeta|aditi|raveena|female|samantha|zira|susan|hazel|sonia|libby|karen|moira|tessa/i;
const MALE = /prabhat|ravi|rishi|hemant|madhur|aman|\bmale\b|daniel|george|ryan|david|mark|alex|fred|thomas/i;

function chooseVoice(gender: "female" | "male"): { voice: SpeechSynthesisVoice | null; matches: boolean } {
  const wanted = gender === "female" ? FEMALE : MALE;
  const other = gender === "female" ? MALE : FEMALE;
  const voices = window.speechSynthesis.getVoices();
  const lang = (voice: SpeechSynthesisVoice) => voice.lang.replace("_", "-").toLowerCase();
  const indian = voices.filter((voice) => lang(voice) === "en-in");
  const english = voices.filter((voice) => lang(voice).startsWith("en"));
  const match = indian.find((voice) => wanted.test(voice.name)) ?? english.find((voice) => lang(voice) === "en-gb" && wanted.test(voice.name));
  if (match) return { voice: match, matches: true };
  const voice = indian.find((item) => !other.test(item.name)) ?? english.find((item) => wanted.test(item.name)) ?? indian[0] ?? null;
  return { voice, matches: Boolean(voice && wanted.test(voice.name)) };
}

/** Chrome goes silent after about 15 seconds of one utterance, so long lines are spoken in parts of whole sentences. */
const MAX_PART = 150;

export function speechParts(text: string): string[] {
  const sentences = text.match(/[^.?!]+[.?!…]*\s*/g) ?? [text];
  const parts: string[] = [];
  for (const sentence of sentences) {
    const last = parts.length - 1;
    if (last >= 0 && parts[last].length + sentence.length <= MAX_PART) parts[last] += sentence;
    else parts.push(sentence);
  }
  return parts.map((part) => part.trim()).filter((part) => /[\p{L}\p{N}]/u.test(part));
}

export function speakLine(text: string, gender: "female" | "male", onDone: () => void): () => void {
  const synth = window.speechSynthesis;
  const parts = speechParts(text);
  let index = 0;
  let finished = false;
  let watchdog = 0;

  function finish(notify: boolean) {
    if (finished) return;
    finished = true;
    window.clearTimeout(watchdog);
    synth.cancel();
    if (notify) onDone();
  }

  function next() {
    if (finished) return;
    window.clearTimeout(watchdog);
    if (index >= parts.length) return finish(true);
    const part = parts[index];
    index += 1;
    const { voice, matches } = chooseVoice(gender);
    const utterance = new SpeechSynthesisUtterance(part);
    utterance.lang = voice?.lang ?? "en-IN";
    if (voice) utterance.voice = voice;
    utterance.rate = 1;
    utterance.pitch = matches ? 1 : gender === "female" ? 1.15 : 0.85;
    let moved = false;
    const advance = () => {
      if (moved) return;
      moved = true;
      next();
    };
    utterance.onend = advance;
    utterance.onerror = advance;
    // Some browsers never report the end of a line. Without this the call would freeze.
    watchdog = window.setTimeout(advance, 3500 + part.length * 110);
    synth.speak(utterance);
  }

  synth.cancel();
  next();
  return () => finish(false);
}
