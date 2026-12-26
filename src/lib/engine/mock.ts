import { getPersona, type Objection, type Persona, type Topic } from "./personas.ts";
import { sanitizeCoachText, sanitizeProspectText } from "./sanitize.ts";
import type { CallType, Difficulty, MockState, ObjectionKind } from "./types.ts";
import { LINES } from "./voice.ts";

/**
 * The prospect, without a live model.
 *
 * It listens for what the rep opened, answers from the persona's own life, and never says a line twice.
 * The same tracking also feeds the live model and the coach hints.
 */

const TOPICS: Array<[Topic, RegExp]> = [
  ["responsibility", /whose responsibility|who('s| is) responsible|your responsibility|ready to hold|accountab|up to (you|whom)|who has to (fix|change)/],
  ["nothing", /nothing changes|(keep|continue|carry on|go on) (doing|like|with|the same)|stays? the same|(6|six|12|twelve) months (from|down|later)|okay with (that|this)|a year from now|don'?t (fix|solve|change)/],
  ["fear", /it (seems|sounds|feels) like|part of you|worried|afraid|scared|what'?s (actually |really )?different this time|last time you|holding you back|fear|hesita/],
  ["believe", /do you (think|feel|believe) (this|that|it)|probability|would (this|that) (help|work)|how confident|do you see (this|yourself|it)|what do you (think|feel)\b|how does (that|this|it) (sound|feel|look)|makes? sense/],
  ["priority", /scale of|(1|one) to (10|ten)|priorit|how (important|urgent|serious)|why not a? ?(3|three|4|four)|out of (10|ten)/],
  ["prevented", /prevent|stopped you|stopping you|why (haven'?t|didn'?t|not) you|(before|earlier|sooner)\?|what kept you|came in the way/],
  ["goalWhy", /why (is|does) (that|this|it) (important|matter)|what would that (do|mean|give|change)|mean (to|for) you|personally|version of you|important to you/],
  ["goal", /goal|where do you want|want to (be|reach|get|achieve)|looking to|ideal|dream|target|fast.?forward|if (this|it|that) (was|were|is|got) (actually )?(solved|fixed|sorted)|look like|like to (see|achieve|be)|how much do you want/],
  ["feel", /how (do|does|did|is) (that|this|it|you) (make you )?feel|making you feel|feel(ing)? about|on a personal level|emotional|honestly,? how|how has (that|this|it) been/],
  ["impact", /impact|affect|cost(ing|s)? you|losing|how much (are|is|do) you los|consequence|what (does|did) (that|this|it) (do|lead)|effect|hurting|because of (this|that)/],
  ["tried", /tried|have you (done|used|worked)|in the past|before this|other (coach|course|agenc|program|vendor)|(worked|spoken) with|currently doing|doing (right now|currently|about it)|solve this|happened (last time|with (the|that|your))/],
  ["notWorking", /not working|isn'?t working|problem|challenge|struggl|issue|bottleneck|biggest|difficult|going wrong|pain|frustrat|where (are|is) (you|it) (stuck|break)|stuck|specific example|tell me more|what do you mean|go deeper|elaborate|for example/],
  ["whyNow", /why now|what made you|what brought you|why did you (book|fill|reach|take|decide)|reason (you|for|behind)|what('s| has| is) (changed|shifted)|what happened (that|recently)|book(ed)? (this|the|a) call/],
  ["decisionMaker", /(wife|husband|partner|spouse|family|anyone else|someone else|who else).*(decision|decide|involved|discuss|speak|okay|part)|decision.?mak|decide (together|alone|on your own)|your own (call|decision)/],
  ["timeline", /how soon|when (do|would|can|could|should) you|timeline|hours? (a|per|every) (day|week)|time can you|how much time|start (when|date)|by when/],
  ["leads", /leads?\b|enquir|inquir|where do (your )?(clients|students|customers|patients)|get (your )?(clients|students|customers)|marketing|instagram|youtube|referral|come from|ads\b/],
  ["business", /what (do you|exactly do you) do|your (business|work|practice|clinic|agency|offer|programme|program)|how many (clients|students|people|deals|families)|revenue|income|(making|earn)|charge|per month|about yourself|about you\b|walk me through|run me through|current(ly)? (situation|at|doing)/],
  ["recap", /(last|previous|earlier) (call|conversation|time we)|my colleague|(told|shared with|mentioned to|spoke (to|with)) (us|my|our|me)|i (understand|see|have it|hear) (that )?you|gone through|notes|as per|correct me|is that (right|correct|fair)|did i get that/],
  ["frame", /sound fair|fair enough\?|deal\?|does that work|(is|are) (that|you) (okay|fine|good|cool)( with)?|move forward or not|problem worth solving|purpose of (this|the|today)|agenda|what i want to do (here|today)/],
  ["hello", /how are you|how('s| is) (it going|your day|everything)|how have you been|hope you|nice to (meet|speak)|good (morning|afternoon|evening)|can you hear|am i audible/],
];

const RE = {
  price: /₹|\brs\.?\b|rupees?|\blakhs?\b|\blacs?\b|\binr\b|\b\d{2,3},\d{3}\b|\b\d{5,}\b|\b\d{2,3} ?k\b|thousand|the (investment|fee|price|cost) (is|will be|would be|comes)/,
  discount: /discount|special (price|offer)|(reduce|lower|drop|cut) (the |my |our )?(price|fee|cost|it)|waive|for you,? i can|\d+ ?% off|best price/,
  accept: /take your time|no (problem|worries|issues?)[,.! ]|(i'?ll|i will|we'?ll|will) (follow.?up|call you (back|later|tomorrow|next)|send (you|it|the|over)|check back|wait)|let me know|think about it and|get back to me|no pressure/,
  close: /(shall|should|can|do) (we|i) (start|begin|go ahead|get (you )?started|book|proceed|move (forward|ahead)|lock|send (you )?the (payment )?link|enrol|onboard)|ready to (start|begin|go|move|do|commit|join)|would you like to (do|start|go|join|move|proceed)|want to (go ahead|start|join|do this|move forward)|get started|are you in\b|let'?s (do it|start|begin|get you)|how would you like to pay|(card|upi|bank transfer)/,
  isolate: /what (specifically|exactly|part|is it|about it|else|would you)|is it (the|that|more|about|because|really)|unlimited money|if money|apart from|other than|anything else|tell me more|help me understand|when you say|be honest|really about|what'?s (really|actually|going|on your mind|making|holding)|which part|two (very )?different|what makes you|why do you|why('s| is) that/,
  budget: /(what('s| is)|do you have a|have a) (your )?budget|can you afford|how much can you (pay|spend|invest)/,
  slot: /(monday|tuesday|wednesday|thursday|friday|saturday|sunday|tomorrow)|\d ?(am|pm|o'?clock)|which (time|slot|day)|works? (better|best) for you/,
  offerTalk: /\b(we|our|i)('ll| will|'re going to| help| work| build| give| do| have| teach| train| take| start)\b|program|programme|mentorship|system|framework|process|sessions?|weeks?|modules?/,
  filler: /^(okay|ok|right|got it|hmm+|haan|yes|yeah|sure|great|perfect|nice|alright|i see|understood|makes sense|fair|good|awesome|cool|wow|oh|achha|theek hai|thank you|thanks)[\s,.!]*$/,
  sorry: /sorry|apolog/,
  bye: /\b(bye|good ?night|talk soon|see you|take care|have a (good|great|nice))\b/,
};

const SHARED = {
  ack: [
    "Right.",
    "Hmm, okay. I'm listening.",
    "Yes, that's true.",
    "Okay, go on.",
    "I follow you.",
    "Mm-hmm.",
  ],
  unsure: [
    "Sorry, how do you mean?",
    "I'm not sure I followed that. Could you put it another way?",
    "I didn't quite get the question.",
  ],
  again: [
    "I think I've told you most of that already.",
    "There isn't much more to say on that one, honestly.",
    "We've covered this, no?",
    "Same answer as before on that.",
  ],
  steer: [
    "So, given everything I've said, what would you suggest?",
    "Okay, you've heard my side. How would you actually fix it?",
    "I think you have the picture now. What happens next?",
    "Can we talk about what working together would look like?",
  ],
  askPrice: [
    "Okay. And what does it cost?",
    "Before I say anything, what's the investment?",
    "You haven't told me the price yet.",
  ],
  earlyPitch: [
    "Hold on. You haven't really asked me anything yet, and you're already telling me about the programme.",
    "That could be anyone's problem. What makes you think it fits mine?",
  ],
  earlyPrice: [
    "That's quick. We've barely spoken about my situation. Why would I pay that?",
    "Hmm. I heard the number, but I don't know yet what it solves for me.",
  ],
  settingPitch: [
    "Wait, are you selling me something right now? I thought this was only to understand my situation.",
    "I'd rather not get into programmes yet. I just wanted to see if this makes sense.",
  ],
  discount: [
    "So the first price wasn't the real one? Now I'm wondering what else can move.",
    "If it can drop that fast, I'm less sure about it, not more.",
    "I didn't ask you to cut it. I wanted to know if it works.",
  ],
  budget: [
    "I'd rather not talk budget before I know what I'm paying for.",
    "That depends on whether it solves my problem. Does it?",
  ],
  accept: ["Okay, thank you. I'll get back to you.", "Sure, thanks. Let me look at it and message you."],
  pushback: [
    "I hear you, but I'm still not fully there.",
    "Maybe. But that doesn't really answer what I said.",
    "Hmm. You're explaining it well, it's just not settling for me yet.",
    "I understand the logic. Something still doesn't feel right.",
  ],
  notYet: [
    "I'm not ready to say yes yet. I don't feel you've understood what's going on with me.",
    "It's a bit soon to decide. I still have questions in my head.",
    "Not yet, no. I'm not convinced this changes anything for me.",
  ],
  afterYes: [
    "Great. I'll look out for your message, then.",
    "Okay, got it. I'll do that right after this call.",
    "Perfect. Looking forward to it.",
    "Yes, that's clear. Thank you.",
  ],
  payment: ["UPI is easiest for me. Send me the link and I'll do it now.", "Yes, the link is fine. I'll do it while we're talking."],
  startDate: ["This week itself, if possible. Before I start overthinking.", "Evenings are better for me, after seven."],
  afterThink: [
    "Yes, yes. I'll message you, don't worry.",
    "I have to go now, but thank you.",
    "Sure. Bye for now.",
  ],
  afterNo: ["I've made up my mind. Thank you, though.", "No, it's a no from my side. All the best.", "I really have to go now."],
  bye: ["Thank you. Bye.", "Okay, bye. Take care.", "Thanks for your time. Bye."],
  slotYes: ["Yes, that works for me. I'll be there.", "Okay, book me for that. Please send it on WhatsApp as well."],
  slotNo: [
    "What would that next call be for? I'm not sure I need it.",
    "Let me see. I don't know yet if it's worth another call.",
  ],
  out: "I think we're going around in circles now, so let me stop here. Thank you for your time.",
};

const DISCOVERY: Topic[] = [
  "whyNow",
  "business",
  "leads",
  "tried",
  "notWorking",
  "impact",
  "feel",
  "prevented",
  "goal",
  "goalWhy",
  "nothing",
  "responsibility",
  "priority",
];

const WEIGHT: Partial<Record<Topic, number>> = {
  frame: 3,
  recap: 3,
  whyNow: 5,
  tried: 4,
  notWorking: 5,
  impact: 7,
  feel: 7,
  prevented: 5,
  goal: 5,
  goalWhy: 6,
  nothing: 8,
  responsibility: 8,
  priority: 4,
  believe: 4,
  fear: 6,
  offer: 7,
};

/** Certainty needed before a yes, and how many good answers an objection takes. */
const LEVEL: Record<Difficulty, { yesAt: number; pushes: number; objections: number }> = {
  warmup: { yesAt: 34, pushes: 0, objections: 1 },
  real: { yesAt: 50, pushes: 0, objections: 2 },
  boss: { yesAt: 64, pushes: 1, objections: 3 },
};

function clamp(value: number): number {
  return Math.max(0, Math.min(100, Math.round(value)));
}

function wordsOf(text: string): string[] {
  return text.toLowerCase().replace(/[^a-z0-9₹ ]+/g, " ").split(/\s+/).filter(Boolean);
}

/** True when a line is close enough to an earlier one that a person would notice the repeat. */
export function repeatsEarlierLine(line: string, said: string[]): boolean {
  const next = wordsOf(line);
  if (next.length === 0) return false;
  const joined = next.join(" ");
  const nextSet = new Set(next);
  return said.some((earlier) => {
    const words = wordsOf(earlier);
    if (words.join(" ") === joined) return next.length > 3;
    if (next.length < 6 || words.length < 6) return false;
    const shared = [...new Set(words)].filter((word) => nextSet.has(word)).length;
    return shared / Math.min(nextSet.size, new Set(words).size) >= 0.8;
  });
}

function pick(state: MockState, lines: string[]): string | null {
  return lines.find((line) => !state.said.includes(line)) ?? null;
}

function questionsIn(text: string): string[] {
  return (text.match(/[^.?!]+\?/g) ?? []).map((item) => item.trim());
}

/** What the rep opened. The last question counts first, because that is the one a person answers. */
export function topicsIn(text: string): Topic[] {
  const lower = text.toLowerCase().replace(/’/g, "'");
  const questions = questionsIn(lower);
  const found: Topic[] = [];
  for (const part of [...questions.reverse(), lower]) {
    for (const [topic, pattern] of TOPICS) {
      if (pattern.test(part) && !found.includes(topic)) found.push(topic);
    }
  }
  return found;
}

/** Older live sessions were saved in a different shape. This makes them safe to continue. */
export function hydrateState(raw: Partial<MockState> & Pick<MockState, "personaId" | "callType" | "difficulty">): MockState {
  const history = raw.history ?? [];
  return {
    sessionId: raw.sessionId ?? "",
    personaId: raw.personaId,
    callType: raw.callType,
    difficulty: raw.difficulty,
    niche: raw.niche ?? "",
    phase: raw.phase ?? "frame",
    certainty: raw.certainty ?? 10,
    frameHeld: raw.frameHeld ?? false,
    covered: raw.covered ?? [],
    said: raw.said ?? history.filter((item) => item.role === "prospect").map((item) => item.text),
    pitched: raw.pitched ?? false,
    priceNamed: raw.priceNamed ?? false,
    objection: raw.objection ?? null,
    resolved: raw.resolved ?? [],
    outcome: raw.outcome ?? "open",
    turns: raw.turns ?? 0,
    history,
  };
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
  const openers = persona.openers[input.callType];
  const opening = openers[Math.floor(Math.random() * openers.length)];
  const state = hydrateState({
    sessionId: input.sessionId,
    personaId: persona.id,
    callType: input.callType,
    difficulty: input.difficulty,
    niche: input.niche?.trim() ?? "",
    history: [{ role: "prospect", text: opening }],
  });
  return { state, opening };
}

function cover(state: MockState, topic: Topic): void {
  if (state.covered.includes(topic)) return;
  state.covered.push(topic);
  state.certainty = clamp(state.certainty + (WEIGHT[topic] ?? 2));
}

export function discoveryDepth(state: MockState): number {
  return DISCOVERY.filter((topic) => state.covered.includes(topic)).length;
}

function openObjection(state: MockState, persona: Persona): Objection | null {
  const limit = LEVEL[state.difficulty].objections;
  if (state.resolved.length >= limit) return null;
  return persona.objections.find((item) => !state.resolved.includes(item.id)) ?? null;
}

function raise(state: MockState, objection: Objection): string {
  state.objection = { id: objection.id, kind: objection.kind, stage: "raised", pushes: 0 };
  state.phase = "objection";
  return objection.raise;
}

function decide(state: MockState, outcome: MockState["outcome"], line: string): string {
  state.outcome = outcome;
  state.phase = "decided";
  return line;
}

function answerTopic(state: MockState, persona: Persona, topics: Topic[]): string | null {
  const useful = topics.filter((topic) => topic !== "price" && topic !== "offer");
  for (const topic of useful) {
    const line = pick(state, persona.lines[topic]);
    if (!line) continue;
    cover(state, topic);
    if (topic === "frame") state.frameHeld = true;
    if (DISCOVERY.includes(topic)) state.phase = "discovery";
    return line;
  }
  return null;
}

/** They were asked something already answered. A real person says so, once, and moves the call on. */
function moveOn(state: MockState, persona: Persona): string {
  const again = pick(state, SHARED.again);
  const steer = pick(state, SHARED.steer);
  if (again && steer) return `${again} ${steer}`;
  return pick(state, persona.asks) ?? steer ?? decide(state, "no", SHARED.out);
}

function handleObjection(state: MockState, persona: Persona, text: string, words: number): string {
  const current = state.objection!;
  const objection = persona.objections.find((item) => item.id === current.id)!;
  if (RE.accept.test(text) && !text.includes("?")) {
    return decide(state, "think", pick(state, SHARED.accept) ?? SHARED.accept[0]);
  }
  if (current.stage === "raised" && (text.includes("?") || RE.isolate.test(text))) {
    current.stage = "isolated";
    state.certainty = clamp(state.certainty + 4);
    return objection.real;
  }
  const strong = words >= 9 || /what if|which (one|person)|cost of|guarantee|responsib|same (place|result)/.test(text);
  if (current.stage === "isolated" && strong && current.pushes >= LEVEL[state.difficulty].pushes) {
    state.resolved.push(objection.id);
    state.objection = null;
    state.phase = "decision";
    state.certainty = clamp(state.certainty + 10);
    return objection.eased;
  }
  current.pushes += 1;
  const push = pick(state, SHARED.pushback);
  if (!push || current.pushes > 4) {
    return decide(state, state.certainty >= 45 ? "think" : "no", state.certainty >= 45 ? "Let me think it over properly and come back to you. I don't want to decide like this." : persona.no);
  }
  return push;
}

function respond(state: MockState, persona: Persona, raw: string): string {
  const text = raw.toLowerCase().replace(/’/g, "'");
  const words = wordsOf(raw).length;
  const topics = topicsIn(raw);
  const asked = text.includes("?");
  const level = LEVEL[state.difficulty];
  const depth = discoveryDepth(state);

  if (state.outcome !== "open") {
    if (RE.bye.test(text)) return pick(state, SHARED.bye) ?? "Bye.";
    // A parked decision can still be rescued by asking what is behind it.
    if (state.outcome === "think" && asked) {
      const objection = openObjection(state, persona);
      if (objection) {
        state.outcome = "open";
        state.objection = { id: objection.id, kind: objection.kind, stage: "isolated", pushes: 0 };
        state.phase = "objection";
        return objection.real;
      }
    }
    if (state.outcome === "yes" && state.callType === "closing" && asked && /pay|upi|card|transfer|link/.test(text)) {
      const line = pick(state, SHARED.payment);
      if (line) return line;
    }
    if (state.outcome === "yes" && asked && /start|begin|first session|onboard|which day|what time/.test(text)) {
      const line = pick(state, SHARED.startDate);
      if (line) return line;
    }
    const pool = state.outcome === "yes" ? SHARED.afterYes : state.outcome === "no" ? SHARED.afterNo : SHARED.afterThink;
    return pick(state, pool) ?? pick(state, SHARED.bye) ?? "Bye.";
  }

  if (RE.discount.test(text)) {
    state.certainty = clamp(state.certainty - 14);
    if (RE.price.test(text)) state.priceNamed = true;
    const line = pick(state, SHARED.discount);
    if (line) return line;
  }

  if (state.objection) return handleObjection(state, persona, text, words);

  if (RE.budget.test(text)) {
    state.certainty = clamp(state.certainty - 4);
    const line = pick(state, SHARED.budget);
    if (line) return line;
  }

  const namesPrice = RE.price.test(text) && !/(you|your) (make|making|earn|charge|earning|charging|lose|losing|want)|target|goal|per client/.test(text);

  if (state.callType === "setting") {
    if (RE.slot.test(text) && (asked || /book|schedule|slot/.test(text))) {
      if (depth >= (state.difficulty === "warmup" ? 2 : 4)) {
        return decide(state, "yes", pick(state, SHARED.slotYes)!);
      }
      const line = pick(state, SHARED.slotNo);
      if (line) return line;
      return decide(state, "no", persona.no);
    }
    if (namesPrice || (!asked && words > 18 && RE.offerTalk.test(text) && !topics.includes("frame"))) {
      state.pitched = true;
      state.certainty = clamp(state.certainty - 8);
      const line = pick(state, SHARED.settingPitch);
      if (line) return line;
    }
  } else {
    if (namesPrice && !state.priceNamed) {
      if (depth < 4) {
        state.certainty = clamp(state.certainty - 10);
        const line = pick(state, SHARED.earlyPrice);
        if (line) return line;
      }
      state.priceNamed = true;
      state.pitched = true;
      state.phase = "decision";
      const reaction = pick(state, persona.lines.price) ?? "Okay.";
      const objection = openObjection(state, persona);
      return objection ? `${reaction} ${raise(state, objection)}` : reaction;
    }

    if (RE.close.test(text)) {
      if (!state.priceNamed) {
        const line = pick(state, SHARED.askPrice);
        if (line) return line;
      }
      const objection = openObjection(state, persona);
      if (objection) return raise(state, objection);
      if (state.certainty >= level.yesAt) return decide(state, "yes", persona.yes);
      const line = pick(state, SHARED.notYet);
      return line ?? decide(state, "no", persona.no);
    }

    if (!asked && words >= 14 && RE.offerTalk.test(text) && (depth >= 3 || !topics.some((topic) => topic === "frame" || topic === "recap"))) {
      if (depth < 3) {
        state.certainty = clamp(state.certainty - 6);
        const line = pick(state, SHARED.earlyPitch);
        if (line) return line;
      } else {
        state.pitched = true;
        state.phase = "offer";
        const line = pick(state, persona.lines.offer);
        if (line) {
          cover(state, "offer");
          return line;
        }
        const question = pick(state, persona.asks) ?? (state.priceNamed ? null : pick(state, SHARED.askPrice));
        if (question) return question;
      }
    }
  }

  if (RE.filler.test(text.trim())) {
    return pick(state, SHARED.ack) ?? pick(state, persona.asks) ?? moveOn(state, persona);
  }

  const answer = answerTopic(state, persona, topics);
  if (answer) return answer;
  if (topics.length > 0) return moveOn(state, persona);
  if (RE.bye.test(text)) return decide(state, "think", pick(state, SHARED.bye) ?? "Bye.");

  if (asked) {
    // Not a question we recognise. Ask once what they mean, then answer with what is on their mind.
    if (words > 3) {
      const open = DISCOVERY.filter((topic) => !state.covered.includes(topic));
      const line = answerTopic(state, persona, open);
      if (line) return line;
    }
    return pick(state, SHARED.unsure) ?? moveOn(state, persona);
  }

  if (words >= 12) {
    const line = pick(state, persona.asks);
    if (line) return line;
  }
  return pick(state, SHARED.ack) ?? moveOn(state, persona);
}

function objectionHint(kind: ObjectionKind, callType: CallType, stage: "raised" | "isolated"): string {
  if (stage === "isolated") return LINES.permission;
  if (callType === "setting") {
    if (kind === "partner") return LINES.setterPartner;
    if (kind === "think") return LINES.setterThink;
  }
  if (kind === "money") return LINES.moneyIsolate;
  if (kind === "partner") return LINES.partnerIsolate;
  if (kind === "time") return LINES.nextMonth;
  if (kind === "trust") return LINES.burned;
  if (kind === "diy") return LINES.diyTime;
  return LINES.thinkIsolate;
}

/** The next useful move, based on what the rep has not opened yet. */
export function whisperFor(state: MockState): string {
  const has = (topic: Topic) => state.covered.includes(topic);
  if (state.outcome === "yes") {
    return state.callType === "setting"
      ? "It's booked. Confirm the time, then end the call."
      : "That's a yes. Give the payment step, then stop selling.";
  }
  if (state.outcome === "no") return "That's a clear no. Thank them and end the call well.";
  if (state.outcome === "think") return "They're slipping away. Ask what they specifically want to think about.";
  if (state.objection) return objectionHint(state.objection.kind, state.callType, state.objection.stage);

  if (state.callType === "setting") {
    if (!state.frameHeld && state.turns < 4) return LINES.settingFrame;
    if (!has("whyNow")) return LINES.bookedWhy;
    if (!has("tried")) return LINES.currentlyDoing;
    if (!has("notWorking")) return LINES.notWorking;
    if (!has("priority")) return LINES.priority;
    if (!has("prevented")) return LINES.prevented;
    return LINES.twoSlots;
  }
  if (!state.frameHeld && state.turns < 4) return LINES.closingFrame;
  if (!has("notWorking")) return LINES.notWorking;
  if (!has("impact") && !has("feel")) return LINES.layer3;
  if (!has("prevented")) return LINES.prevented;
  if (!has("goal")) return LINES.future;
  if (!has("nothing")) return LINES.reality;
  if (!has("responsibility")) return LINES.responsibility;
  if (!state.pitched) return "You've earned the pitch. Tie your offer to three things they just told you.";
  if (!has("believe") && !state.priceNamed) return LINES.isolateBeforePrice;
  if (!state.priceNamed) return "Say the price in one sentence. Then stay silent.";
  return LINES.door;
}

export function hintFor(state: MockState): string {
  return sanitizeCoachText(whisperFor(state));
}

export function advanceMock(state: MockState, repText: string): { state: MockState; reply: string; whisper: string } {
  const persona = getPersona(state.personaId);
  if (!persona) throw new Error("Unknown prospect");
  const clean = repText.replace(/\s+/g, " ").trim();
  const next: MockState = {
    ...state,
    covered: [...state.covered],
    said: [...state.said],
    resolved: [...state.resolved],
    objection: state.objection ? { ...state.objection } : null,
    turns: state.turns + 1,
    history: [...state.history, { role: "rep", text: clean }],
  };
  const reply = sanitizeProspectText(respond(next, persona, clean));
  remember(next, persona, reply);
  next.history.push({ role: "prospect", text: reply });
  return { state: next, reply, whisper: hintFor(next) };
}

/** Replies can join two stored lines, so each stored line inside the reply is marked as used too. */
function remember(state: MockState, persona: Persona, reply: string): void {
  const stored = [
    ...Object.values(SHARED).flat(),
    ...Object.values(persona.lines).flat(),
    ...persona.asks,
  ];
  for (const line of stored) {
    if (reply.includes(line) && !state.said.includes(line)) state.said.push(line);
  }
  if (!state.said.includes(reply)) state.said.push(reply);
}
