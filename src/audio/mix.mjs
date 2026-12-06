import { framesPerMs, sampleRate } from '../fixtures/catalog.mjs';
import { covers } from '../consent/ranges.mjs';
import { layoutCuts } from '../edit/cuts.mjs';

export function partition(recording, grants, start = 0, end = recording.durationMs) {
  const boundaries = new Set([start, end]);
  for (const track of recording.tracks) {
    for (const [first, last] of [...track.speech, ...grants[track.id]]) {
      if (start < first && first < end) boundaries.add(first);
      if (start < last && last < end) boundaries.add(last);
    }
  }

  const times = [...boundaries].sort((a, b) => a - b);
  return times.slice(0, -1).map((first, index) => {
    const active = recording.tracks.filter(track => covers(track.speech, first));
    const kept = active.filter(track => covers(grants[track.id], first)).map(track => track.id);
    return {
      start: first, end: times[index + 1],
      active: active.map(track => track.id), kept,
      blocked: active.filter(track => !kept.includes(track.id)).map(track => track.id)
    };
  });
}

export function compile(recording, grants, cuts, mode = 'public') {
  if (mode !== 'public' && mode !== 'original') throw new RangeError('试听模式无效。');
  const layout = layoutCuts(cuts);
  const regions = layout.flatMap(cut => partition(recording, grants, cut.start, cut.end).map(region => ({
    ...region,
    cutId: cut.id,
    outputStart: cut.outputStart + region.start - cut.start,
    outputEnd: cut.outputStart + region.end - cut.start,
    voices: mode === 'original' ? region.active : region.kept
  })));
  return { mode, layout, regions, durationMs: layout.at(-1)?.outputEnd ?? 0 };
}

export function render(plan, stems) {
  const samples = new Float32Array(plan.durationMs * framesPerMs);
  for (const region of plan.regions) {
    const from = region.start * framesPerMs;
    const until = region.end * framesPerMs;
    const output = region.outputStart * framesPerMs;
    for (const id of region.voices) {
      const stem = stems[id];
      if (!(stem instanceof Float32Array) || stem.length < until) {
        throw new Error('无法读取摘录需要的完整声部。');
      }
      for (let i = from; i < until; i += 1) samples[output + i - from] += stem[i];
    }
  }
  return { sampleRate, samples, layout: plan.layout, durationMs: plan.durationMs };
}

export function coverage(plan) {
  const result = { withAudio: 0, silenced: 0, withBlocked: 0 };
  for (const region of plan.regions) {
    const duration = region.end - region.start;
    if (region.kept.length) result.withAudio += duration;
    if (region.blocked.length) result.withBlocked += duration;
    if (region.active.length && !region.kept.length) result.silenced += duration;
  }
  return result;
}

export function waveform(samples, count) {
  return Array.from({ length: count }, (_, column) => {
    const start = Math.floor(samples.length * column / count);
    const end = Math.floor(samples.length * (column + 1) / count);
    let peak = 0;
    for (let i = start; i < end; i += 1) peak = Math.max(peak, Math.abs(samples[i]));
    return peak;
  });
}
