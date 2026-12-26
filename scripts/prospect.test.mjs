import assert from "node:assert/strict";
import test from "node:test";
import { advanceMock, createMockState, hydrateState, repeatsEarlierLine } from "../src/lib/engine/mock.ts";
import { publicPersonas } from "../src/lib/engine/personas.ts";

const CLOSING = [
  "Hi, good evening. How are you doing today?",
  "I've gone through the notes from your last call with my colleague, so you don't have to repeat everything. Is that okay?",
  "I want to understand the problem properly. At the end you decide whether to move forward or not. Sound fair?",
  "So what made you take this call now?",
  "What have you tried so far to solve this?",
  "What is not working in that?",
  "What impact is that having on your income?",
  "How does that make you feel, honestly?",
  "What has prevented you from fixing this earlier?",
  "If this was solved, what would life look like?",
  "Why is that important to you?",
  "And if nothing changes for the next 12 months?",
  "Whose responsibility is it to change this?",
  "So based on what you told me, we work with you for twelve weeks, we build your system and we train you on the calls every week.",
  "Do you think this would help you?",
  "The investment is 1,49,999 rupees for the full programme.",
];
const HANDLE = [
  "Is it really about that, or is there something else behind it?",
  "That's fair. This time somebody sits with you every week until it works, and you can see each step yourself.",
  "Shall we get started today?",
];

function call(personaId, lines, callType = "closing", difficulty = "real") {
  let { state, opening } = createMockState({ sessionId: "t", personaId, callType, difficulty });
  const said = [opening];
  for (const line of lines) {
    const result = advanceMock(state, line);
    state = result.state;
    said.push(result.reply);
  }
  return { state, said };
}

for (const { id } of publicPersonas()) {
  test(`${id}: a well run closing call reaches a yes, with no line said twice`, () => {
    const { state, said } = call(id, [...CLOSING, ...HANDLE, ...HANDLE, ...HANDLE]);
    assert.equal(state.outcome, "yes", said.join("\n"));
    const decided = said.length;
    assert.equal(new Set(said).size, decided, said.join("\n"));
  });

  test(`${id}: asking the same thing over and over ends the call instead of looping`, () => {
    const { state, said } = call(id, Array(24).fill("What is your biggest problem?"));
    assert.equal(state.outcome, "no");
    const beforeEnd = said.slice(0, said.findIndex((line) => line.includes("going around in circles")) + 1);
    assert.ok(beforeEnd.length > 4);
    assert.equal(new Set(beforeEnd).size, beforeEnd.length, beforeEnd.join("\n"));
  });
}

test("pitching before asking anything is called out and does not close", () => {
  const { state, said } = call("arjun", [
    "Hi, we have a great programme for you where we build your whole system and run your ads for you every single week.",
    "The price is 1,49,999 rupees.",
    "So shall we start?",
  ]);
  assert.match(said[1], /haven't really asked|anyone's problem/);
  assert.notEqual(state.outcome, "yes");
});

test("letting them go and think ends without a decision", () => {
  const { state } = call("priya", [...CLOSING, "No problem, take your time and let me know."]);
  assert.equal(state.outcome, "think");
});

test("a setting call ends with a booked slot", () => {
  const { state } = call("priya", [...CLOSING.slice(0, 1), ...CLOSING.slice(3, 9), "Does Thursday at 5 pm or Friday at 6 pm work better?"], "setting");
  assert.equal(state.outcome, "yes");
});

test("a session saved by the old version can continue", () => {
  const state = hydrateState({ personaId: "priya", callType: "closing", difficulty: "real", history: [{ role: "prospect", text: "Hello" }] });
  assert.ok(advanceMock(state, "What made you book this call?").reply.length > 0);
});

test("near-identical lines count as repeats, short reactions do not", () => {
  const said = ["I gave myself till March, if it isn't steady I'll apply for jobs.", "Yes."];
  assert.ok(repeatsEarlierLine("I gave myself till March. If it isn't steady, I'll apply for jobs!", said));
  assert.ok(!repeatsEarlierLine("Yes.", said));
});

test("the review doesn't blame the rep for questions they asked", async () => {
  const { analyzeCall, transcriptFromTurns } = await import("../src/lib/engine/analyze.ts");
  const { state } = call("priya", [...CLOSING, ...HANDLE, ...HANDLE, "Great, I'll send the payment link right now."]);
  const review = analyzeCall({ transcript: transcriptFromTurns(state.history), callType: "closing" });
  const notes = review.stages.map((stage) => stage.note).join(" ");
  assert.doesNotMatch(notes, /never asked/);
  assert.deepEqual(review.criticalFails, []);
  assert.equal(new Set(review.actions.map((action) => action.drill)).size, review.actions.length);
});
