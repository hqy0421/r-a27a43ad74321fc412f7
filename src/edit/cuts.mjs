import { validRange } from '../consent/ranges.mjs';

export const maxCuts = 16;

export function normalizeCuts(cuts, durationMs) {
  if (!Array.isArray(cuts) || cuts.length > maxCuts) throw new RangeError('最多可保留 16 个摘录。');
  const seen = new Set();
  return cuts.map(cut => {
    if (!cut || typeof cut.id !== 'string' || !/^cut-\d+$/.test(cut.id) || seen.has(cut.id)
        || !validRange([cut.start, cut.end], durationMs)) {
      throw new RangeError('摘录的身份或时间无效。');
    }
    seen.add(cut.id);
    return { id: cut.id, start: cut.start, end: cut.end };
  });
}

export function appendCut(cuts, [start, end], durationMs) {
  let suffix = 1;
  const occupied = new Set(cuts.map(cut => cut.id));
  while (occupied.has('cut-' + suffix)) suffix += 1;
  return normalizeCuts([...cuts, { id: 'cut-' + suffix, start, end }], durationMs);
}

export function moveCut(cuts, id, offset) {
  const from = cuts.findIndex(cut => cut.id === id);
  const to = from + offset;
  if (from === -1 || to < 0 || to >= cuts.length) return cuts;
  const ordered = [...cuts];
  const [cut] = ordered.splice(from, 1);
  ordered.splice(to, 0, cut);
  return ordered;
}

export function layoutCuts(cuts) {
  let position = 0;
  return cuts.map(cut => {
    const outputStart = position;
    position += cut.end - cut.start;
    return { ...cut, outputStart, outputEnd: position };
  });
}

export function locateSource(layout, outputMs) {
  const cut = layout.find(item => item.outputStart <= outputMs && outputMs < item.outputEnd);
  return cut ? { id: cut.id, sourceMs: cut.start + outputMs - cut.outputStart } : null;
}
