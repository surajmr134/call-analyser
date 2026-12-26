"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { AuditResult, CallType, Difficulty, PersonaPublic } from "@/lib/engine/types";
import {
  createTurnLock,
  mergeSpeechResults,
  shouldSendAfterSilence,
  SILENCE_SEND_MS,
  type SpeechResultLike,
} from "@/lib/speech-turn";
import { speakLine } from "@/lib/voice-out";

type SpeechRec = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: { results: ArrayLike<SpeechResultLike> }) => void) | null;
  onerror: ((event?: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort?: () => void;
};

export type CallLine = { role: "rep" | "prospect"; text: string };
export type CallStatus = "speaking" | "listening" | "paused" | "thinking";
export type CallOutcome = "open" | "yes" | "no" | "think";
export type CallReview = { result: AuditResult; transcript: string };

/** Gap between the prospect's last word and the mic opening, so the mic never hears their voice. */
const MIC_DELAY_MS = 350;

function speechRecognition(): (new () => SpeechRec) | undefined {
  const scope = window as unknown as Record<string, (new () => SpeechRec) | undefined>;
  return scope.SpeechRecognition ?? scope.webkitSpeechRecognition;
}

async function post<T>(url: string, body: unknown, signal?: AbortSignal): Promise<T> {
  const response = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
    signal,
  });
  const data = (await response.json().catch(() => ({}))) as T & { error?: string };
  if (!response.ok) throw new Error(data.error || "The line dropped for a second. Try again.");
  return data;
}

/**
 * One practice call. The rule that keeps it free of echo: the mic and the prospect's voice are never on together.
 */
