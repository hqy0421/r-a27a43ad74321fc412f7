import { sampleRate } from "../fixtures/catalog.mjs";

export const toneModes = Object.freeze({
  low: { hz: 220, caption: "低频 · 220 Hz" },
  mid: { hz: 440, caption: "中频 · 440 Hz" },
  high: { hz: 880, caption: "高频 · 880 Hz" },
  cadence: { hz: 330, caption: "间隔节拍 · 330 Hz" },
});

function levels(value) {
  const gain = Number(value);
  if (!Number.isFinite(gain) || gain < 0 || gain > .2) throw new Error("试音音量的范围是 0–20%。");
  return gain;
}

function amplitude(index, length, fade) {
  return Math.min(1, index / fade, (length - index - 1) / fade);
}

function beep(samples, offset, duration, hz, volume) {
  const frames = Math.round(duration * sampleRate / 1000);
  const place = Math.round(offset * sampleRate / 1000);
  const rise = Math.min(Math.floor(frames / 2), Math.round(sampleRate / 100));
  for (let index = 0; index < frames; index++) {
    samples[place + index] = Math.sin(2 * Math.PI * hz * index / sampleRate) * volume * amplitude(index, frames, rise);
  }
}

export function monitorSignal(mode, volume) {
  if (!Object.hasOwn(toneModes, mode)) throw new Error("请选择预设的试音信号。");
  const gain = levels(volume);
  const rate = sampleRate / 1000;
  const length = mode === "cadence" ? 1700 : 720;
  const samples = new Float32Array(length * rate);
  const frequency = toneModes[mode].hz;
  if (mode === "cadence") {
    beep(samples, 0, 225, frequency, gain);
    beep(samples, 500, 225, frequency, gain);
    beep(samples, 1000, 460, frequency, gain);
  } else {
    beep(samples, 0, 650, frequency, gain);
  }
  return { sampleRate, durationMs: length, samples, layout: [] };
}

export function deviceDetails(context) {
  return {
    sampleRate: context.sampleRate,
    state: context.state,
    baseDelay: Number.isFinite(context.baseLatency) ? context.baseLatency : null,
    outputDelay: Number.isFinite(context.outputLatency) ? context.outputLatency : null,
  };
}
