/**
 * Barge-in rules. The page uses these so a new utterance cancels speech
 * and the old reply is not started again.
 */

export const SPEECH_RMS_THRESHOLD = 0.08;

export function createBargeState() {
  return { phase: "idle", discarded: false };
}

export function onSpeakStart(state) {
  state.phase = "speaking";
  state.discarded = false;
  return state;
}

export function onUserSpeech(state) {
  if (state.phase !== "speaking") return { cancelTts: false, discardReply: false };
  state.phase = "capturing";
  state.discarded = true;
  return { cancelTts: true, discardReply: true };
}

export function onSpeakEnd(state) {
  const discarded = state.discarded;
  state.phase = discarded ? "capturing" : "idle";
  return { resumeReply: false, discarded };
}

export function energyLooksLikeSpeech(samples, threshold = SPEECH_RMS_THRESHOLD) {
  if (!samples || !samples.length) return false;
  let sum = 0;
  for (let i = 0; i < samples.length; i++) {
    const value = samples[i];
    sum += value * value;
  }
  return Math.sqrt(sum / samples.length) >= threshold;
}