export function useCall(persona: PersonaPublic, callType: CallType, difficulty: Difficulty) {
  const [status, setStatus] = useState<CallStatus>("thinking");
  const [lines, setLines] = useState<CallLine[]>([]);
  const [draft, setDraftState] = useState("");
  const [hint, setHint] = useState("");
  const [outcome, setOutcome] = useState<CallOutcome>("open");
  const [seconds, setSeconds] = useState(0);
  const [typing, setTypingState] = useState(false);
  const [sound, setSoundState] = useState(true);
  const [error, setError] = useState("");
  const [builtIn, setBuiltIn] = useState(false);

  const sessionId = useRef("");
  const recognition = useRef<SpeechRec | null>(null);
  const wantsMic = useRef(false);
  const committed = useRef("");
  const draftRef = useRef("");
  const sawFinal = useRef(false);
  const lastHeard = useRef(0);
  const silence = useRef(0);
  const micDelay = useRef(0);
  const stopVoice = useRef<(() => void) | null>(null);
  const typingRef = useRef(false);
  const soundRef = useRef(true);
  const lock = useRef(createTurnLock());
  const request = useRef<AbortController | null>(null);
  const over = useRef(false);

  const setDraft = useCallback((text: string) => {
    draftRef.current = text;
    setDraftState(text);
  }, []);

  const closeMic = useCallback(() => {
    wantsMic.current = false;
    window.clearTimeout(silence.current);
    window.clearTimeout(micDelay.current);
    const active = recognition.current;
    recognition.current = null;
    if (!active) return;
    active.onresult = null;
    active.onerror = null;
    active.onend = null;
    try {
      if (active.abort) active.abort();
      else active.stop();
    } catch {
      /* already stopped */
    }
  }, []);

  const hush = useCallback(() => {
    stopVoice.current?.();
    stopVoice.current = null;
  }, []);

  // These three call each other, so they live behind one ref.
  const actions = useRef<{ openMic: () => void; say: (text: string) => void; send: (text: string) => Promise<void> }>({
    openMic: () => {},
    say: () => {},
    send: async () => {},
  });

  actions.current.openMic = () => {
    if (over.current || lock.current.busy) return;
    const Speech = speechRecognition();
    if (!Speech) {
      typingRef.current = true;
      setTypingState(true);
      setStatus("paused");
      setError("This browser can't hear you. Type instead, or open this page in Chrome.");
      return;
    }
    closeMic();
    hush();
    setError("");
    committed.current = draftRef.current;
    sawFinal.current = Boolean(draftRef.current);
    wantsMic.current = true;

    const waitForSilence = () => {
      window.clearTimeout(silence.current);
      lastHeard.current = Date.now();
      silence.current = window.setTimeout(() => {
        const ready = shouldSendAfterSilence({
          listening: wantsMic.current,
          sending: lock.current.busy,
          sawFinal: sawFinal.current,
          text: draftRef.current,
          silentMs: Date.now() - lastHeard.current + 20,
          thresholdMs: SILENCE_SEND_MS,
        });
        if (ready) void actions.current.send(draftRef.current);
      }, SILENCE_SEND_MS);
    };

    const listen = () => {
      const active = new Speech();
      active.lang = "en-IN";
      active.continuous = true;
      active.interimResults = true;
      active.onresult = (event) => {
        const heard = mergeSpeechResults(event.results);
        if (heard.display) setDraft(`${committed.current} ${heard.display}`.trim());
        if (heard.sawFinal) sawFinal.current = true;
        if (heard.sawFinal && !heard.interimText) waitForSilence();
        else window.clearTimeout(silence.current);
      };
      active.onerror = (event) => {
        if (event?.error === "no-speech" || event?.error === "aborted") return;
        closeMic();
        setStatus("paused");
        setError(
          event?.error === "network"
            ? "Speech recognition lost its connection. Tap Mic to try again, or type."
            : "The mic is blocked. Allow it in your browser, then tap Mic. You can also type.",
        );
      };
      active.onend = () => {
        // Browsers stop listening on their own after a pause. Keep what was said and carry on.
        if (!wantsMic.current || recognition.current !== active) return;
        committed.current = draftRef.current;
        if (draftRef.current) {
          sawFinal.current = true;
          waitForSilence();
        }
        micDelay.current = window.setTimeout(() => {
          if (wantsMic.current) listen();
        }, 200);
      };
      recognition.current = active;
      try {
        active.start();
        setStatus("listening");
      } catch {
        closeMic();
        setStatus("paused");
        setError("The mic didn't start. Tap Mic to try again, or type.");
      }
    };
    listen();
  };

  actions.current.say = (text) => {
    closeMic();
    hush();
    const yourTurn = () => {
      stopVoice.current = null;
      if (over.current) return;
      if (typingRef.current) setStatus("paused");
      else micDelay.current = window.setTimeout(() => actions.current.openMic(), MIC_DELAY_MS);
    };
    if (!soundRef.current || !window.speechSynthesis) {
      yourTurn();
      return;
    }
    setStatus("speaking");
    stopVoice.current = speakLine(text, persona.gender, yourTurn);
  };

  actions.current.send = async (text) => {
    const clean = text.trim();
    if (!clean || !sessionId.current || over.current) return;
    const token = lock.current.begin();
    if (token == null) return;
    closeMic();
    hush();
    setError("");
    setDraft("");
    setStatus("thinking");
    setLines((current) => [...current, { role: "rep", text: clean }]);
    const controller = new AbortController();
    request.current = controller;
    try {
      const data = await post<{ reply: string; whisper?: string; outcome?: CallOutcome; live?: boolean }>(
        "/api/mock/turn",
        { action: "reply", sessionId: sessionId.current, text: clean },
        controller.signal,
      );
      lock.current.end(token);
      if (over.current) return;
      setLines((current) => [...current, { role: "prospect", text: data.reply }]);
      setHint(data.whisper ?? "");
      setOutcome(data.outcome ?? "open");
      setBuiltIn(data.live === false);
      actions.current.say(data.reply);
    } catch (err) {
      lock.current.end(token);
      if (controller.signal.aborted || over.current) return;
      setLines((current) => current.slice(0, -1));
      setDraft(clean);
      setStatus("paused");
      setError(err instanceof Error ? err.message : "The line dropped for a second. Try again.");
    }
  };

  useEffect(() => {
    let cancelled = false;
    over.current = false;
    // Loading voices early means the first line is already in the right voice.
    window.speechSynthesis?.getVoices();
    post<{ sessionId: string; opening: string; whisper?: string; live?: boolean }>("/api/mock/turn", {
      action: "start",
      callType,
      personaId: persona.id,
      difficulty,
    })
      .then((data) => {
        if (cancelled) return;
        sessionId.current = data.sessionId;
        setLines([{ role: "prospect", text: data.opening }]);
        setHint(data.whisper ?? "");
        setBuiltIn(data.live === false);
        actions.current.say(data.opening);
      })
      .catch((err: Error) => {
        if (cancelled) return;
        setStatus("paused");
        setError(err.message);
      });
    const clock = window.setInterval(() => setSeconds((value) => value + 1), 1000);
    const pending = request;
    return () => {
      cancelled = true;
      over.current = true;
      window.clearInterval(clock);
      pending.current?.abort();
      closeMic();
      hush();
    };
  }, [persona.id, callType, difficulty, closeMic, hush]);

  const mic = useCallback(() => {
    if (wantsMic.current) {
      const said = draftRef.current;
      closeMic();
      setStatus("paused");
      if (said.trim()) void actions.current.send(said);
      return;
    }
    typingRef.current = false;
    setTypingState(false);
    actions.current.openMic();
  }, [closeMic]);

  const toggleTyping = useCallback(() => {
    const next = !typingRef.current;
    typingRef.current = next;
    setTypingState(next);
    if (next) {
      const wasListening = wantsMic.current;
      closeMic();
      if (wasListening) setStatus("paused");
    } else if (!stopVoice.current) {
      actions.current.openMic();
    }
  }, [closeMic]);

  const toggleSound = useCallback(() => {
    const next = !soundRef.current;
    soundRef.current = next;
    setSoundState(next);
    if (!next && stopVoice.current) {
      hush();
      setStatus("paused");
      if (!typingRef.current) actions.current.openMic();
    }
  }, [hush]);

  const hangUp = useCallback(() => {
    over.current = true;
    request.current?.abort();
    closeMic();
    hush();
  }, [closeMic, hush]);

  const review = useCallback(
    () => post<CallReview>("/api/mock/debrief", { sessionId: sessionId.current }),
    [],
  );

  return {
    status, lines, draft, setDraft, hint, outcome, seconds, typing, sound, error, builtIn,
    mic, toggleTyping, toggleSound, hangUp, review,
    send: (text: string) => void actions.current.send(text),
  };
}
