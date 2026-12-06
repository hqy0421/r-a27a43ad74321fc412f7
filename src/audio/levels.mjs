const DB_SILENCE = -120;

export function toDecimal(level) {
  return level > 0 ? Math.max(DB_SILENCE, 20 * Math.log10(level)) : DB_SILENCE;
}

export function sampleSummary(samples, first = 0, until = samples.length) {
  let square = 0;
  let total = 0;
  let peak = 0;
  let clipped = 0;
  let zeros = 0;
  let maximumAt = null;
  const count = until - first;
  for (let index = first; index < until; index++) {
    const sample = samples[index];
    const magnitude = Math.abs(sample);
    square += sample * sample;
    total += sample;
    if (magnitude > peak) {
      peak = magnitude;
      maximumAt = index;
    }
    clipped += Number(magnitude > 1);
    zeros += Number(magnitude === 0);
  }
  const rms = count > 0 ? Math.sqrt(square / count) : 0;
  return {
    count, peak, peakDb: toDecimal(peak), rms, rmsDb: toDecimal(rms), maximumAt,
    dc: count > 0 ? total / count : 0, clipped, zeros,
  };
}

export function windowSummary(audio, from, end) {
  const total = audio.samples.length;
  const rate = audio.sampleRate / 1000;
  if (!Number.isSafeInteger(from) || !Number.isSafeInteger(end) || from < 0 || end <= from ||
      end > audio.durationMs || !Number.isInteger(rate) || rate <= 0) {
    throw new RangeError("请选择成片里一段有效的毫秒区间。");
  }
  const first = from * rate;
  const last = Math.min(total, end * rate);
  return { ...sampleSummary(audio.samples, first, last), from, end };
}

export function envelope(audio, start, end, step) {
  if (!Number.isSafeInteger(step) || step < 10 || step > 1000 || end - start > 240_000) {
    throw new RangeError("测量窗口无效。");
  }
  const points = [];
  const limit = Math.min(1500, Math.ceil((end - start) / step));
  for (let index = 0; index < limit; index++) {
    const first = start + index * step;
    const until = Math.min(end, first + step);
    points.push(windowSummary(audio, first, until));
  }
  return points;
}

export function levelReport(audio) {
  const { samples, sampleRate, durationMs, layout } = audio;
  const all = sampleSummary(samples);
  const cuts = layout.map(cut => ({
    ...cut,
    ...windowSummary(audio, cut.outputStart, cut.outputEnd),
  }));
  const step = Math.max(25, Math.ceil(durationMs / 280));
  return { sampleRate, durationMs, all, cuts, curve: durationMs ? envelope(audio, 0, durationMs, step) : [] };
}
