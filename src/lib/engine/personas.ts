import type { CallType, Difficulty, PersonaPublic, ProspectType } from "./types";

export type Persona = PersonaPublic & {
  openers: Record<CallType, string>;
  pain: string;
  tried: string;
  desire: string;
  fear: string;
  secondVoice: string;
  priceLine: string;
};

export const PERSONAS: Persona[] = [
  {
    id: "priya",
    name: "Priya Nair",
    age: 31,
    city: "Pune",
    role: "Career coach, early stage",
    type: "B",
    typeLabel: "Type B — Needs Questions",
    summary: "Left HR eight months ago. About ₹40–60K a month, ₹15K ticket, referrals only. Short answers until you earn specifics.",
    objections: ["Send me the details", "Let me think about it"],
    difficultyHint: "Warms up only if you probe past 'it's okay'.",
    openers: {
      setting: "Hi... yeah I can talk. It's okay. I just need more clients.",
      closing: "Hello. So... what is this call about exactly? I just need more clients.",
    },
    pain: "Clients come from referrals and then it goes quiet for weeks. I feel behind friends who stayed in corporate.",
    tried: "I posted on Instagram and asked old colleagues. Nothing consistent.",
    desire: "A steady 8 to 10 clients a month without chasing people.",
    fear: "What if I spend and still stay stuck.",
    secondVoice: "I am scared I left a stable job for nothing.",
    priceLine: "Can you just send the details? I need to think.",
  },
  {
    id: "madhurima",
    name: "Madhurima Sen",
    age: 38,
    city: "Kolkata",
    role: "Economics tutor with three business ideas",
    type: "C",
    typeLabel: "Type C — Fearful / Skeptical",
    summary: "Tried two agencies. One took three months and said it would take time to optimise. Hesitant about another fee plus ad spend.",
    objections: ["I tried agencies before", "Ads on top of the fee?", "I need to check my finances"],
    difficultyHint: "More proof makes her more careful. Label the fear.",
    openers: {
      setting: "Hi. I should be honest, I have tried this before and it did not really work. I am not sure I am ready again.",
      closing: "Hello. Before we start, I have been burned by agencies. I need to understand if this is actually different.",
    },
    pain: "I cannot pick one offer, and every time I spend, I feel guilty afterwards.",
    tried: "Two agencies. One ran ads for three months and said optimisation takes time. Nothing stuck.",
    desire: "One clear offer and a way to get clients without feeling foolish again.",
    fear: "What if this does not work for me specifically.",
    secondVoice: "I don't trust myself to choose right this time.",
    priceLine: "On top of the fee I have to spend on ads? I need to check my finances.",
  },
  {
    id: "arjun",
    name: "Arjun Mehta",
    age: 45,
    city: "Mumbai",
    role: "Mindset coach for traders",
    type: "A",
    typeLabel: "Type A — Over-Excited",
    summary: "Trained 25 people, about ₹2L a month. Strong subject matter, weak funnel. Agrees fast, vague on what he has tried.",
    objections: ["I already know sales basics", "I'll start next month after this batch"],
    difficultyHint: "If you match his energy and give him time, he cools off.",
    openers: {
      setting: "Hey! This is exactly what I need. Definitely. Let's just get me on the next call.",
      closing: "Absolutely, this is exactly what I need. I already know sales basics, I just need the system. When can we start?",
    },
    pain: "I can teach mindset. I cannot turn attention into paid clients on repeat.",
    tried: "A couple of courses. I know the basics. Honestly I have not installed a sales process.",
    desire: "A predictable ₹5L month without living on launches.",
    fear: "If I slow down and look at my history, I start things and don't finish them.",
    secondVoice: "I get excited, then the batch ends and I go back to old habits.",
    priceLine: "I'll start next month after my current batch. Just hold the seat.",
  },
  {
    id: "raghav",
    name: "Raghav Iyer",
    age: 42,
    city: "Bangalore",
    role: "Parenting coach, family practice",
    type: "C",
    typeLabel: "Type C — Fearful / Skeptical",
    summary: "Ten years offline, online since 2020. Ticket ₹50K–₹1L. Warm, but keeps pointing to his wife, who started the programme.",
    objections: ["I need to talk to my wife", "We worked with agencies before", "Send me a proposal"],
    difficultyHint: "Do not let the decision leave the room.",
    openers: {
      setting: "Hi. I am interested, but my wife started this programme, so I usually discuss these things with her.",
      closing: "Hello. We have spoken to agencies before. I need to talk to my wife before anything, she started this with me.",
    },
    pain: "We get inquiries, then families go quiet. Online still feels unstable after ten offline years.",
    tried: "Several agencies. Proposals, retainers, then silence.",
    desire: "A steady flow of serious parents without me chasing every lead.",
    fear: "Making a wrong call with family money.",
    secondVoice: "I don't want to come home and have her ask if I was sure.",
    priceLine: "Send me a proposal. I need to discuss with my wife.",
  },
  {
    id: "vikrant",
    name: "Vikrant Shah",
    age: 41,
    city: "Delhi",
    role: "Founder, performance marketing agency",
    type: "4",
    typeLabel: "Type 4 — Direct / No-BS",
    summary: "About ₹3–4L a month. Comparing three providers. Asks price early, interrupts, respects authority, punishes neediness.",
    objections: ["Too expensive", "Your competitor is cheaper", "Give me a discount or EMI"],
    difficultyHint: "Over-explaining reads as low confidence. Name terms, then silence.",
    openers: {
      setting: "Yeah. Bottom line, what is this and how much. I have another call.",
      closing: "Let's skip the story. What's the price? I am comparing three people.",
    },
    pain: "My closers discount to win. Margin is leaking and I am the one still on sales calls.",
    tried: "Hired a sales trainer. Team liked the workshop. Nothing changed on live calls.",
    desire: "A closer who holds price without me sitting on every call.",
    fear: "Paying premium and still watching the team fold on price.",
    secondVoice: "If you need my yes, you are just another vendor.",
    priceLine: "Too expensive. Your competitor is cheaper. Give me a discount or EMI.",
  },
  {
    id: "kavita",
    name: "Dr. Kavita Rao",
    age: 52,
    city: "Hyderabad",
    role: "Senior doctor building a coaching offer",
    type: "4",
    typeLabel: "Type 4 — Direct / No-BS",
    summary: "High income, low patience. Booked the call and still says she does not really have a problem. Tests credentials.",
    objections: ["Why should I trust you?", "I can figure this out myself", "My time is limited", "I'll think about it"],
    difficultyHint: "Doctor-to-doctor frame. Willing to disqualify. Fear sits under the status.",
    openers: {
      setting: "I don't really have a problem. I booked because someone sent the link. Why should I trust you?",
      closing: "I have limited time. I already know how to build a practice. Why should I trust you with this?",
    },
    pain: "The clinic runs. The personal brand does not convert the way my reputation should.",
    tried: "A content freelancer and a lot of reading. I can figure the rest out.",
    desire: "A serious offer that matches the authority I already have in the clinic.",
    fear: "What if this does not work for someone like me.",
    secondVoice: "I hate being sold to, and I hate looking like I need help.",
    priceLine: "I'll think about it. My time is limited. I can figure this out myself.",
  },
];

export function getPersona(id: string): Persona | undefined {
  return PERSONAS.find((persona) => persona.id === id);
}

export function publicPersonas(): PersonaPublic[] {
  return PERSONAS.map((persona) => ({
    id: persona.id,
    name: persona.name,
    age: persona.age,
    city: persona.city,
    role: persona.role,
    type: persona.type,
    typeLabel: persona.typeLabel,
    summary: persona.summary,
    objections: persona.objections,
    difficultyHint: persona.difficultyHint,
  }));
}

export function resistance(difficulty: Difficulty): { openGain: number; punish: number; loops: number } {
  if (difficulty === "warmup") return { openGain: 18, punish: 6, loops: 1 };
  if (difficulty === "boss") return { openGain: 8, punish: 16, loops: 3 };
  return { openGain: 12, punish: 10, loops: 2 };
}

export function typeMoveHint(type: ProspectType): string {
  if (type === "A") return "Challenge the excitement. Do not mirror it.";
  if (type === "B") return "The short answer is not the real answer. Ask what they mean, specifically.";
  if (type === "C") return "Label the fear. Do not stack proof.";
  return "Stop talking. Ask less. Hold silence after the number.";
}
