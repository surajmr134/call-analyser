import { clipQuote, firstRepTurns, parseTranscript, talkRatio } from "./parse.ts";
import { sanitizeDeep } from "./sanitize.ts";
import type {
  ActionStep,
  AnalyzeInput,
  AuditResult,
  CallMoment,
  CallType,
  ObjectionFinding,
  ProspectType,
  StageScore,
  Turn,
} from "./types.ts";
import { LINES, SIGN_OFF } from "./voice.ts";

const TYPE_LABEL: Record<ProspectType, string> = {
  A: "Type A — Over-Excited",
  B: "Type B — Needs Questions",
  C: "Type C — Fearful / Skeptical",
  "4": "Type 4 — Direct / No-BS",
};

function has(text: string, pattern: RegExp): boolean {
  return pattern.test(text);
}

/** Ways a rep looks behind the first answer instead of arguing with it. */
const ISOLATES =
  /what (specifically|exactly)|unlimited|two very different|something else|anything else|apart from|really about|holding you back|help me understand|whose responsibility|\btrust\b/i;

/** These sound closed, but C3 asks them on purpose: certainty checks and isolating an objection. */
const DELIBERATE = /do you (think|feel|believe)|is it (really|more|that|the|because)|are you (ready|okay|genuinely)/i;

function count(text: string, pattern: RegExp): number {
  return (text.match(pattern) ?? []).length;
}

function bandFor(score: number): string {
  if (score >= 85) return "Excellent";
  if (score >= 70) return "Good, minor leaks";
  if (score >= 50) return "Needs work";
  return "Rebuild the basics";
}

