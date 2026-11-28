import { createBargeState, onSpeakStart, onUserSpeech, onSpeakEnd, energyLooksLikeSpeech } from "./barge.js";

let passed = 0;
let failed = 0;
function assert(ok, label) {
  if (ok) { passed += 1; console.log("PASS " + label); }
  else { failed += 1; console.error("FAIL " + label); }
}

const state = createBargeState();
onSpeakStart(state);
const heard = onUserSpeech(state);
assert(heard.cancelTts === true && heard.discardReply === true, "speech during the reply cancels TTS and discards it");
const ended = onSpeakEnd(state);
assert(ended.resumeReply === false && ended.discarded === true, "the old reply is not resumed");
assert(onUserSpeech(createBargeState()).cancelTts === false, "noise while idle does not cancel");
assert(energyLooksLikeSpeech([0, 0, 0]) === false, "silence is not speech");
assert(energyLooksLikeSpeech([0.2, -0.2, 0.2]) === true, "a clear signal counts as speech");

console.log(passed + " passed, " + failed + " failed");
if (failed) process.exit(1);
