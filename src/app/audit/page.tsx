"use client";

import { useMemo, useState } from "react";
import { AuditView } from "@/components/AuditView";
import type { AuditResult, CallType, ProspectChoice } from "@/lib/engine/types";

type SpeechRec = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: (() => void) | null;
  start: () => void;
  stop: () => void;
};

export default function AuditPage() {
  const [callType, setCallType] = useState<CallType>("setting");
  const [niche, setNiche] = useState("");
  const [prospectType, setProspectType] = useState<ProspectChoice>("auto");
  const [transcript, setTranscript] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<AuditResult | null>(null);
  const [listening, setListening] = useState(false);

  const canAudit = useMemo(() => transcript.trim().length >= 40, [transcript]);

  async function runAudit(sample?: "setting" | "closing") {
    setBusy(true);
    setError("");
    setResult(null);
    try {
      const response = await fetch("/api/analyze", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(
          sample
            ? { sample }
            : { transcript, callType, niche, prospectType },
        ),
      });
      const data = (await response.json()) as { error?: string; result?: AuditResult; transcript?: string };
      if (!response.ok || !data.result) throw new Error(data.error || "The audit could not be completed.");
      setResult(data.result);
      if (sample) {
        setCallType(sample);
        if (data.transcript) setTranscript(data.transcript);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "The audit could not be completed.");
    } finally {
      setBusy(false);
    }
  }

  async function onFile(file: File) {
    setError("");
    const name = file.name.toLowerCase();
    if (name.endsWith(".txt") || name.endsWith(".vtt") || name.endsWith(".srt")) {
      setTranscript(await file.text());
      return;
    }
    if (file.type.startsWith("audio/")) {
      const form = new FormData();
      form.set("audio", file);
      const response = await fetch("/api/transcribe", { method: "POST", body: form });
      const data = (await response.json()) as { error?: string; transcript?: string };
      if (!response.ok) {
        setError(data.error || "Audio could not be transcribed.");
        return;
      }
      setTranscript(data.transcript ?? "");
      return;
    }
    setError("Upload a .txt, .vtt, or .srt transcript, or an audio file.");
  }

  function toggleMic() {
    const Speech = (window as unknown as { webkitSpeechRecognition?: new () => SpeechRec; SpeechRecognition?: new () => SpeechRec })
      .SpeechRecognition || (window as unknown as { webkitSpeechRecognition?: new () => SpeechRec }).webkitSpeechRecognition;
    if (!Speech) {
      setError("This browser has no speech recognition. Paste the transcript instead.");
      return;
    }
    if (listening) {
      setListening(false);
      return;
    }
    const recognition = new Speech();
    recognition.lang = "en-IN";
    recognition.continuous = true;
    recognition.interimResults = false;
    recognition.onresult = (event) => {
      const chunks: string[] = [];
      for (let i = 0; i < event.results.length; i += 1) {
        chunks.push(event.results[i][0].transcript);
      }
      setTranscript((current) => `${current}\n${chunks.join(" ")}`.trim());
    };
    recognition.onerror = () => {
      setListening(false);
      setError("The mic could not start. Paste the transcript, or allow microphone access and try again.");
    };
    try {
      recognition.start();
    } catch {
      setError("The mic could not start. Paste the transcript instead.");
      return;
    }
    setListening(true);
    window.setTimeout(() => {
      recognition.stop();
      setListening(false);
    }, 20000);
  }

  return (
    <main className="shell page stack">
      <div>
        <p className="kicker">Module 01 · God of Sales Call Audit</p>
        <h1>Audit Call</h1>
        <p className="lede">Paste the transcript, or load a sample. The review quotes the moment the frame broke and gives the line to use instead.</p>
      </div>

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
            Prospect type
            <select value={prospectType} onChange={(event) => setProspectType(event.target.value as ProspectChoice)}>
              <option value="auto">Auto-detect</option>
              <option value="A">Type A — Over-Excited</option>
              <option value="B">Type B — Needs Questions</option>
              <option value="C">Type C — Fearful / Skeptical</option>
              <option value="4">Type 4 — Direct / No-BS</option>
            </select>
          </label>
        </div>
        <label>
          Client niche / offer
          <input value={niche} onChange={(event) => setNiche(event.target.value)} placeholder="Business Coach, Fitness Coach, Agency Owner" />
        </label>
        <label>
          Transcript
          <textarea value={transcript} onChange={(event) => setTranscript(event.target.value)} placeholder="Rep: ...&#10;Prospect: ..." />
        </label>
        <div className="row">
          <button className="gold" type="button" disabled={busy || !canAudit} onClick={() => runAudit()}>
            {busy ? "Auditing…" : "Audit Call"}
          </button>
          <button className="ghost" type="button" disabled={busy} onClick={() => runAudit("setting")}>
            Try Sample Setting Call
          </button>
          <button className="ghost" type="button" disabled={busy} onClick={() => runAudit("closing")}>
            Try Sample Closing Call
          </button>
          <label className="ghost" style={{ textTransform: "none", letterSpacing: 0 }}>
            Upload transcript or audio
            <input
              type="file"
              accept=".txt,.vtt,.srt,audio/*"
              hidden
              onChange={(event) => {
                const file = event.target.files?.[0];
                if (file) void onFile(file);
              }}
            />
          </label>
          <button className="ghost" type="button" onClick={toggleMic}>
            {listening ? "Listening…" : "Mic fallback"}
          </button>
        </div>
        {error ? <p className="error">{error}</p> : null}
      </section>

      {result ? <AuditView result={result} /> : null}
    </main>
  );
}
