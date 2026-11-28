import { createBargeState, onSpeakStart, onUserSpeech, onSpeakEnd, energyLooksLikeSpeech } from "./barge.js";

const state = createBargeState();
let stream = null;
let audioContext = null;
let analyser = null;
let watching = false;
let frame = 0;
let sileroStarted = false;

async function ensureMic() {
  if (stream) return stream;
  stream = await navigator.mediaDevices.getUserMedia({
    audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
  });
  return stream;
}

function watchEnergy(onHit) {
  if (!audioContext) audioContext = new AudioContext();
  if (!analyser) {
    const source = audioContext.createMediaStreamSource(stream);
    analyser = audioContext.createAnalyser();
    analyser.fftSize = 512;
    source.connect(analyser);
  }
  const samples = new Float32Array(analyser.fftSize);
  const loop = () => {
    if (!watching) return;
    analyser.getFloatTimeDomainData(samples);
    if (energyLooksLikeSpeech(samples)) onHit();
    else frame = requestAnimationFrame(loop);
  };
  loop();
}

async function trySilero(onHit) {
  if (sileroStarted) return;
  sileroStarted = true;
  try {
    const mod = await import("https://cdn.jsdelivr.net/npm/@ricky0123/vad-web@0.0.24/+esm");
    const vad = await mod.MicVAD.new({
      getStream: async () => stream,
      onSpeechStart: onHit,
      baseAssetPath: "https://cdn.jsdelivr.net/npm/@ricky0123/vad-web@0.0.24/dist/",
      onnxWASMBasePath: "https://cdn.jsdelivr.net/npm/onnxruntime-web@1.17.0/dist/",
    });
    await vad.start();
  } catch (error) {
    sileroStarted = false;
  }
}

window.ACE_LISTEN = {
  async beginSpeaking(onBarge) {
    onSpeakStart(state);
    watching = true;
    const hit = () => {
      const decision = onUserSpeech(state);
      if (!decision.cancelTts) return;
      watching = false;
      cancelAnimationFrame(frame);
      onBarge();
    };
    try {
      await ensureMic();
      if (audioContext && audioContext.state === "suspended") await audioContext.resume();
      watchEnergy(hit);
      trySilero(hit);
    } catch (error) {
      watching = false;
    }
  },
  endSpeaking() {
    watching = false;
    cancelAnimationFrame(frame);
    return onSpeakEnd(state);
  },
};
