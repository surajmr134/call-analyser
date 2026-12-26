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
  type: ProspectType;
  typeLabel: string;
  summary: string;
  objections: string[];
  difficultyHint: string;
};

export type MockMessage = {
  role: "rep" | "prospect";
  text: string;
};

export type MockState = {
  sessionId: string;
  personaId: string;
  callType: CallType;
  difficulty: Difficulty;
  niche: string;
  phase: string;
  openness: number;
  certainty: number;
  irritation: number;
  frameHeld: boolean;
  priorityScore: number | null;
  identityDeclared: boolean;
  painLayer: number;
  futurePaced: boolean;
  realityChecked: boolean;
  commitments: number;
  pitched: boolean;
  priceNamed: boolean;
  objectionsRaised: string[];
  isolateHits: number;
  secondVoiceOut: boolean;
  reframeLanded: boolean;
  coolingOff: boolean;
  outcome: "open" | "yes" | "no" | "think";
  turns: number;
  history: MockMessage[];
};
