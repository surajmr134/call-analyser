import assert from "node:assert/strict";
import test from "node:test";
import { createTurnLock, mergeSpeechResults, shouldSendAfterSilence } from "../src/lib/speech-turn.ts";

test("interim fragments never become a sendable final turn", () => {
  const first = mergeSpeechResults([{ 0: { transcript: "Yeah so this call" }, isFinal: false }]);
  assert.equal(first.display, "Yeah so this call");
  assert.equal(first.finalText, "");
  assert.equal(first.sawFinal, false);
  assert.equal(
    shouldSendAfterSilence({
      listening: true,
      sending: false,
      sawFinal: first.sawFinal,
      text: first.display,
      silentMs: 5000,
    }),
    false,
  );
});

test("growing Chrome results rebuild one transcript instead of appending duplicates", () => {
  const grown = mergeSpeechResults([
    { 0: { transcript: "Yeah so this call" }, isFinal: true },
    { 0: { transcript: "Yeah so this call is" }, isFinal: false },
  ]);
  assert.equal(grown.finalText, "Yeah so this call");
  assert.equal(grown.display, "Yeah so this call is");

  const replayed = mergeSpeechResults([
    { 0: { transcript: "Yeah so this call" }, isFinal: true },
    { 0: { transcript: "Yeah so this call is essential" }, isFinal: true },
  ]);
  assert.equal(replayed.finalText, "Yeah so this call is essential");
  assert.equal(replayed.display, "Yeah so this call is essential");

  const duplicate = mergeSpeechResults([
    { 0: { transcript: "Yeah so this call is" }, isFinal: true },
    { 0: { transcript: "Yeah so this call is" }, isFinal: true },
  ]);
  assert.equal(duplicate.display, "Yeah so this call is");
});

test("partial interim events never authorize a send", () => {
  const events = [
    [{ 0: { transcript: "Yeah so this call" }, isFinal: false }],
    [{ 0: { transcript: "Yeah so this call is" }, isFinal: false }],
    [{ 0: { transcript: "Yeah so this call is ess" }, isFinal: false }],
    [{ 0: { transcript: "Yeah so this call is essent" }, isFinal: false }],
  ];
  const sends = [];
  for (const results of events) {
    const snapshot = mergeSpeechResults(results);
    if (
      shouldSendAfterSilence({
        listening: true,
        sending: false,
        sawFinal: snapshot.sawFinal,
        text: snapshot.display,
        silentMs: 4000,
      })
    ) {
      sends.push(snapshot.display);
    }
  }
  assert.deepEqual(sends, []);
});

test("silence send waits for a final result and the debounce window", () => {
  assert.equal(
    shouldSendAfterSilence({
      listening: true,
      sending: false,
      sawFinal: true,
      text: "Yeah so this call is essential",
      silentMs: 1200,
    }),
    false,
  );
  assert.equal(
    shouldSendAfterSilence({
      listening: true,
      sending: false,
      sawFinal: true,
      text: "Yeah so this call is essential",
      silentMs: 1900,
    }),
    true,
  );
});

test("turn lock allows only one in-flight send", () => {
  const lock = createTurnLock();
  const first = lock.begin();
  const second = lock.begin();
  assert.equal(typeof first, "number");
  assert.equal(second, null);
  assert.equal(lock.busy, true);
  lock.end(first);
  const third = lock.begin();
  assert.equal(typeof third, "number");
  assert.equal(lock.isCurrent(first), false);
  lock.end(third);
});
