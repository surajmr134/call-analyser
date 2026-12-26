import { getPersona, resistance, typeMoveHint, type Persona } from "./personas";
import { sanitizeCoachText } from "./sanitize";
import type { CallType, Difficulty, MockState } from "./types";
import { LINES } from "./voice";

type Move = {
  lowFrame: boolean;
  frame: boolean;
  open: boolean;
  closed: boolean;
  pitch: boolean;
  discount: boolean;
  priority: boolean;
  whyNotLow: boolean;
  identity: boolean;
  prevented: boolean;
  future: boolean;
  reality: boolean;
  responsibility: boolean;
  label: boolean;
  isolate: boolean;
  reframe: boolean;
  thinkAccept: boolean;
  budgetAsk: boolean;
  sweet: boolean;
  challenge: boolean;
  priceDirect: boolean;
  decision: boolean;
  probe: boolean;
  slots: boolean;
  disqualify: boolean;
};

function classify(text: string): Move {
  const t = text.toLowerCase();
  return {
    lowFrame: /good time to (speak|talk)|is this a good time/.test(t),
    frame: /sound fair|deal\?|problem worth solving|understand your (situation|thinking)|move forward or not/.test(t),
    open: /\b(what|how|why|tell me)\b/.test(t) && text.includes("?"),
    closed: /^(do you|are you|is it|can you|did you|have you)\b/.test(t.trim()),
    pitch: /our (program|mentorship|framework|system|offer)|we help|investment is|price is|₹|\blakh\b/.test(t),
    discount: /discount|special price|i can reduce|i'll drop/.test(t),
    priority: /1 to 10|scale of|priority list|priority/.test(t),
    whyNotLow: /why not a 3|why not 3|why not a four|why not a 4/.test(t),
    identity: /average person|rather than|doubling down|like most/.test(t),
    prevented: /prevented|stopped you|held you back|what stopped/.test(t),
    future: /fast-forward|if this was|tangibly different|what would be different/.test(t),
    reality: /if nothing changes|nothing changes|okay with that|okay continuing|genuinely okay/.test(t),
    responsibility: /whose responsibility|ready to hold|accountability|your part/.test(t),
    label: /it seems like|it sounds like|part of you/.test(t),
    isolate: /what specifically|unlimited money|two very different|is it the investment|trust the|or is it more/.test(t),
    reframe: /can i share|different angle|person a|which person|cost of|guarantee of staying/.test(t),
    thinkAccept: /take your time|follow up|let me know|no problem|send (you )?(the )?(details|proposal)/.test(t),
    budgetAsk: /what('s| is) your budget|how much can you|can you afford/.test(t),
    sweet: /i hope|please consider|sorry to bother|if you don't mind/.test(t),
    challenge: /what's actually different|just as excited|last time you tried/.test(t),
    priceDirect: /this is the investment|these are the terms|here's what's included|the investment is/.test(t),
    decision: /what (is it that )?you would like to do|are you ready|probability|shall we (start|book)/.test(t),
    probe: /what do you mean|specifically|tell me more|for example|in what way/.test(t),
    slots: /which works better|thursday|friday|tuesday|wednesday|slot/.test(t),
    disqualify: /don't think (a call|we can help)|not a fit|rather tell you/.test(t),
  };
}

function clamp(value: number): number {
  return Math.max(0, Math.min(100, Math.round(value)));
}

function pick(lines: string[], turn: number): string {
  return lines[turn % lines.length];
}

export function createMockState(input: {
  sessionId: string;
  personaId: string;
  callType: CallType;
  difficulty: Difficulty;
  niche?: string;
}): { state: MockState; opening: string } {
  const persona = getPersona(input.personaId);
  if (!persona) throw new Error("Unknown prospect");
  const opening = persona.openers[input.callType];
  const state: MockState = {
    sessionId: input.sessionId,
    personaId: persona.id,
    callType: input.callType,
    difficulty: input.difficulty,
    niche: input.niche?.trim() ?? "",
    phase: "frame",
    openness: input.difficulty === "warmup" ? 42 : input.difficulty === "boss" ? 22 : 32,
    certainty: 18,
    irritation: persona.type === "4" ? 28 : 8,
    frameHeld: false,
    priorityScore: null,
    identityDeclared: false,
    painLayer: 0,
    futurePaced: false,
    realityChecked: false,
    commitments: 0,
    pitched: false,
    priceNamed: false,
    objectionsRaised: [],
    isolateHits: 0,
    secondVoiceOut: false,
    reframeLanded: false,
    coolingOff: false,
    outcome: "open",
    turns: 0,
    history: [{ role: "prospect", text: opening }],
  };
  return { state, opening };
}

export function whisperFor(state: MockState): string {
  const persona = getPersona(state.personaId);
  if (!persona) return "Stay in the doctor frame. Ask, then stop talking.";
  if (!state.frameHeld) {
    return state.callType === "setting"
      ? "Set the frame: problem worth solving, next steps only if it fits. Sound fair?"
      : "Set the frame: understand their thinking, then see whether it makes sense to move forward or not.";
  }
  if (state.callType === "setting" && state.priorityScore === null) {
    return "Setting is need, urgency, intent. Ask the 1 to 10 priority, then why not a 3 or a 4.";
  }
  if (persona.type === "A" && !state.identityDeclared) return LINES.typeAChallenge;
  if (persona.type === "B" && state.painLayer < 2) return LINES.probe;
  if (persona.type === "C" && !state.secondVoiceOut) return LINES.typeCLabel;
  if (persona.type === "4" && state.pitched) return "You said the useful thing. Stop. Silence is the close.";
  if (state.callType === "closing" && !state.realityChecked) return LINES.reality;
  if (state.callType === "closing" && state.commitments < 2) return LINES.responsibility;
  if (state.objectionsRaised.length > 0 && !state.secondVoiceOut) return LINES.unlimited;
  if (state.certainty >= 70) return LINES.door;
  return typeMoveHint(persona.type);
}

function raiseObjection(state: MockState, persona: Persona): string {
  const next = persona.objections.find((item) => !state.objectionsRaised.includes(item)) ?? persona.priceLine;
  if (!state.objectionsRaised.includes(next)) state.objectionsRaised.push(next);
  state.phase = "objection";
  return next.endsWith("?") || next.endsWith(".") ? next : `${next}.`;
}

function prospectReply(state: MockState, persona: Persona, move: Move, text: string): string {
  const resist = resistance(state.difficulty);
  state.turns += 1;

  if (move.lowFrame || move.sweet) {
    state.irritation = clamp(state.irritation + resist.punish);
    state.openness = clamp(state.openness - 8);
    state.frameHeld = false;
    return persona.type === "4"
      ? "If you are asking whether I have time, I don't. Get to the point."
      : "I have a few minutes. What is this about?";
  }

  if (move.discount) {
    state.irritation = clamp(state.irritation + resist.punish + 6);
    state.certainty = clamp(state.certainty - 12);
    return "If you can drop the price that fast, what else is flexible? Now I am less sure.";
  }

  if (move.budgetAsk) {
    state.openness = clamp(state.openness - 6);
    return "Why do you need my budget before you even understand the problem?";
  }

  if (move.thinkAccept) {
    state.outcome = "think";
    state.coolingOff = true;
    return "Okay. Send it. I'll get back to you.";
  }

  if (move.frame && !state.frameHeld) {
    state.frameHeld = true;
    state.openness = clamp(state.openness + resist.openGain);
    state.phase = "discovery";
    return persona.type === "4" ? "Fine. Sound fair. Ask what you need." : "Yes. Sound fair.";
  }

  if (!state.frameHeld && state.turns <= 2) {
    return persona.type === "4"
      ? "You still haven't told me what this call is for."
      : "Okay... but what are we actually doing on this call?";
  }

  if (move.pitch && state.callType === "setting") {
    state.pitched = true;
    state.certainty = clamp(state.certainty - 8);
    return "Are you trying to sell me something? I thought this was just to understand.";
  }

  if (move.pitch && state.callType === "closing" && state.commitments < 2) {
    state.pitched = true;
    state.certainty = clamp(state.certainty - 10);
    return raiseObjection(state, persona);
  }

  if (persona.type === "A" && /great|amazing|love that|awesome|perfect, let's/i.test(text) && !move.challenge) {
    state.coolingOff = state.difficulty !== "warmup";
    return "Yeah yeah, I am excited. Anyway, maybe next month is cleaner. I'll look at it then.";
  }

  if (persona.type === "A" && move.challenge) {
    state.identityDeclared = true;
    state.certainty = clamp(state.certainty + resist.openGain);
    state.openness = clamp(state.openness + 10);
    return "What's different... honestly, last time I got excited and then the batch ended. I did not install anything. This time I need a process I will actually run.";
  }

  if (persona.type === "B" && move.open && !move.probe && state.painLayer < 1) {
    state.painLayer = 1;
    return pick(["It's okay.", "Just need more clients.", "Business is fine, mostly."], state.turns);
  }

  if (move.probe || (persona.type === "B" && move.open && state.painLayer >= 1)) {
    state.painLayer = Math.min(3, state.painLayer + 1);
    state.openness = clamp(state.openness + resist.openGain);
    if (state.painLayer === 1) return persona.tried;
    if (state.painLayer === 2) return persona.pain;
    return `${persona.pain} ${persona.fear}`;
  }

  if (persona.type === "C" && /testimonial|case study|we helped|results of/i.test(text)) {
    state.irritation = clamp(state.irritation + resist.punish);
    state.openness = clamp(state.openness - 8);
    return "Other people's results don't tell me this will work for me. I have heard that before.";
  }

  if (persona.type === "C" && move.label) {
    state.secondVoiceOut = true;
    state.openness = clamp(state.openness + resist.openGain);
    return `Yes. ${persona.secondVoice}`;
  }

  if (move.priority) {
    state.priorityScore = persona.type === "A" ? 9 : persona.id === "kavita" ? 5 : 7;
    state.phase = "urgency";
    return `Maybe a ${state.priorityScore}.`;
  }

  if (move.whyNotLow && state.priorityScore !== null) {
    state.certainty = clamp(state.certainty + 8);
    return `Why not a 3? Because ${persona.pain}`;
  }

  if (move.identity) {
    state.identityDeclared = true;
    state.certainty = clamp(state.certainty + resist.openGain);
    return `Because I don't want to stay the average person doing the same thing. ${persona.desire}`;
  }

  if (move.prevented) {
    state.secondVoiceOut = state.difficulty === "warmup" || state.isolateHits >= 0;
    return persona.fear;
  }

  if (move.future && persona.type !== "4") {
    state.futurePaced = true;
    state.certainty = clamp(state.certainty + 8);
    return persona.desire;
  }

  if (move.future && persona.type === "4") {
    state.irritation = clamp(state.irritation + resist.punish);
    return "I already know what I want. Don't walk me through a dream. What's the decision?";
  }

  if (move.reality) {
    state.realityChecked = true;
    state.certainty = clamp(state.certainty + 10);
    return `If nothing changes, ${persona.pain} And no, I am not okay with that.`;
  }

  if (move.responsibility) {
    state.commitments = Math.min(3, state.commitments + 1);
    state.certainty = clamp(state.certainty + 10);
    state.phase = "commitment";
    return state.commitments >= 2
      ? "It is my responsibility. Yes, I am ready to hold that."
      : "It is my responsibility, I think.";
  }

  if (move.isolate) {
    state.isolateHits += 1;
    const needed = resist.loops;
    if (state.isolateHits >= needed || state.difficulty === "warmup") {
      state.secondVoiceOut = true;
      return `If I am honest, ${persona.secondVoice}`;
    }
    return "It's a few things. Money, timing, I need to be sure.";
  }

  if (move.reframe && state.secondVoiceOut) {
    state.reframeLanded = true;
    state.certainty = clamp(state.certainty + resist.openGain + 6);
    return "When you put it like that... the person who decides is the one who moves. I don't want to be the one still thinking in six months.";
  }

  if (move.priceDirect || (move.pitch && state.commitments >= 2)) {
    state.pitched = true;
    state.priceNamed = true;
    state.phase = "decision";
    if (persona.type === "4") return "Okay. That's the number. I'm listening.";
    return raiseObjection(state, persona);
  }

  if (move.decision && state.certainty >= (state.difficulty === "boss" ? 72 : 58) && state.secondVoiceOut) {
    state.outcome = "yes";
    state.phase = "closed";
    return "Yes. I want to do this. What do I need to do right now?";
  }

  if (move.decision && state.certainty < 50) {
    return raiseObjection(state, persona);
  }

  if (move.slots && state.callType === "setting" && state.priorityScore !== null && state.priorityScore >= 6) {
    state.outcome = "yes";
    state.phase = "closed";
    return "Friday at 11 works. I'll be there.";
  }

  if (move.disqualify) {
    state.outcome = "no";
    return "What changed... no, you're right to call it. If I am not treating this as a priority, a closer call wastes both of us.";
  }

  if (move.closed) {
    state.openness = clamp(state.openness - 4);
    return persona.type === "B" ? "Yes." : "Maybe. Depends.";
  }

  if (move.open) {
    state.openness = clamp(state.openness + 6);
    if (state.phase === "discovery") {
      state.phase = "pain";
      return persona.tried;
    }
    return persona.pain;
  }

  if (persona.type === "4" && state.turns >= 3 && !move.priceDirect) {
    state.irritation = clamp(state.irritation + 8);
    if (state.irritation > 70) {
      state.outcome = "no";
      return "This is going in circles. I don't think this is for me.";
    }
    return "You're talking a lot. Ask the real question.";
  }

  if (state.turns >= (state.difficulty === "boss" ? 8 : 10) && state.certainty < 45) {
    return raiseObjection(state, persona);
  }

  return persona.type === "B"
    ? "Hmm. Can you ask that another way?"
    : "Okay. What else do you want to know?";
}

export function advanceMock(state: MockState, repText: string): { state: MockState; reply: string; whisper: string } {
  const persona = getPersona(state.personaId);
  if (!persona) throw new Error("Unknown prospect");
  const clean = repText.replace(/\s+/g, " ").trim().slice(0, 1200);
  const next: MockState = {
    ...state,
    objectionsRaised: [...state.objectionsRaised],
    history: [...state.history, { role: "rep", text: clean }],
  };
  const move = classify(clean);
  const reply = sanitizeCoachText(prospectReply(next, persona, move, clean));
  next.history.push({ role: "prospect", text: reply });
  return { state: next, reply, whisper: sanitizeCoachText(whisperFor(next)) };
}
