(function () {
  "use strict";

  window.Taktik = window.Taktik || {};

  const MUTE_KEY = "taktik_v85_muted";
  let audioCtx = null;
  let noiseBuf = null;
  let muted = false;
  const lastPlay = {};

  try {
    muted = localStorage.getItem(MUTE_KEY) === "1";
  } catch (e) {}

  function ensureContext() {
    if (muted) return null;
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return null;
      if (!audioCtx) {
        audioCtx = new Ctx();
      }
      if (audioCtx.state === "suspended") {
        audioCtx.resume().catch(() => {});
      }
      if (!noiseBuf && audioCtx) {
        const len = Math.floor(audioCtx.sampleRate * 0.6);
        noiseBuf = audioCtx.createBuffer(1, len, audioCtx.sampleRate);
        const data = noiseBuf.getChannelData(0);
        for (let i = 0; i < len; i++) {
          data[i] = Math.random() * 2 - 1;
        }
      }
      return audioCtx;
    } catch (e) {
      return null;
    }
  }

  function unlockOnGesture() {
    if (!muted) ensureContext();
  }
  window.addEventListener("pointerdown", unlockOnGesture, { once: true, passive: true });
  window.addEventListener("keydown", unlockOnGesture, { once: true, passive: true });

  function canPlay(key, minGapMs) {
    if (muted) return false;
    const now = performance.now();
    if (lastPlay[key] && now - lastPlay[key] < minGapMs) return false;
    lastPlay[key] = now;
    return true;
  }

  function playNoiseBurst(durSec, filterType, startFreq, endFreq, gainVal, qVal) {
    const ctx = ensureContext();
    if (!ctx || !noiseBuf) return;
    try {
      const t0 = ctx.currentTime;
      const src = ctx.createBufferSource();
      src.buffer = noiseBuf;

      const filter = ctx.createBiquadFilter();
      filter.type = filterType || "bandpass";
      filter.frequency.setValueAtTime(startFreq, t0);
      if (endFreq && endFreq !== startFreq) {
        filter.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), t0 + durSec);
      }
      if (qVal) filter.Q.value = qVal;

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(gainVal, t0);
      gain.gain.exponentialRampToValueAtTime(0.001, t0 + durSec);

      src.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      src.start(t0);
      src.stop(t0 + durSec);
    } catch (e) {}
  }

  function playTone(type, startFreq, endFreq, durSec, gainVal, delaySec) {
    const ctx = ensureContext();
    if (!ctx) return;
    try {
      const t0 = ctx.currentTime + (delaySec || 0);
      const osc = ctx.createOscillator();
      osc.type = type || "sine";
      osc.frequency.setValueAtTime(startFreq, t0);
      if (endFreq && endFreq !== startFreq) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), t0 + durSec);
      }
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(gainVal, t0);
      gain.gain.exponentialRampToValueAtTime(0.001, t0 + durSec);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t0);
      osc.stop(t0 + durSec);
    } catch (e) {}
  }

  function playRifle() {
    if (!canPlay("rifle", 85)) return;
    playNoiseBurst(0.055, "bandpass", 1900 + Math.random() * 350, 900, 0.08, 1.8);
  }

  function playMg() {
    if (!canPlay("mg", 75)) return;
    playNoiseBurst(0.075, "bandpass", 950 + Math.random() * 180, 520, 0.11, 1.4);
  }

  function playCannon() {
    if (!canPlay("cannon", 180)) return;
    playTone("sine", 125, 34, 0.25, 0.22);
    playNoiseBurst(0.22, "lowpass", 650, 140, 0.18, 0.7);
  }

  function playExplosion() {
    if (!canPlay("explosion", 150)) return;
    playTone("sine", 85, 22, 0.36, 0.26);
    playNoiseBurst(0.36, "lowpass", 520, 90, 0.22, 0.8);
  }

  function playRocket() {
    if (!canPlay("rocket", 180)) return;
    playNoiseBurst(0.21, "bandpass", 950, 340, 0.13, 2.2);
  }

  function playRicochet() {
    if (!canPlay("ricochet", 140)) return;
    playTone("triangle", 1950, 720, 0.17, 0.14);
  }

  function playRadioOrder() {
    if (!canPlay("radio", 120)) return;
    playNoiseBurst(0.035, "highpass", 2400, 2200, 0.04, 1.0);
    playTone("sine", 1180, 1280, 0.065, 0.06, 0.02);
  }

  function playAlert(kind) {
    if (!canPlay("alert_" + (kind || "good"), 400)) return;
    if (kind === "warn") {
      playTone("triangle", 420, 310, 0.14, 0.11, 0);
      playTone("triangle", 340, 260, 0.16, 0.11, 0.15);
    } else {
      playTone("sine", 580, 760, 0.11, 0.09, 0);
      playTone("sine", 780, 980, 0.14, 0.09, 0.11);
    }
  }

  function isMuted() {
    return muted;
  }

  function setMuted(next) {
    muted = Boolean(next);
    try {
      localStorage.setItem(MUTE_KEY, muted ? "1" : "0");
    } catch (e) {}
    if (!muted) ensureContext();
    return muted;
  }

  function toggleMute() {
    return setMuted(!muted);
  }

  window.Taktik.audio = {
    isMuted,
    setMuted,
    toggleMute,
    playRifle,
    playMg,
    playCannon,
    playExplosion,
    playRocket,
    playRicochet,
    playRadioOrder,
    playAlert
  };
})();
