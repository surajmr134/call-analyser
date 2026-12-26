"use client";

import { useEffect, useRef, useState } from "react";
import type { CallType, Difficulty, PersonaPublic } from "@/lib/engine/types";
import { useCall, type CallReview } from "@/lib/use-call";
import { CallReviewView } from "./CallReviewView";
import { Icon } from "./Icon";
import { Orb, orbColours } from "./Orb";
import { isInternal, useUser } from "./user";

export function LiveCall({
  persona,
  callType,
  difficulty,
  onAgain,
  onLeave,
}: {
  persona: PersonaPublic;
  callType: CallType;
  difficulty: Difficulty;
  onAgain: () => void;
  onLeave: () => void;
}) {
  const call = useCall(persona, callType, difficulty);
  const internal = isInternal(useUser());
  const [stage, setStage] = useState<"live" | "reviewing" | "done">("live");
  const [review, setReview] = useState<CallReview | null>(null);
  const [reviewError, setReviewError] = useState("");
  const [showHint, setShowHint] = useState(false);
  const [showNotes, setShowNotes] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  const first = persona.name.replace(/^(Dr\. )?(\S+).*/, "$1$2");
  const spoke = call.lines.some((line) => line.role === "rep");
  const lastProspect = call.lines.findLast((line) => line.role === "prospect")?.text ?? "";
  const lastRep = call.lines.at(-1)?.role === "rep" ? call.lines.at(-1)!.text : "";
  const clock = `${Math.floor(call.seconds / 60)}:${String(call.seconds % 60).padStart(2, "0")}`;

  useEffect(() => {
    if (call.typing && call.status === "paused") input.current?.focus();
  }, [call.typing, call.status]);

  useEffect(() => {
    if (stage !== "live") return;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = overflow;
    };
  }, [stage]);

  async function getReview() {
    setStage("reviewing");
    setReviewError("");
    try {
      setReview(await call.review());
      setStage("done");
    } catch (err) {
      setReviewError(err instanceof Error ? err.message : "The review didn't load.");
    }
  }

  function end() {
    call.hangUp();
    if (!spoke) onLeave();
    else void getReview();
  }

  if (stage === "done" && review) {
    return (
      <main className="wrap page narrow stack-lg">
        <CallReviewView result={review.result} transcript={review.transcript} prospect={first} outcome={call.outcome} />
        <div className="row">
          <button className="btn primary" type="button" onClick={onAgain}>Call {first} again</button>
          <button className="btn" type="button" onClick={onLeave}>Choose someone else</button>
        </div>
      </main>
    );
  }

  if (stage === "reviewing") {
    return (
      <main className="wrap waiting">
        <Orb id={persona.id} name={persona.name} state={reviewError ? undefined : "thinking"} />
        {reviewError ? (
          <>
            <p className="error">{reviewError}</p>
            <div className="row">
              <button className="btn primary" type="button" onClick={() => void getReview()}>Try again</button>
              <button className="btn" type="button" onClick={onLeave}>Leave without a review</button>
            </div>
          </>
        ) : (
          <div>
            <h2>Reviewing your call</h2>
            <p className="soft">Reading every line you said. This can take up to a minute.</p>
          </div>
        )}
      </main>
    );
  }

  const decided = call.outcome !== "open";
  const stateText = {
    speaking: `${first} is speaking`,
    listening: call.draft ? "Listening. Pause when you're done" : "Your turn. Just speak",
    thinking: call.lines.length ? `${first} is thinking` : `Calling ${first}`,
    paused: call.typing ? "Your turn. Type your line" : "Mic is off",
  }[call.status];

  return (
    <main className="call" style={orbColours(persona.id)}>
      <div className="call-top">
        <button className="btn small" type="button" aria-expanded={showNotes} onClick={() => setShowNotes((value) => !value)}>
          {callType === "closing" ? "Setter's notes" : "About them"}
        </button>
        <div className="row">
          <span className="num soft">{clock}</span>
          <button className="btn small" type="button" aria-label={call.sound ? "Turn their voice off" : "Turn their voice on"} onClick={call.toggleSound}>
            <Icon name={call.sound ? "sound" : "muted"} size={18} />
          </button>
        </div>
      </div>

      {showNotes ? (
        <aside className="sheet stack">
          <h3>{persona.name}</h3>
          <p className="faint">{persona.role}, {persona.city}</p>
          {callType === "closing" ? (
            <ul className="notes">{persona.settingCall.learned.map((item) => <li key={item}>{item}</li>)}</ul>
          ) : (
            <p className="soft">{persona.summary}</p>
          )}
        </aside>
      ) : null}

      <div className="call-main">
        <Orb id={persona.id} name={persona.name} state={call.status} />
        <p className="call-state" data-live={call.status === "listening"} role="status"><i />{stateText}</p>
        <p className="caption" aria-live="polite">{lastProspect}</p>
        {call.typing && !lastRep ? null : <p className="mine">{lastRep || call.draft}</p>}
      </div>

      <div className="call-bottom">
        {showHint && call.hint ? <p className="hint">{call.hint}</p> : null}
        {call.error ? <p className="error" role="alert">{call.error}</p> : null}
        {internal && call.builtIn ? <p className="faint">Built-in prospect. Live AI is off or not answering.</p> : null}
        {call.typing || (call.error && call.draft) ? (
          <form
            className="type-row"
            onSubmit={(event) => {
              event.preventDefault();
              call.send(call.draft);
            }}
          >
            <input
              ref={input}
              value={call.draft}
              onChange={(event) => call.setDraft(event.target.value)}
              placeholder={`Say something to ${first}`}
              aria-label={`Say something to ${first}`}
            />
            <button className="btn primary" type="submit" disabled={call.status === "thinking" || !call.draft.trim()}>Send</button>
          </form>
        ) : null}
        {decided ? (
          <button className="btn primary big" type="button" onClick={end}>
            {call.outcome === "yes"
              ? callType === "closing" ? `${first} said yes. See your review` : `${first} is booked. See your review`
              : call.outcome === "no" ? `${first} said no. See your review` : "See your review"}
          </button>
        ) : null}
        <div className="controls">
          <button className="control" type="button" aria-pressed={call.status === "listening"} disabled={call.status === "thinking"} onClick={call.mic}>
            <span><Icon name="mic" /></span>
            {call.status === "listening" ? (call.draft ? "Send" : "Mic on") : call.status === "speaking" ? "Interrupt" : "Mic"}
          </button>
          <button className="control" type="button" aria-pressed={call.typing} onClick={call.toggleTyping}>
            <span><Icon name="type" /></span>
            Type
          </button>
          <button className="control" type="button" aria-pressed={showHint} onClick={() => setShowHint((value) => !value)}>
            <span><Icon name="hint" /></span>
            Hint
          </button>
          <button className="control end" type="button" onClick={end}>
            <span><Icon name="end" /></span>
            End
          </button>
        </div>
      </div>
    </main>
  );
}
