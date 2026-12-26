export type CallType = "setting" | "closing";
export type ProspectType = "A" | "B" | "C" | "4";
export type ProspectChoice = "auto" | ProspectType;
export type Difficulty = "warmup" | "real" | "boss";

export type StageScore = {
  key: string;
  label: string;
  score: number;
  max: number;
  note: string;
};

export type CallMoment = {
  quote: string;
  speaker: "rep" | "prospect" | "unknown";
  issue: string;
  rewrite: string;
  principle: string;
};

export type ObjectionFinding = {
  quote: string;
  kind: string;
  handled: string;
  c3Move: string;
  surajLine: string;
};

export type ActionStep = {
  title: string;
  detail: string;
  drill: string;
};

export type AuditResult = {
  engine: "c3-deterministic" | "llm";
  callType: CallType;
  niche: string;
  overallScore: number;
  band: string;
  verdict: string;
  prospectType: ProspectType;
  prospectLabel: string;
  prospectAdaptation: string;
  prospectSignals: string[];
  stages: StageScore[];
  moments: CallMoment[];
  objections: ObjectionFinding[];
  actions: ActionStep[];
  ending: "yes" | "no" | "open-loop" | "unclear";
  talkRatio: { rep: number; prospect: number };
  criticalFails: string[];
  signOff: string;
};

export type AnalyzeInput = {
  transcript: string;
  callType: CallType;
  niche?: string;
  prospectType?: ProspectChoice;
};

export type Turn = {
  speaker: "rep" | "prospect" | "unknown";
  text: string;
  raw: string;
};

export type PersonaPublic = {
  id: string;
  name: string;
  age: number;
  city: string;
  role: string;
  gender: "female" | "male";
  type: ProspectType;
  typeLabel: string;
  summary: string;
  settingCall: SettingCallNotes;
};

export type MockMessage = {
  role: "rep" | "prospect";
  text: string;
};

export type ObjectionKind = "think" | "money" | "partner" | "time" | "trust" | "diy";

export type SettingCallNotes = {
  when: string;
  learned: string[];
};

export type MockState = {
  sessionId: string;
  personaId: string;
  callType: CallType;
  difficulty: Difficulty;
  niche: string;
  phase: string;
  /** How sure the prospect is that this will work for them, 0 to 100. */
  certainty: number;
  frameHeld: boolean;
  /** Parts of the conversation the rep has already opened. */
  covered: string[];
  /** Every line the prospect has said, so none is ever said twice. */
  said: string[];
  pitched: boolean;
  priceNamed: boolean;
  objection: { id: string; kind: ObjectionKind; stage: "raised" | "isolated"; pushes: number } | null;
  resolved: string[];
  outcome: "open" | "yes" | "no" | "think";
  turns: number;
  history: MockMessage[];
};
