export function validRange(range, durationMs) {
  return Array.isArray(range) && range.length === 2 && range.every(Number.isInteger)
    && range[0] >= 0 && range[0] < range[1] && range[1] <= durationMs;
}

export function parseRange(first, last, durationMs) {
  const seconds = /^\d+(?:\.\d{1,3})?$/;
  const inputs = [first.trim(), last.trim()];
  const range = inputs.map(value => Math.round(Number(value) * 1000));
  if (!inputs.every(value => seconds.test(value)) || !validRange(range, durationMs)) {
    throw new RangeError('请输入录音范围内的起止秒数，最多三位小数，结束须晚于开始。');
  }
  return range;
}

export function canonicalRanges(ranges, durationMs) {
  if (!Array.isArray(ranges) || !ranges.every(range => validRange(range, durationMs))) {
    throw new RangeError('许可范围无效。');
  }
  const ordered = ranges.map(([start, end]) => [start, end]).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const merged = [];
  for (const [start, end] of ordered) {
    const tail = merged.at(-1);
    if (tail && start <= tail[1]) tail[1] = Math.max(tail[1], end);
    else merged.push([start, end]);
  }
  return merged;
}

export function normalizeGrants(recording, grants) {
  return Object.fromEntries(recording.tracks.map(track => [
    track.id, canonicalRanges(grants?.[track.id] ?? [], recording.durationMs)
  ]));
}

export function covers(ranges, timeMs) {
  return ranges.some(([start, end]) => start <= timeMs && timeMs < end);
}
