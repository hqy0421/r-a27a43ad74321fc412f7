import { compile } from "../audio/mix.mjs";
import { locateSource } from "../edit/cuts.mjs";

function range(value, limit, noun) {
  if (!Number.isSafeInteger(value) || value < 0 || value > limit) throw new RangeError(noun + "不在有效时间内。");
  return value;
}

export function sourceTime(recording, draft, outputMs) {
  const plan = compile(recording, draft.grants, draft.cuts);
  range(outputMs, plan.durationMs, "成片时间");
  return locateSource(plan.layout, outputMs);
}

export function outputPositions(recording, draft, sourceMs) {
  range(sourceMs, recording.durationMs, "原带时间");
  const plan = compile(recording, draft.grants, draft.cuts);
  return plan.layout.flatMap(cut => (cut.start <= sourceMs && sourceMs < cut.end) ? [{
    cutId: cut.id, output: cut.outputStart + sourceMs - cut.start,
    start: cut.start, end: cut.end, outputStart: cut.outputStart, outputEnd: cut.outputEnd,
  }] : []);
}

