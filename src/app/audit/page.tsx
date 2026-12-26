"use client";

import { useRef, useState } from "react";
import { CallReviewView } from "@/components/CallReviewView";
import { Segmented } from "@/components/Segmented";
import type { AuditResult, CallType } from "@/lib/engine/types";

const MIN_LENGTH = 40;

export default function ReviewPage() {
  const [callType, setCallType] = useState<CallType>("closing");
  const [transcript, setTranscript] = useState("");
  const [busy, setBusy] = useState<"" | "reading" | "reviewing">("");
  const [over, setOver] = useState(false);
  const [error, setError] = useState("");
  const [review, setReview] = useState<{ result: AuditResult; transcript: string } | null>(null);
  const file = useRef<HTMLInputElement>(null);

  async function run(body: Record<string, string>) {
    setBusy("reviewing");
    setError("");
    try {
      const response = await fetch("/api/analyze", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = (await response.json()) as { error?: string; result?: AuditResult; transcript?: string };
      if (!response.ok || !data.result) throw new Error(data.error || "The review didn't finish. Try again.");
      setReview({ result: data.result, transcript: data.transcript ?? transcript });
      window.scrollTo({ top: 0 });
    } catch (err) {
      setError(err instanceof Error ? err.message : "The review didn't finish. Try again.");
    } finally {
      setBusy("");
    }
  }

  async function read(item: File | undefined) {
    if (!item) return;
    setError("");
    if (/\.(txt|vtt|srt)$/i.test(item.name)) {
      setTranscript(await item.text());
      return;
    }
    if (!item.type.startsWith("audio/")) {
      setError("That file type isn't supported. Use a recording, or a .txt, .vtt or .srt transcript.");
      return;
    }
    setBusy("reading");
    try {
      const form = new FormData();
      form.set("audio", item);
      const response = await fetch("/api/transcribe", { method: "POST", body: form });
      const data = (await response.json()) as { error?: string; transcript?: string };
      if (!response.ok) throw new Error(data.error || "The recording couldn't be read. Paste the transcript instead.");
      setTranscript(data.transcript ?? "");
    } catch (err) {
      setError(err instanceof Error ? err.message : "The recording couldn't be read. Paste the transcript instead.");
    } finally {
      setBusy("");
    }
  }

  if (review) {
    return (
      <main className="wrap page narrow stack-lg">
        <CallReviewView result={review.result} transcript={review.transcript} />
        <div>
          <button className="btn primary" type="button" onClick={() => { setReview(null); setTranscript(""); }}>
            Review another call
          </button>
        </div>
      </main>
    );
  }

  return (
    <main className="wrap page narrow stack-lg">
      <div className="stack">
        <h1>Review a real call</h1>
        <p className="soft">Add a call you took. You&apos;ll see what cost you the sale and the exact line to use instead.</p>
      </div>
      <div className="stack">
        <Segmented
          label="Call"
          value={callType}
          onChange={setCallType}
          options={[{ value: "closing", label: "Closing call" }, { value: "setting", label: "Setting call" }]}
        />
        <div
          className="drop"
          data-over={over}
          onDragOver={(event) => { event.preventDefault(); setOver(true); }}
          onDragLeave={() => setOver(false)}
          onDrop={(event) => { event.preventDefault(); setOver(false); void read(event.dataTransfer.files[0]); }}
        >
          <h3>{busy === "reading" ? "Turning your recording into text…" : "Drop the recording or transcript here"}</h3>
          <button className="btn" type="button" disabled={Boolean(busy)} onClick={() => file.current?.click()}>Choose a file</button>
          <input ref={file} type="file" accept=".txt,.vtt,.srt,audio/*" hidden onChange={(event) => { void read(event.target.files?.[0]); event.target.value = ""; }} />
        </div>
        <textarea
          className="textarea"
          aria-label="Transcript"
          value={transcript}
          onChange={(event) => setTranscript(event.target.value)}
          placeholder={"Or paste the transcript here\n\nRep: …\nProspect: …"}
        />
        {error ? <p className="error" role="alert">{error}</p> : null}
        <div className="between">
          <button
            className="btn primary big"
            type="button"
            disabled={Boolean(busy) || transcript.trim().length < MIN_LENGTH}
            onClick={() => void run({ transcript, callType })}
          >
            {busy === "reviewing" ? "Reviewing your call…" : "Review this call"}
          </button>
          <button className="link" type="button" disabled={Boolean(busy)} onClick={() => void run({ sample: callType })}>
            See an example review
          </button>
        </div>
      </div>
    </main>
  );
}
