"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { AuditView } from "@/components/AuditView";
import type { AuditResult, CallType, Difficulty, PersonaPublic } from "@/lib/engine/types";
import {
  createTurnLock,
  mergeSpeechResults,
  shouldSendAfterSilence,
  SILENCE_SEND_MS,
  type SpeechResultLike,
} from "@/lib/speech-turn";

type SpeechRec = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: { resultIndex: number; results: ArrayLike<SpeechResultLike> }) => void) | null;
  onerror: ((event?: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort?: () => void;
};

type ChatLine = { role: "rep" | "prospect"; text: string };

export default function SparPage() {
  const [personas, setPersonas] = useState<PersonaPublic[]>([]);
  const [callType, setCallType] = useState<CallType>("closing");
  const [personaId, setPersonaId] = useState("priya");
  const [difficulty, setDifficulty] = useState<Difficulty>("real");
  const [niche, setNiche] = useState("");
  const [sessionId, setSessionId] = useState("");
  const [phase, setPhase] = useState("setup");
  const [lines, setLines] = useState<ChatLine[]>([]);
  const [draft, setDraft] = useState("");
  const [whisperOn, setWhisperOn] = useState(true);
  const [whisper, setWhisper] = useState("");
  const [autoSpeak, setAutoSpeak] = useState(true);
  const [muted, setMuted] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<AuditResult | null>(null);
  const [listening, setListening] = useState(false);
  const timerRef = useRef<number | null>(null);
  const recognitionRef = useRef<SpeechRec | null>(null);
  const listeningRef = useRef(false);
  const speakingRef = useRef(false);
  const draftRef = useRef("");
  const sawFinalRef = useRef(false);
  const lastSpeechAtRef = useRef(0);
  const silenceTimerRef = useRef<number | null>(null);
  const autoSpeakRef = useRef(true);
  const mutedRef = useRef(false);
  const sessionIdRef = useRef("");
  const phaseRef = useRef("setup");
  const turnLockRef = useRef(createTurnLock());
  const abortRef = useRef<AbortController | null>(null);

  const persona = useMemo(() => personas.find((item) => item.id === personaId), [personas, personaId]);

  useEffect(() => {
    autoSpeakRef.current = autoSpeak;
  }, [autoSpeak]);

  useEffect(() => {
    mutedRef.current = muted;
    if (muted) window.speechSynthesis?.cancel();
  }, [muted]);

  useEffect(() => {
    sessionIdRef.current = sessionId;
  }, [sessionId]);

  useEffect(() => {
    phaseRef.current = phase;
  }, [phase]);

  useEffect(() => {
    draftRef.current = draft;
  }, [draft]);

  useEffect(() => {
    fetch("/api/mock/turn")
      .then(async (response) => {
        const data = (await response.json()) as { personas?: PersonaPublic[]; error?: string };
        if (!response.ok) throw new Error(data.error || "Prospects unavailable.");
        setPersonas(data.personas ?? []);
      })
      .catch((err: Error) => setError(err.message));
  }, []);

  useEffect(() => {
    if (!sessionId || result) return;
    timerRef.current = window.setInterval(() => setSeconds((value) => value + 1), 1000);
    return () => {
      if (timerRef.current) window.clearInterval(timerRef.current);
    };
  }, [sessionId, result]);

  useEffect(() => {
    return () => {
      stopListening(false);
      window.speechSynthesis?.cancel();
      abortRef.current?.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function clearSilenceTimer() {
    if (silenceTimerRef.current) {
      window.clearTimeout(silenceTimerRef.current);
      silenceTimerRef.current = null;
    }
  }

  function stopListening(updateState = true) {
    listeningRef.current = false;
    clearSilenceTimer();
    const recognition = recognitionRef.current;
    recognitionRef.current = null;
    if (recognition) {
      recognition.onresult = null;
      recognition.onerror = null;
      recognition.onend = null;
      try {
        recognition.stop();
      } catch {
        try {
          recognition.abort?.();
        } catch {
          /* already stopped */
        }
      }
    }
    if (updateState) setListening(false);
  }

  function cancelSpeech() {
    speakingRef.current = false;
    window.speechSynthesis?.cancel();
  }

  function speak(text: string) {
    if (!autoSpeakRef.current || mutedRef.current || typeof window === "undefined" || !window.speechSynthesis) return;
    stopListening();
    cancelSpeech();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = "en-IN";
    utterance.rate = 0.96;
    utterance.onstart = () => {
      speakingRef.current = true;
      stopListening();
    };
    utterance.onend = () => {
      speakingRef.current = false;
    };
    utterance.onerror = () => {
      speakingRef.current = false;
    };
    window.speechSynthesis.speak(utterance);
  }

  function armSilenceSend() {
    clearSilenceTimer();
    lastSpeechAtRef.current = Date.now();
    silenceTimerRef.current = window.setTimeout(() => {
      const silentMs = Date.now() - lastSpeechAtRef.current;
      if (
        !shouldSendAfterSilence({
          listening: listeningRef.current,
          sending: turnLockRef.current.busy,
          sawFinal: sawFinalRef.current,
          text: draftRef.current,
          silentMs,
          thresholdMs: SILENCE_SEND_MS,
        })
      ) {
        return;
      }
      const said = draftRef.current;
      stopListening();
      void sendLine(said);
    }, SILENCE_SEND_MS);
  }

  async function startCall() {
    setBusy(true);
    setError("");
    setResult(null);
    stopListening();
    cancelSpeech();
    try {
      const response = await fetch("/api/mock/turn", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "start", callType, personaId, difficulty, niche }),
      });
      const data = (await response.json()) as {
        error?: string;
        sessionId?: string;
        opening?: string;
        phase?: string;
        whisper?: string;
      };
      if (!response.ok || !data.sessionId || !data.opening) throw new Error(data.error || "The call could not start.");
      setSessionId(data.sessionId);
      setPhase(data.phase ?? "frame");
      setWhisper(data.whisper ?? "");
      setLines([{ role: "prospect", text: data.opening }]);
      setSeconds(0);
      speak(data.opening);
    } catch (err) {
      setError(err instanceof Error ? err.message : "The call could not start.");
    } finally {
      setBusy(false);
    }
  }

  async function sendLine(text: string) {
    const clean = text.trim();
    const liveSession = sessionIdRef.current;
    if (!clean || !liveSession) return;
    const token = turnLockRef.current.begin();
    if (token == null) return;
    stopListening();
    cancelSpeech();
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setBusy(true);
    setError("");
    setDraft("");
    draftRef.current = "";
    sawFinalRef.current = false;
    setLines((current) => [...current, { role: "rep", text: clean }]);
    try {
      const response = await fetch("/api/mock/turn", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "reply", sessionId: liveSession, text: clean }),
        signal: controller.signal,
      });
      const data = (await response.json()) as {
        error?: string;
        reply?: string;
        phase?: string;
        whisper?: string;
      };
      if (!turnLockRef.current.isCurrent(token)) return;
      if (!response.ok || !data.reply) throw new Error(data.error || "The prospect did not answer.");
      setLines((current) => [...current, { role: "prospect", text: data.reply! }]);
      setPhase(data.phase ?? phaseRef.current);
      setWhisper(data.whisper ?? "");
      speak(data.reply);
    } catch (err) {
      if (controller.signal.aborted) return;
      setDraft(clean);
      draftRef.current = clean;
      setError(err instanceof Error ? err.message : "The prospect did not answer.");
    } finally {
      turnLockRef.current.end(token);
      if (turnLockRef.current.isCurrent(token) || !turnLockRef.current.busy) setBusy(false);
    }
  }

  async function endCall() {
    if (!sessionId) return;
    stopListening();
    cancelSpeech();
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/mock/debrief", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ sessionId }),
      });
      const data = (await response.json()) as { error?: string; result?: AuditResult };
      if (!response.ok || !data.result) throw new Error(data.error || "The debrief could not be prepared.");
      setResult(data.result);
    } catch (err) {
      setError(err instanceof Error ? err.message : "The debrief could not be prepared.");
    } finally {
      setBusy(false);
    }
  }

  function startMic() {
    const Speech = (window as unknown as { SpeechRecognition?: new () => SpeechRec; webkitSpeechRecognition?: new () => SpeechRec })
      .SpeechRecognition || (window as unknown as { webkitSpeechRecognition?: new () => SpeechRec }).webkitSpeechRecognition;
    if (!Speech) {
      setError("This browser has no speech recognition. Use text chat.");
      return;
    }
    if (speakingRef.current || window.speechSynthesis?.speaking) {
      cancelSpeech();
    } else {
      cancelSpeech();
    }
    stopListening(false);
    const recognition = new Speech();
    recognition.lang = "en-IN";
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.onresult = (event) => {
      const snapshot = mergeSpeechResults(event.results);
      if (snapshot.display) {
        setDraft(snapshot.display);
        draftRef.current = snapshot.display;
      }
      if (snapshot.sawFinal) sawFinalRef.current = true;
      lastSpeechAtRef.current = Date.now();
      if (snapshot.sawFinal) armSilenceSend();
      else clearSilenceTimer();
    };
    recognition.onerror = (event) => {
      if (event?.error === "no-speech" || event?.error === "aborted") return;
      stopListening();
      setError("The mic could not start. Use text chat, or allow microphone access and try again.");
    };
    recognition.onend = () => {
      if (!listeningRef.current || speakingRef.current || turnLockRef.current.busy) {
        setListening(false);
        return;
      }
      try {
        recognition.start();
      } catch {
        setListening(false);
        listeningRef.current = false;
      }
    };
    recognitionRef.current = recognition;
    try {
      recognition.start();
    } catch {
      stopListening();
      setError("The mic could not start. Use text chat instead.");
      return;
    }
    listeningRef.current = true;
    sawFinalRef.current = false;
    setListening(true);
    setError("");
  }

  function toggleMic() {
    if (listeningRef.current) {
      const said = draftRef.current;
      stopListening();
      if (said.trim()) void sendLine(said);
      return;
    }
    startMic();
  }

  const clock = `${String(Math.floor(seconds / 60)).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;

  return (
    <main className="shell page stack">
      <div>
        <p className="kicker">Module 02 · Live Mock Call Simulator</p>
        <h1>Sparring Room</h1>
        <p className="lede">Face a prospect who stays in character. End the call and Suraj debriefs the weakest moment.</p>
      </div>

      {!sessionId ? (
        <section className="card stack">
          <div className="grid-2">
            <label>
              Call type
              <select value={callType} onChange={(event) => setCallType(event.target.value as CallType)}>
                <option value="setting">Setting / Triage Call</option>
                <option value="closing">Closing Call</option>
              </select>
            </label>
            <label>
              Difficulty
              <select value={difficulty} onChange={(event) => setDifficulty(event.target.value as Difficulty)}>
                <option value="warmup">Warm-Up</option>
                <option value="real">Real World</option>
                <option value="boss">Boss Mode</option>
              </select>
            </label>
          </div>
          <label>
            Niche
            <input value={niche} onChange={(event) => setNiche(event.target.value)} placeholder="Optional" />
          </label>
          <div className="grid-2">
            {personas.map((item) => (
              <button
                key={item.id}
                type="button"
                className={`persona ${personaId === item.id ? "selected" : ""}`}
                onClick={() => setPersonaId(item.id)}
              >
                <p className="kicker">{item.typeLabel}</p>
                <h3>
                  {item.name}, {item.age}
                </h3>
                <p className="muted">
                  {item.role} · {item.city}
                </p>
                <p>{item.summary}</p>
              </button>
            ))}
          </div>
          <button className="gold" type="button" disabled={busy || !persona} onClick={() => void startCall()}>
            Enter Sparring Room
          </button>
          {error ? <p className="error">{error}</p> : null}
        </section>
      ) : null}

      {sessionId && !result ? (
        <section className="stack">
          <div className="hud">
            <div>
              <p className="kicker">Live call</p>
              <strong>
                {persona?.name} · {persona?.typeLabel}
              </strong>
            </div>
            <div>
              <p className="kicker">Timer</p>
              <strong>{clock}</strong>
            </div>
            <div>
              <p className="kicker">Phase</p>
              <strong>{phase}</strong>
            </div>
            <div>
              <p className="kicker">Difficulty</p>
              <strong>{difficulty}</strong>
            </div>
          </div>
          <div className="card stack">
            <div className="row">
              <button className="ghost" type="button" onClick={() => setWhisperOn((value) => !value)}>
                {whisperOn ? "Whisper on" : "Whisper off"}
              </button>
              <button className="ghost" type="button" onClick={() => setAutoSpeak((value) => !value)}>
                {autoSpeak ? "Auto-speak on" : "Auto-speak off"}
              </button>
              <button className="ghost" type="button" onClick={() => setMuted((value) => !value)}>
                {muted ? "Unmute" : "Mute"}
              </button>
              <button className={listening ? "gold" : "ghost"} type="button" disabled={busy} onClick={toggleMic}>
                {listening ? "Stop & Send" : "Mic"}
              </button>
              <button className="danger" type="button" disabled={busy} onClick={() => void endCall()}>
                End Call & Get God of Sales Debrief
              </button>
            </div>
            {listening ? <p className="listening-hint">Listening… tap Stop when done</p> : null}
            {whisperOn && whisper ? <div className="whisper">God of Sales Whisper: {whisper}</div> : null}
            <div className="chat">
              {lines.map((line, index) => (
                <div key={`${line.role}-${index}`} className={`bubble ${line.role}`}>
                  {line.text}
                </div>
              ))}
            </div>
            <div className="row">
              <input
                value={draft}
                onChange={(event) => {
                  setDraft(event.target.value);
                  draftRef.current = event.target.value;
                }}
                onKeyDown={(event) => {
                  if (event.key === "Enter") void sendLine(draft);
                }}
                placeholder={listening ? "Listening… your words stay here until you finish." : "Your line. Ask, then stop talking."}
              />
              <button className="gold" type="button" disabled={busy} onClick={() => void sendLine(draft)}>
                Speak
              </button>
            </div>
            {error ? <p className="error">{error}</p> : null}
          </div>
        </section>
      ) : null}

      {result ? (
        <section className="stack">
          <div className="row">
            <button
              className="gold"
              type="button"
              onClick={() => {
                stopListening();
                cancelSpeech();
                setSessionId("");
                setResult(null);
                setLines([]);
              }}
            >
              New sparring round
            </button>
          </div>
          <AuditView result={result} />
        </section>
      ) : null}
    </main>
  );
}
