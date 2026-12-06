export function selectionWindow(duration, value, minimum = 200) {
  const start = Math.max(0, Math.min(duration - minimum, Math.trunc(value.start)));
  const end = Math.min(duration, Math.max(start + minimum, Math.trunc(value.end)));
  return { start, end };
}

export function zoomAround(duration, selection, pointer, amount) {
  if (!(amount > 0) || !Number.isFinite(pointer)) throw new Error("缩放位置无效。");
  const visible = selection.end - selection.start;
  const width = Math.max(250, Math.min(duration, Math.round(visible * amount)));
  const anchor = Math.min(1, Math.max(0, (pointer - selection.start) / visible));
  const start = Math.max(0, Math.min(duration - width, Math.round(pointer - anchor * width)));
  return { start, end: start + width };
}

export function slideWindow(duration, visible, delta) {
  const length = visible.end - visible.start;
  const start = Math.min(duration - length, Math.max(0, Math.round(visible.start + delta)));
  return { start, end: start + length };
}

export function timeAt(pixel, length, window) {
  if (length <= 0) return window.start;
  const fraction = Math.max(0, Math.min(1, pixel / length));
  return Math.round(window.start + fraction * (window.end - window.start));
}

export function displayTicks(from, end, width) {
  const units = [50, 100, 200, 250, 500, 1000, 2000, 5000, 10000, 30000, 60000];
  const desirable = (end - from) / Math.max(2, Math.floor(width / 85));
  const unit = units.find(value => value >= desirable) ?? 60000;
  const ticks = [];
  const first = Math.ceil(from / unit) * unit;
  for (let value = first; value <= end; value += unit) ticks.push(value);
  return ticks;
}