function detectProspect(turns: Turn[], full: string): { type: ProspectType; signals: string[] } {
  const prospect = turns
    .filter((turn) => turn.speaker === "prospect")
    .map((turn) => turn.text)
    .join(" ");
  const source = prospect || full;
  const signals: string[] = [];
  let a = 0;
  let b = 0;
  let c = 0;
  let d = 0;

  if (has(source, /\b(definitely|absolutely|exactly what i need|let'?s do it|i'?m in|this is perfect)\b/i)) {
    a += 3;
    signals.push("Fast enthusiastic agreement");
  }
  if (has(source, /\b(next month|later|after this batch)\b/i) && a > 0) {
    a += 1;
    signals.push("Excitement with no start date");
  }
  const prospectTurns = turns.filter((turn) => turn.speaker === "prospect");
  const short = prospectTurns.filter((turn) => turn.text.split(/\s+/).length <= 6).length;
  if (prospectTurns.length > 0 && short / prospectTurns.length >= 0.45) {
    b += 3;
    signals.push("Short, thin answers");
  }
  if (has(source, /\b(it'?s okay|just need more|business is fine|okay okay)\b/i)) {
    b += 2;
    signals.push("Generic problem language");
  }
  if (has(source, /\b(not sure|maybe|i think|what if|don'?t know if|scared|burned|tried before)\b/i)) {
    c += 3;
    signals.push("Hedging and risk language");
  }
  if (has(source, /\b(wife|husband|partner|think about it|proposal)\b/i)) {
    c += 1;
    signals.push("Decision pushed outside the call");
  }
  if (has(source, /\b(price|how much|bottom line|discount|emi|too expensive|competitor)\b/i)) {
    d += 3;
    signals.push("Price or bottom line asked early");
  }
  if (has(source, /\b(just tell me|cut the|i have another call|don'?t waste)\b/i)) {
    d += 2;
    signals.push("Blunt pace, low patience for rapport");
  }

  const ranked: Array<[ProspectType, number]> = [
    ["A", a],
    ["B", b],
    ["C", c],
    ["4", d],
  ];
  ranked.sort((left, right) => right[1] - left[1]);
  const winner = ranked[0][1] === 0 ? "B" : ranked[0][0];
  if (signals.length === 0) signals.push("Limited buyer signal; treated as a guarded Type B until proven otherwise");
  return { type: winner, signals: signals.slice(0, 4) };
}

function adaptationNote(type: ProspectType, rep: string, callType: CallType): string {
  if (type === "A") {
    if (has(rep, /what'?s actually different|last time you tried|just as excited/i)) {
      return "You challenged the excitement instead of mirroring it. That is the Type A move. Hold them to the commitment on the same call.";
    }
    return "Type A agreed fast. You needed a concerned-tone challenge: what's actually different this time? Matching their energy lets them cool off and vanish.";
  }
  if (type === "B") {
    if (has(rep, /what do you mean|specifically|tell me more|for example|in what way/i)) {
      return "You stayed curious and asked for the real answer under the short one. Keep mining until you get a moment, a number, or a name.";
    }
    return "Type B gave you the comfortable answer. The short reply is never the real answer. Ask what they mean, specifically, before you move on.";
  }
  if (type === "C") {
    if (has(rep, /it seems like|part of you|fear|belief/i) && !has(rep, /testimonial|case study|we helped \d+/i)) {
      return "You labelled the fear instead of stacking proof. Type C needs the decision to feel safe, then a yes-or-no in the same breath.";
    }
    return "Type C is deciding from fear. Label it: it seems like a part of you is worried this won't work for you specifically. More testimonials usually make this worse.";
  }
  if (has(rep, /sound fair|what do you feel/i) && !has(rep, /let me explain|our framework|basically/i)) {
    return "You kept the Type 4 path short and certain. After the number, silence is the close.";
  }
  return callType === "closing"
    ? "Type 4 wants clarity and speed. Skip the long future pace, name the investment with certainty, then stop talking."
    : "Type 4 will punish a long setting script. Get to need, priority, and a booked slot without a speech.";
}

function findMoments(turns: Turn[], callType: CallType, rep: string, full: string): CallMoment[] {
  const moments: CallMoment[] = [];
  const push = (moment: CallMoment) => {
    if (moments.length >= 6) return;
    if (moments.some((item) => item.quote === moment.quote && item.issue === moment.issue)) return;
    moments.push(moment);
  };

  for (const turn of turns) {
    const text = turn.text;
    const speaker = turn.speaker;
    if (speaker !== "prospect" && has(text, /good time to (speak|talk)|is this a good time/i)) {
      push({
        quote: clipQuote(text),
        speaker: "rep",
        issue: "Low-frame opener. You asked permission to exist on a call they booked.",
        rewrite: callType === "setting" ? LINES.settingFrame : LINES.closingFrame,
        principle: "The doctor sets the frame in the first minute. Patients do not respect a doctor who asks if now is a good time.",
      });
    }
    if (speaker !== "prospect" && has(text, /what('?s| is) your budget|how much (can|do) you|what can you afford/i)) {
      push({
        quote: clipQuote(text),
        speaker: "rep",
        issue: "You asked budget. Budget is positioned, never interviewed.",
        rewrite: callType === "setting" ? LINES.budgetPosition : LINES.moneyIsolate,
        principle: "In the advisor frame you interview them. A budget question puts you back in the vendor seat.",
      });
    }
    if (speaker !== "prospect" && has(text, /\b(discount|i can reduce|special price|i'?ll drop)\b/i)) {
      push({
        quote: clipQuote(text),
        speaker: "rep",
        issue: "You cut price to buy a yes. That is a critical frame break.",
        rewrite: LINES.moneyIsolate,
        principle: "Never reduce price mid-call. Money is usually fear wearing a number.",
      });
    }
    if (
      speaker !== "prospect" &&
      has(text, /take your time|i'?ll follow up|let me know|send (you )?(the )?(details|proposal)|no problem/i) &&
      has(full, /think about|whatsapp|proposal|talk to my|next month|get back/i)
    ) {
      push({
        quote: clipQuote(text),
        speaker: "rep",
        issue: "You accepted a smoke-screen and left an open loop.",
        rewrite: callType === "setting" ? LINES.setterThink : LINES.thinkIsolate,
        principle: "Let me think about it is the most socially acceptable exit from uncertainty. Closing means a yes or a no on this call.",
      });
    }
    if (speaker !== "prospect" && has(text, /our (program|mentorship|framework|system)|we('ve| have) helped|the investment is|it('?s| is) \d/i)) {
      const pitchedEarly =
        callType === "setting" ||
        !has(rep, /whose responsibility|ready to hold|genuinely okay/i);
      if (pitchedEarly) {
        push({
          quote: clipQuote(text),
          speaker: "rep",
          issue:
            callType === "setting"
              ? "You pitched on a setting call. Setting diagnoses need, urgency, and intent. It does not sell."
              : "You pitched before the three commitments were secured.",
          rewrite:
            callType === "setting"
              ? "Based on what you've shared, it does sound like this is something worth solving. What I'd suggest is a deeper conversation focused on mapping the right approach. Would you be open to that?"
              : LINES.responsibility,
          principle: "Telling is not selling. The prospect builds the case. Your offer is only the vehicle for a commitment they already made.",
        });
      }
    }
    if (speaker !== "prospect" && has(text, /^(do you|are you|is it|can you|did you|have you)\b/i) && text.includes("?") && !has(text, DELIBERATE) && !moments.some((item) => item.issue.startsWith("Closed question"))) {
      push({
        quote: clipQuote(text),
        speaker: "rep",
        issue: "Closed question. A yes or no here teaches you almost nothing.",
        rewrite: callType === "setting" ? LINES.bookedWhy : LINES.probe,
        principle: "Open questions keep the prospect talking. The customer should do most of the talking.",
      });
    }
    if (speaker === "prospect" && has(text, /think about it|talk to my (wife|husband|partner)|send me (a )?proposal|too expensive|next month/i)) {
      const nextRep = turns[turns.indexOf(turn) + 1];
      const handled = nextRep && nextRep.speaker !== "prospect" ? nextRep.text : "";
      if (!has(handled, ISOLATES)) {
        push({
          quote: clipQuote(text),
          speaker: "prospect",
          issue: "A door opened and the real objection was never isolated.",
          rewrite: objectionRewrite(text, callType),
          principle: "Do not handle the first voice. Find the second voice, then reframe.",
        });
      }
    }
  }

  if (!has(firstRepTurns(turns), /sound fair|deal\?|problem worth solving|understand your (situation|thinking)/i)) {
    push({
      quote: clipQuote(firstRepTurns(turns, 2) || "Call opened with no frame."),
      speaker: "rep",
      issue: "No frame in the first minute. The call started as a chat, or as an interrogation.",
      rewrite: callType === "setting" ? LINES.settingFrame : LINES.closingFrame,
      principle: "Control the frame, then control the questions, then control the close.",
    });
  }

  return moments.slice(0, 6);
}

function objectionRewrite(text: string, callType: CallType): string {
  if (/think about/i.test(text)) return callType === "setting" ? LINES.setterThink : LINES.thinkIsolate;
  if (/expensive|budget|money|emi|discount/i.test(text)) return LINES.moneyIsolate;
  if (/wife|husband|partner/i.test(text)) return callType === "setting" ? LINES.setterPartner : LINES.threeTrust;
  if (/next month|no time|busy/i.test(text)) return LINES.timePriority;
  if (/tried|agency|course|burned/i.test(text)) return LINES.burned;
  if (/proposal|whatsapp|details/i.test(text)) return LINES.setterDetails;
  if (/already know|myself|figure/i.test(text)) return LINES.diy;
  return LINES.unlimited;
}

function findObjections(turns: Turn[], callType: CallType): ObjectionFinding[] {
  const findings: ObjectionFinding[] = [];
  const patterns: Array<{ kind: string; pattern: RegExp }> = [
    { kind: "Think about it", pattern: /think about it|need (some )?time|get back to you/i },
    { kind: "Money / price", pattern: /too expensive|no budget|can'?t afford|discount|emi|how much/i },
    { kind: "Spouse / partner", pattern: /wife|husband|partner|parents/i },
    { kind: "Time / next month", pattern: /next month|don'?t have time|too busy|hectic/i },
    { kind: "Burned before", pattern: /tried (before|agenc|course)|didn'?t work|burned/i },
    { kind: "DIY / already know", pattern: /already know|figure (it|this) out|do it myself/i },
    { kind: "Send details / proposal", pattern: /whatsapp|send (me )?(the )?(details|proposal)/i },
  ];

  for (let i = 0; i < turns.length; i += 1) {
    const turn = turns[i];
    if (turn.speaker === "rep") continue;
    for (const item of patterns) {
      if (!item.pattern.test(turn.text)) continue;
      const reply = turns.slice(i + 1).find((next) => next.speaker !== "prospect");
      const handled = reply ? clipQuote(reply.text) : "No reply. The objection sat there.";
      const isolated = reply
        ? ISOLATES.test(reply.text)
        : false;
      findings.push({
        quote: clipQuote(turn.text),
        kind: item.kind,
        handled: isolated
          ? `Isolated, then continued: "${handled}"`
          : `Handled the first voice: "${handled}"`,
        c3Move: isolated
          ? "You started the isolate. Finish the loop: permission, reframe, Person A vs Person B, consequence, then which person they want to be."
          : "Acknowledge, isolate the real objection, then run the 5-step Certainty Reframe. Do not defend, discount, or book a follow-up.",
        surajLine: objectionRewrite(turn.text, callType),
      });
    }
  }
  return findings.slice(0, 8);
}

function endingOf(full: string): AuditResult["ending"] {
  if (/\b(let'?s do it|i'?m in|where do i pay|send the link|yes,? i'?m ready)\b/i.test(full)) return "yes";
  if (/\b(not a fit|i can'?t help you|we should not|no,? this isn'?t)\b/i.test(full)) return "no";
  if (/\b(follow up|let me know|take your time|get back|send (the )?proposal|think about)\b/i.test(full)) {
    return "open-loop";
  }
  return "unclear";
}

function scoreSetting(rep: string, prospect: string, full: string, ratio: { rep: number; prospect: number }): {
  stages: StageScore[];
  critical: string[];
} {
  const critical: string[] = [];
  const stages: StageScore[] = [];

  let frame = 15;
  const frameNotes: string[] = [];
  if (has(rep, /good time to (speak|talk)/i)) {
    frame -= 5;
    frameNotes.push("Opened with 'good time to speak'.");
  }
  if (!has(rep, /sound fair|problem worth solving|understand your situation|deal\?/i)) {
    frame -= 5;
    frameNotes.push("No agenda and no micro-commitment.");
  }
  if (has(rep, /i hope|please|sorry to bother|if you don'?t mind/i)) {
    frame -= 5;
    frameNotes.push("Tone reads sweet, not upfront.");
  }
  stages.push({
    key: "frame",
    label: "Control Frame",
    score: Math.max(0, frame),
    max: 15,
    note: frameNotes.join(" ") || "Frame held. Context, purpose, and a fair-deal check were present.",
  });

  let control = 10;
  const controlNotes: string[] = [];
  if (ratio.rep > 45) {
    control -= 5;
    controlNotes.push(`Rep talked about ${ratio.rep}% of the call. Setting wants the prospect near 70%.`);
  }
  if (count(rep, /\?/g) >= 6 && !has(rep, /got it|so what i hear|you said/i)) {
    control -= 5;
    controlNotes.push("Questions stacked with no bridge. That is an interrogation.");
  }
  stages.push({
    key: "control",
    label: "Control & Flow",
    score: Math.max(0, control),
    max: 10,
    note: controlNotes.join(" ") || "The rep asked, bridged, and let the prospect carry the call.",
  });

  let need = 15;
  const needNotes: string[] = [];
  if (!has(rep, /what made you book|why (did you|are you)|what made you (reach|apply)/i)) {
    need -= 5;
    needNotes.push("Never asked what made them book.");
  }
  if (!has(rep, /currently doing|tried|what are you doing|how are you (getting|solving)/i)) {
    need -= 5;
    needNotes.push("Current approach was not diagnosed.");
  }
  if (!has(rep, /not working|impact|costing|affecting/i)) {
    need -= 5;
    needNotes.push("Did not probe what is not working or what it costs.");
  }
  stages.push({
    key: "need",
    label: "Need Discovery",
    score: Math.max(0, need),
    max: 15,
    note: needNotes.join(" ") || "Need was opened, current approach named, and the gap checked.",
  });

  let urgency = 15;
  const urgencyNotes: string[] = [];
  if (!has(rep, /1 to 10|scale of|priority/i)) {
    urgency -= 8;
    urgencyNotes.push("No priority scale.");
  } else if (has(prospect, /\b([6-9])\b/) && !has(rep, /why not a 3|why not 3|top priority/i)) {
    urgency -= 5;
    urgencyNotes.push("A 7 or 8 was accepted without the rejecting frame.");
  }
  stages.push({
    key: "urgency",
    label: "Urgency / Priority",
    score: Math.max(0, urgency),
    max: 15,
    note: urgencyNotes.join(" ") || "Priority was tested, including why it is not a 3 or a 4.",
  });

  let intent = 10;
  if (!has(rep, /actively looking|what stopped|whose responsibility|ready to|commit/i)) intent -= 5;
  if (!has(rep, /mindset|intent|serious|effort/i) && intent === 10) intent -= 5;
  stages.push({
    key: "intent",
    label: "Intent & Accountability",
    score: Math.max(0, intent),
    max: 10,
    note: intent < 10 ? "Intent, what shifted, or ownership of the change was thin." : "Mindset and responsibility were checked.",
  });

  let listen = 10;
  if (has(rep, /as i (said|was saying)|like i told you/i)) listen -= 5;
  if (ratio.rep > 50) listen -= 5;
  stages.push({
    key: "listen",
    label: "Listening & Silence",
    score: Math.max(0, listen),
    max: 10,
    note: listen < 10 ? "The rep filled the space. Silence is leverage on a setting call." : "Answers were allowed to land.",
  });

  let pitch = 10;
  const pitchNotes: string[] = [];
  if (has(rep, /our (program|mentorship|offer)|investment is|1\.5 lakh|2 lakh|price is/i)) {
    pitch -= 5;
    pitchNotes.push("Programme or price was pitched on a qualification call.");
    critical.push("Pitched price or programme on a setting call.");
  }
  if (has(rep, /what('?s| is) your budget|how much can you/i)) {
    pitch -= 5;
    pitchNotes.push("Budget was asked directly.");
  }
  stages.push({
    key: "pitch",
    label: "No Pitch / Budget Position",
    score: Math.max(0, pitch),
    max: 10,
    note: pitchNotes.join(" ") || "No pitch. Premium frame stayed intact.",
  });

  let outcome = 15;
  const outcomeNotes: string[] = [];
  if (has(full, /follow up|take your time|send (the )?details/i) && !has(rep, /which works better|thursday|friday|slot/i)) {
    outcome -= 5;
    outcomeNotes.push("Next step stayed vague.");
  }
  if (has(rep, /i'?ll book|scheduled|see you on the closer/i) && !has(rep, /priority|1 to 10/i)) {
    outcome -= 5;
    outcomeNotes.push("A lead was advanced without a priority check.");
    critical.push("Booked or advanced a lead that was never qualified.");
  }
  if (!has(rep, /confirm|whatsapp|sure you can|decision/i) && outcome === 15) {
    outcome -= 5;
    outcomeNotes.push("Show-up was not locked.");
  }
  stages.push({
    key: "outcome",
    label: "Outcome & Handoff",
    score: Math.max(0, outcome),
    max: 15,
    note: outcomeNotes.join(" ") || "The call ended in a booked slot, a clean no, or a fixed next step.",
  });

  if (has(rep, /discount|special price/i)) critical.push("Discount offered to keep the lead warm.");
  return { stages, critical };
}

function scoreClosing(rep: string, prospect: string, full: string, ratio: { rep: number; prospect: number }): {
  stages: StageScore[];
  critical: string[];
} {
  const critical: string[] = [];
  const stages: StageScore[] = [];

  let frame = 10;
  if (!has(rep, /sound fair|understand your thinking|move forward or not|gone through/i)) frame -= 5;
  if (has(rep, /let me tell you how this call will go|first i'?ll|then i'?ll show/i)) frame -= 3;
  stages.push({
    key: "frame",
    label: "Control Frame",
    score: Math.max(0, frame),
    max: 10,
    note: frame < 10 ? "Frame was missing or delivered as an order." : "Context bridge, thinking, and 'or not' were in the open.",
  });

  let identity = 10;
  const askedReason = has(rep, /average person|rather than|doubling down|what'?s (even )?the reason|why now|what made you/i);
  const askedPrevented = has(rep, /prevented|stopped you|held you back/i);
  if (!askedReason) identity -= 5;
  if (!askedPrevented) identity -= 3;
  stages.push({
    key: "identity",
    label: "Identity Contrast",
    score: Math.max(0, identity),
    max: 10,
    note: !askedReason
      ? "You never asked why they are doing something about this when most people don't."
      : !askedPrevented
        ? "You never asked what prevented them earlier. That answer is usually the real objection."
        : "Identity was declared in their words, and the earlier block was mined.",
  });

  let pain = 15;
  if (!has(rep, /affecting|costing|impact|income/i)) pain -= 5;
  if (!has(rep, /feel|personally|honestly/i)) pain -= 5;
  if (count(rep, /\b(how many|what number|revenue)\b/gi) >= 3 && !has(rep, /feel/i)) pain -= 5;
  stages.push({
    key: "pain",
    label: "Gap & Cost of Inaction",
    score: Math.max(0, pain),
    max: 15,
    note: pain < 12 ? "Pain stayed on the surface. Layer 3 is personal, then silence." : "Surface, consequence, and personal impact were all touched.",
  });

  let future = 8;
  if (!has(rep, /fast-forward|if this was (actually )?solved|tangibly different|what would be different/i)) future -= 4;
  if (!has(rep, /feel|version of you|personally/i)) future -= 4;
  stages.push({
    key: "future",
    label: "Future Pacing",
    score: Math.max(0, future),
    max: 8,
    note: future < 8 ? "The future stayed vague. Get two or three specifics, then the personal version." : "They described a concrete future and what it would do for them.",
  });

  let reality = 10;
  const askedNothing = has(rep, /nothing changes|6 or 12 months|12 months/i);
  if (!askedNothing) reality -= 5;
  if (!has(rep, /okay with|okay continuing|genuinely okay/i)) reality -= 5;
  stages.push({
    key: "reality",
    label: "Era 3 Reality Check",
    score: Math.max(0, reality),
    max: 10,
    note: !askedNothing
      ? "You never asked what happens if nothing changes."
      : reality < 10
        ? "You asked what happens if nothing changes, but not whether they are genuinely okay with that. That is the part that makes them decide."
        : "They named where nothing-changes leaves them, and whether they are okay with it.",
  });

  let commit = 10;
  const pitched = has(rep, /our (program|system|framework)|investment is|the price|2 lakh|1\.5 lakh/i);
  if (!has(rep, /whose responsibility|ready to hold|accountability/i)) commit -= 5;
  if (pitched && !has(rep, /whose responsibility|ready to hold/i)) {
    commit -= 5;
    critical.push("Pitched before pre-pitch commitment.");
  }
  stages.push({
    key: "commit",
    label: "Era 3 Responsibility",
    score: Math.max(0, commit),
    max: 10,
    note: commit < 10 ? "The three commitments were not secured before the offer." : "Staying stuck, responsibility, and readiness were all said by the prospect.",
  });

  let pitchScore = 10;
  if (has(rep, /we have weekly|community|modules|curriculum|features/i)) pitchScore -= 5;
  if (ratio.rep > 55) pitchScore -= 5;
  stages.push({
    key: "pitch",
    label: "Advisor Pitch",
    score: Math.max(0, pitchScore),
    max: 10,
    note: pitchScore < 10 ? "The pitch told. Tie three pillars to problems they already named, in questions." : "The offer was tied to their words, not a feature list.",
  });

  let decision = 12;
  if (!has(rep, /1 to 10|probability|what do you feel|do you (think|feel|believe) (this|it)|what would you like to do/i)) decision -= 6;
  if (has(prospect, /not sure|maybe|think|expensive|wife|husband/i) && has(rep, /emi|price|investment|discount/i) && !has(rep, ISOLATES) && !has(rep, /believe this will/i)) {
    decision -= 6;
    critical.push("Went to price or a plan while certainty was still open.");
  }
  stages.push({
    key: "decision",
    label: "Certainty & Close",
    score: Math.max(0, decision),
    max: 12,
    note: decision < 12 ? "No probability check, or price arrived before the Second Voice." : "Certainty was checked, hesitation was mined, and the 'I' was isolated.",
  });

  let doors = 10;
  if (has(prospect, /think about|wife|husband|proposal|expensive/i) && has(rep, /take your time|follow up|send (you |over )?(the |some |a )?(details|proposal|brochure|information)/i)) {
    doors -= 5;
    critical.push("Accepted a smoke-screen and booked a follow-up without isolating.");
  }
  if (has(rep, /emi|payment plan|split it/i) && !has(rep, /believe this will|unlimited money|two very different/i)) {
    doors -= 5;
  }
  stages.push({
    key: "doors",
    label: "Objection Handling",
    score: Math.max(0, doors),
    max: 10,
    note: doors < 10 ? "A door was left open, or a payment plan was offered before the real objection." : "Doors were isolated in order: product, process, person, then investment.",
  });

  let tone = 5;
  if (ratio.rep > 60) tone -= 3;
  if (has(rep, /as i said|basically|let me explain everything/i)) tone -= 2;
  stages.push({
    key: "tone",
    label: "Pace, Silence, Listening",
    score: Math.max(0, tone),
    max: 5,
    note: tone < 5 ? "Pace ran ahead of the prospect. Slow down at the close and hold the silence." : "Pace and listening stayed in the doctor frame.",
  });

  if (has(rep, /discount|i can reduce|special price/i)) critical.push("Discounted or cut price to close.");
  if (has(rep, /you'?re wrong|that'?s not true|listen to me/i)) critical.push("Argued with an objection.");
  return { stages, critical };
}

function rewriteForStage(key: string, callType: CallType): string {
  if (key === "frame") return callType === "setting" ? LINES.settingFrame : LINES.closingFrame;
  if (key === "urgency" || key === "need") return LINES.priority;
  if (key === "identity") return LINES.identity;
  if (key === "pain" || key === "reality") return LINES.reality;
  if (key === "future") return LINES.future;
  if (key === "commit" || key === "intent") return LINES.responsibility;
  if (key === "decision" || key === "doors") return LINES.door;
  if (key === "pitch") return LINES.isolateBeforePrice;
  return LINES.probe;
}

function actionsFor(result: { callType: CallType; stages: StageScore[]; moments: CallMoment[]; prospectType: ProspectType }): ActionStep[] {
  const weakest = [...result.stages].sort((a, b) => a.score / a.max - b.score / b.max).filter((stage) => stage.score < stage.max)
    .slice(0, 3);
  // Each drill practises the stage it names, so the advice and the line always belong together.
  const drills: ActionStep[] = weakest.map((stage) => ({
    title: stage.label,
    detail: stage.note,
    drill: `Say this out loud 10 times: "${rewriteForStage(stage.key, result.callType)}"`,
  }));
  if (drills.length === 0) {
    drills.push({ title: "Run it again on a tougher prospect", detail: "Nothing leaked on this call.", drill: "Keep the same pace and hold the silence after the price." });
  }
  if (result.prospectType === "A") {
    drills[0] = {
      title: "Challenge Type A excitement",
      detail: "Do not mirror the fast yes. Slow the pace and test follow-through.",
      drill: `Say this in a concerned tone, then stay silent: "${LINES.typeAChallenge}"`,
    };
  }
  return drills.slice(0, 3);
}

export function analyzeCall(input: AnalyzeInput): AuditResult {
  const turns = parseTranscript(input.transcript);
  const full = turns.map((turn) => turn.text).join(" ");
  const rep = turns.filter((turn) => turn.speaker !== "prospect").map((turn) => turn.text).join(" ");
  const prospect = turns.filter((turn) => turn.speaker === "prospect").map((turn) => turn.text).join(" ");
  const ratio = talkRatio(turns);
  const detected = detectProspect(turns, full);
  const prospectType = input.prospectType && input.prospectType !== "auto" ? input.prospectType : detected.type;
  const scored = input.callType === "setting"
    ? scoreSetting(rep, prospect, full, ratio)
    : scoreClosing(rep, prospect, full, ratio);

  let overall = scored.stages.reduce((sum, stage) => sum + stage.score, 0);
  if (scored.critical.length > 0) overall = Math.min(overall, 50);
  overall = Math.max(0, Math.min(100, Math.round(overall)));

  const moments = findMoments(turns, input.callType, rep, full);
  if (moments.length === 0) {
    const weakest = [...scored.stages].sort((a, b) => a.score / a.max - b.score / b.max)[0];
    const lastRep = [...turns].reverse().find((turn) => turn.speaker !== "prospect");
    moments.push({
      quote: clipQuote(lastRep?.text || "The call ended before a clear leak was quoted."),
      speaker: "rep",
      issue: weakest
        ? `The weakest stage was ${weakest.label}. ${weakest.note}`
        : "The call needs one sharper question before the next turn.",
      rewrite: rewriteForStage(weakest?.key ?? "frame", input.callType),
      principle: "One fix at a time. Replay the weakest moment until the line is automatic.",
    });
  }
  const objections = findObjections(turns, input.callType);
  const ending = endingOf(full);
  const niche = (input.niche ?? "").trim();

  const verdict =
    overall >= 85
      ? "Dekho, this call held frame and built certainty. Tighten the one leak below and run it again."
      : overall >= 70
        ? "Theek hai, the structure is there. One or two moments leaked frame or certainty. Fix those first."
        : overall >= 50
          ? "Yaar, the prospect led this call. You told, you rescued, or you left a door open. Rebuild the sequence."
          : "This call needs the basics reinstalled: frame, questions, no pitch, and a definite yes or no.";

  const result: AuditResult = {
    engine: "c3-deterministic",
    callType: input.callType,
    niche,
    overallScore: overall,
    band: bandFor(overall),
    verdict,
    prospectType,
    prospectLabel: TYPE_LABEL[prospectType],
    prospectAdaptation: adaptationNote(prospectType, rep, input.callType),
    prospectSignals: detected.signals,
    stages: scored.stages,
    moments,
    objections,
    actions: [],
    ending,
    talkRatio: ratio,
    criticalFails: scored.critical,
    signOff: SIGN_OFF,
  };
  result.actions = actionsFor(result);
  return sanitizeDeep(result);
}

export function transcriptFromTurns(history: Array<{ role: "rep" | "prospect"; text: string }>): string {
  return history
    .map((item) => `${item.role === "rep" ? "Rep" : "Prospect"}: ${item.text}`)
    .join("\n");
}
