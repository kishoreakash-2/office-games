import { storageGet, storageSet } from "./utils.js";

let audioCtx = null;

function ensureCtx() {
  if (typeof window === "undefined") return null;
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return null;
  if (!audioCtx) {
    try {
      audioCtx = new Ctx();
    } catch {
      return null;
    }
  }
  if (audioCtx.state === "suspended") {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

export function isSoundEnabled() {
  return storageGet("fgSound", "on") !== "off";
}

export function setSoundEnabled(on) {
  storageSet("fgSound", on ? "on" : "off");
}

export function isHapticsEnabled() {
  return storageGet("fgHaptics", "on") !== "off";
}

export function setHapticsEnabled(on) {
  storageSet("fgHaptics", on ? "on" : "off");
}

export function vibrate(pattern = 18) {
  if (!isHapticsEnabled()) return;
  try {
    if (navigator.vibrate) navigator.vibrate(pattern);
  } catch {
    // ignore unsupported vibration API
  }
}

function tone(ctx, freq, startOffset, duration, type = "sine", gainPeak = 0.09, slideTo = null) {
  const now = ctx.currentTime + startOffset;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, now);
  if (slideTo != null) {
    osc.frequency.exponentialRampToValueAtTime(Math.max(40, slideTo), now + duration);
  }
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.linearRampToValueAtTime(gainPeak, now + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + duration + 0.02);
}

export function playSfx(kind = "click") {
  if (kind === "alert") vibrate([25, 35, 25]);
  else if (kind === "win") vibrate([30, 40, 60]);
  else if (kind === "lose" || kind === "buzz") vibrate([60, 40, 60]);
  else if (kind === "dice" || kind === "card" || kind === "turn") vibrate(16);

  if (!isSoundEnabled()) return;
  const ctx = ensureCtx();
  if (!ctx) return;

  try {
    switch (kind) {
      case "click":
        tone(ctx, 520, 0, 0.055, "triangle", 0.045, 620);
        break;
      case "pop":
        tone(ctx, 440, 0, 0.075, "sine", 0.05, 660);
        break;
      case "card":
        tone(ctx, 290, 0, 0.055, "triangle", 0.05, 520);
        tone(ctx, 640, 0.03, 0.04, "sine", 0.03, 420);
        break;
      case "dice":
        for (let i = 0; i < 4; i++) {
          tone(ctx, 220 + i * 75 + Math.random() * 60, i * 0.045, 0.04, "square", 0.028, 160);
        }
        tone(ctx, 520, 0.19, 0.08, "triangle", 0.06, 620);
        break;
      case "turn":
        tone(ctx, 523.25, 0, 0.11, "sine", 0.075);
        tone(ctx, 659.25, 0.09, 0.16, "sine", 0.075);
        break;
      case "alert":
        tone(ctx, 620, 0, 0.09, "triangle", 0.075, 480);
        tone(ctx, 620, 0.11, 0.11, "triangle", 0.075, 440);
        break;
      case "buzz":
        tone(ctx, 185, 0, 0.16, "sawtooth", 0.055, 130);
        break;
      case "win":
        tone(ctx, 523.25, 0, 0.13, "triangle", 0.08);
        tone(ctx, 659.25, 0.1, 0.13, "triangle", 0.08);
        tone(ctx, 783.99, 0.2, 0.14, "triangle", 0.085);
        tone(ctx, 1046.5, 0.31, 0.32, "sine", 0.09);
        break;
      case "lose":
        tone(ctx, 392, 0, 0.15, "triangle", 0.065);
        tone(ctx, 329.63, 0.14, 0.16, "triangle", 0.065);
        tone(ctx, 261.63, 0.28, 0.28, "sine", 0.065);
        break;
      default:
        tone(ctx, 500, 0, 0.05, "sine", 0.04);
    }
  } catch {
    // ignore audio scheduling errors
  }
}
