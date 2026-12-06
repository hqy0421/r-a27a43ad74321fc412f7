import { compile, render } from "../audio/mix.mjs";
import { framesPerMs, sampleRate } from "../fixtures/catalog.mjs";
import { encodeWav } from "./wav.mjs";

export const defaultVolumeLimitSeconds = 30;

// Every published voice, in output time. Neighbouring pieces belong to one
// line of speech only when the source is continuous across the join; when an
// excerpt join jumps elsewhere the narration really had stopped there.
function audibleLines(plan) {
  const lanes = new Map();
  for (const region of plan.regions) {
    for (const id of region.kept) {
      const lane = lanes.get(id) ?? [];
      const tail = lane.at(-1);
      if (tail && tail.outputEnd === region.outputStart && tail.sourceEnd === region.start) {
        tail.outputEnd = region.outputEnd;
        tail.sourceEnd = region.end;
      } else {
        lane.push({ outputStart: region.outputStart, outputEnd: region.outputEnd,
          sourceStart: region.start, sourceEnd: region.end });
      }
      lanes.set(id, lane);
    }
  }
  return [...lanes.values()].flat();
}

// A cut at millisecond t falls between sample t*framesPerMs - 1 and t*framesPerMs.
// It is clear unless it lies strictly inside published speech, so both the
// exact start and the exact end of a line are safe. Lines that overlap merge
// into one blocked stretch: an overlap waits for both voices to stop.
function blockedTimes(lines) {
  const ranges = lines.map(line => [line.outputStart + 1, line.outputEnd - 1])
    .filter(([start, end]) => start <= end)
    .sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const merged = [];
  for (const [start, end] of ranges) {
    const tail = merged.at(-1);
    if (tail && start <= tail[1]) tail[1] = Math.max(tail[1], end);
    else merged.push([start, end]);
  }
  return merged;
}

function blockedAt(ranges, time) {
  return ranges.find(([start, end]) => start <= time && time <= end) ?? null;
}

function latestClear(ranges, candidate, floor) {
  let time = candidate;
  while (time > floor) {
    const range = blockedAt(ranges, time);
    if (!range) return time;
    time = range[0] - 1;
  }
  return null;
}

function nextClear(ranges, floor, ceiling) {
  let time = floor + 1;
  while (time <= ceiling) {
    const range = blockedAt(ranges, time);
    if (!range) return time;
    time = range[1] + 1;
  }
  return ceiling;
}

function passagesIn(recording, plan, start, end) {
  const names = new Map(recording.tracks.map(track => [track.id, track.name]));
  const passages = [];
  for (const region of plan.regions) {
    if (!region.kept.length || region.outputStart >= end || region.outputEnd <= start) continue;
    const voices = region.kept.map(id => names.get(id) ?? id);
    const tail = passages.at(-1);
    if (tail && tail.cutId === region.cutId && tail.outputEnd === region.outputStart) {
      tail.outputEnd = region.outputEnd;
      tail.sourceEnd = region.end;
      tail.voices = [...new Set([...tail.voices, ...voices])];
    } else {
      passages.push({ cutId: region.cutId, sourceStart: region.start, sourceEnd: region.end,
        outputStart: region.outputStart, outputEnd: region.outputEnd, voices });
    }
  }
  return passages;
}

export function planVolumes(recording, draft, limitMs = defaultVolumeLimitSeconds * 1000) {
  if (!Number.isSafeInteger(limitMs) || limitMs <= 0) throw new RangeError("分卷上限必须是正的整数毫秒。");
  const plan = compile(recording, draft.grants, draft.cuts);
  if (!plan.layout.length) throw new RangeError("成片里至少需要一个摘录。");
  const total = plan.durationMs;
  const ranges = blockedTimes(audibleLines(plan));

  const volumes = [];
  let current = 0;
  while (current < total) {
    const candidate = Math.min(total, current + limitMs);
    const fitting = latestClear(ranges, candidate, current);
    let end;
    let oversized = false;
    if (fitting === null) {
      end = nextClear(ranges, current, total);
      oversized = end - current > limitMs;
    } else {
      end = fitting;
    }
    volumes.push({ index: volumes.length, start: current, end, duration: end - current, oversized });
    current = end;
  }

  const exceptions = volumes.filter(volume => volume.oversized).map(volume => ({
    index: volume.index,
    start: volume.start,
    end: volume.end,
    duration: volume.duration,
    limitMs,
    excerpts: plan.layout.filter(cut => cut.outputStart < volume.end && cut.outputEnd > volume.start)
      .map(cut => ({ id: cut.id, start: cut.start, end: cut.end,
        outputStart: cut.outputStart, outputEnd: cut.outputEnd })),
    passages: passagesIn(recording, plan, volume.start, volume.end),
  }));

  return { limitMs, durationMs: total, volumes, exceptions };
}

export function prepareVolumes(recording, draft, stems, limitMs = defaultVolumeLimitSeconds * 1000) {
  const segmentation = planVolumes(recording, draft, limitMs);
  const audio = render(compile(recording, draft.grants, draft.cuts), stems);
  const digits = Math.max(2, String(segmentation.volumes.length).length);
  const files = segmentation.volumes.map(volume => {
    const first = volume.start * framesPerMs;
    const until = volume.end * framesPerMs;
    return {
      index: volume.index,
      name: recording.id + "-public-" + String(volume.index + 1).padStart(digits, "0") + ".wav",
      start: volume.start,
      end: volume.end,
      durationMs: volume.duration,
      bytes: encodeWav({ samples: audio.samples.subarray(first, until), sampleRate }),
    };
  });
  return { ...segmentation, files };
}
