"use client";

import { useEffect, useState } from "react";
import { LiveCall } from "@/components/LiveCall";
import { Orb } from "@/components/Orb";
import { Segmented } from "@/components/Segmented";
import type { CallType, Difficulty, PersonaPublic } from "@/lib/engine/types";

type Setup = { personaId: string; callType: CallType; difficulty: Difficulty };

const REMEMBER = "practice-setup";
const LEVELS: Record<Difficulty, { label: string; note: string }> = {
  warmup: { label: "Easy", note: "In a good mood. One honest objection." },
  real: { label: "Real", note: "A normal buyer. Two or three objections, and they need to feel understood." },
  boss: { label: "Tough", note: "Distracted and sceptical. One good answer isn't enough." },
};

export default function PracticePage() {
  const [people, setPeople] = useState<PersonaPublic[]>([]);
  const [setup, setSetup] = useState<Setup>({ personaId: "priya", callType: "closing", difficulty: "real" });
  const [callId, setCallId] = useState(0);
  const [error, setError] = useState("");

  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(REMEMBER) ?? "null") as Setup | null;
      if (saved?.personaId && saved.difficulty in LEVELS) setSetup(saved);
    } catch {
      /* a fresh start is fine */
    }
    fetch("/api/mock/turn")
      .then(async (response) => {
        const data = (await response.json()) as { personas?: PersonaPublic[]; error?: string };
        if (!response.ok) throw new Error(data.error || "The prospects didn't load. Refresh the page.");
        setPeople(data.personas ?? []);
      })
      .catch((err: Error) => setError(err.message));
  }, []);

  const person = people.find((item) => item.id === setup.personaId) ?? people[0];

  function change(next: Partial<Setup>) {
    setSetup((current) => ({ ...current, ...next }));
  }

  function start() {
    try {
      localStorage.setItem(REMEMBER, JSON.stringify(setup));
    } catch {
      /* private window */
    }
    setCallId((value) => value + 1);
  }

  if (callId && person) {
    return (
      <LiveCall
        key={callId}
        persona={person}
        callType={setup.callType}
        difficulty={setup.difficulty}
        onAgain={() => setCallId((value) => value + 1)}
        onLeave={() => setCallId(0)}
      />
    );
  }

  return (
    <main className="wrap page stack-lg">
      <h1>Who are you calling today?</h1>
      {error ? <p className="error">{error}</p> : null}
      {person ? (
        <div className="practice">
          <div className="people" role="group" aria-label="Prospects">
            {people.map((item) => (
              <button
                key={item.id}
                type="button"
                className="person"
                aria-pressed={item.id === person.id}
                onClick={() => change({ personaId: item.id })}
              >
                <Orb id={item.id} name={item.name} size={46} />
                <span>
                  <strong>{item.name.replace(/^(Dr\. )?(\S+).*/, "$1$2")}</strong>
                  <span>{item.typeLabel}</span>
                </span>
              </button>
            ))}
          </div>

          <section className="brief" aria-live="polite">
            <div className="brief-head">
              <Orb id={person.id} name={person.name} size={92} />
              <div>
                <h2>{person.name}, {person.age}</h2>
                <p className="soft">{person.role}, {person.city}</p>
              </div>
            </div>

            {setup.callType === "closing" ? (
              <div className="stack">
                <h3>What your setter learned {person.settingCall.when.toLowerCase()}</h3>
                <ul className="notes">
                  {person.settingCall.learned.map((item) => <li key={item}>{item}</li>)}
                </ul>
              </div>
            ) : (
              <div className="stack">
                <h3>First conversation</h3>
                <p className="soft">{person.summary} Find out what&apos;s really wrong, then book the closing call.</p>
              </div>
            )}

            <div className="choices">
              <div className="choice">
                <p>Call</p>
                <Segmented
                  label="Call"
                  value={setup.callType}
                  onChange={(callType) => change({ callType })}
                  options={[{ value: "closing", label: "Closing" }, { value: "setting", label: "Setting" }]}
                />
              </div>
              <div className="choice">
                <p>Prospect&apos;s mood</p>
                <Segmented
                  label="Prospect's mood"
                  value={setup.difficulty}
                  onChange={(difficulty) => change({ difficulty })}
                  options={(Object.keys(LEVELS) as Difficulty[]).map((value) => ({ value, label: LEVELS[value].label }))}
                />
              </div>
            </div>

            <div className="row start-row">
              <button className="btn primary big" type="button" onClick={start}>
                Call {person.name.replace(/^(Dr\. )?(\S+).*/, "$1$2")}
              </button>
            </div>
            <p className="faint">{LEVELS[setup.difficulty].note} Your mic opens when it&apos;s your turn.</p>
          </section>
        </div>
      ) : error ? null : (
        <p className="soft">Getting your prospects ready…</p>
      )}
    </main>
  );
}
