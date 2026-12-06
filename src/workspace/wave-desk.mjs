import { displayTicks, selectionWindow, slideWindow, timeAt, zoomAround } from "../edit/selection.mjs";
import { parseRange } from "../consent/ranges.mjs";
import { framesPerMs } from "../fixtures/catalog.mjs";
import { partition, waveform } from "../audio/mix.mjs";
import { button, dialogTitle, field, label, metric, node, seconds, select, status, table, time } from "./widgets.mjs";

function graphics(canvas, data, window, chosen, track, grants) {
  const box = canvas.getBoundingClientRect();
  if (!box.width) return;
  const density = globalThis.devicePixelRatio || 1;
  const width = Math.round(box.width * density);
  const height = Math.round(155 * density);
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  const span = window.end - window.start;
  const position = time => (time - window.start) / span * width;
  context.fillStyle = "#f9f8ee";
  context.fillRect(0, 0, width, height);
  context.fillStyle = "#dfeee2";
  for (const [start, end] of grants[track]) {
    if (start < window.end && end > window.start) {
      const x = position(Math.max(start, window.start));
      const right = position(Math.min(end, window.end));
      context.fillRect(x, 0, right - x, height);
    }
  }
  if (chosen.start < window.end && chosen.end > window.start) {
    const first = position(chosen.start);
    context.fillStyle = "#b8d8cd";
    context.fillRect(first, 0, position(chosen.end) - first, height);
  }
  const half = height / 2;
  context.fillStyle = "#c7d2cc";
  context.fillRect(0, half, width, 1);
  const subset = data.subarray(window.start * framesPerMs, window.end * framesPerMs);
  const peaks = waveform(subset, Math.min(900, width));
  const step = width / peaks.length;
  context.fillStyle = "#267460";
  for (const [index, peak] of peaks.entries()) {
    const amplitude = Math.min(half * .9, peak * height * 1.15);
    context.fillRect(index * step, half - amplitude, Math.max(1, step * .8), amplitude * 2);
  }
  context.font = 11 * density + "px sans-serif";
  for (const tick of displayTicks(window.start, window.end, box.width)) {
    const x = position(tick);
    context.fillStyle = "#bdc9c2";
    context.fillRect(x, 0, Math.max(1, density), height);
    context.fillStyle = "#2b4e42";
    if (x < width - 36 * density) context.fillText(seconds(tick), x + 3 * density, 13 * density);
  }
}

export function waveDesk(dialog, recording, draft, stems, selection, sendSelection, audition) {
  const display = node("canvas", undefined, { class: "ft-source-zoom", height: "155",
    role: "img", tabindex: "0", "aria-label": "缩放后的原带波形。方向键移动选区，加减键缩放。下面也可按时间输入。" });
  const notice = node("p", null, { role: "status" });
  const stats = node("div", null, { class: "ft-stats" });
  const rows = node("div");
  const pick = select(recording.tracks.map(track => [track.id, track.name]));
  const toolbar = node("div", null, { class: "ft-actions" });
  const edit = node("form", null, { class: "ft-fields" });
  const startField = field("text", seconds(selection[0]), { inputmode: "decimal", required: true });
  const endField = field("text", seconds(selection[1]), { inputmode: "decimal", required: true });
  const submit = node("button", "定位到时刻", { type: "submit" });
  const origin = button("带着选区试听原声", () => listen("original"));
  const released = button("带着选区试听发布音", () => listen("public"));
  edit.append(label("选区开始（秒）", startField), label("选区结束（秒）", endField), submit, origin, released);
  const more = button("放大", () => zoom(.5));
  const less = button("缩小", () => zoom(2));
  toolbar.append(pick, more, less, button("向前移", () => shift(-1)), button("向后移", () => shift(1)),
    button("查看整条原带", reset), button("应用选区", apply, "primary"));
  const min = 100;
  let selected = { start: selection[0], end: selection[1] };
  let visible = { start: 0, end: recording.durationMs };
  let drag;
  dialogTitle(dialog, "原带波形定位", "高亮显示当前原带选区。拖动波形可调整选区，数字时间表也能定位。");
  dialog.append(toolbar, notice, display, edit, stats, rows);

  function midpoint() {
    return (selected.start + selected.end) / 2;
  }

  function zoom(factor) {
    visible = zoomAround(recording.durationMs, visible, midpoint(), factor);
    show();
  }

  function shift(direction) {
    const length = visible.end - visible.start;
    visible = slideWindow(recording.durationMs, visible, direction * length * .5);
    show();
  }

  function reset() {
    visible = { start: 0, end: recording.durationMs };
    show();
  }

  function apply() {
    dialog.close();
    sendSelection(selected.start, selected.end);
  }

  function listen(mode) {
    dialog.close();
    sendSelection(selected.start, selected.end);
    audition(selected.start, selected.end, mode);
  }

  function choose(start, end, include = false) {
    selected = { start, end };
    if (include && (visible.start > start || visible.end < end)) {
      let width = visible.end - visible.start;
      width = Math.max(width, end - start);
      const first = Math.max(0, Math.min(recording.durationMs - width, Math.round((start + end - width) / 2)));
      visible = { start: first, end: first + width };
    }
    status(notice, "已选取 " + time(start, end) + "。");
    show();
  }

  edit.addEventListener("submit", event => {
    event.preventDefault();
    try {
      const [start, end] = parseRange(startField.value, endField.value, recording.durationMs);
      choose(start, end, true);
    } catch (error) {
      status(notice, error.message, true);
    }
  });

  function paint() {
    graphics(display, stems[pick.value], visible, selected, pick.value, draft.grants);
  }

  function show() {
    startField.value = seconds(selected.start);
    endField.value = seconds(selected.end);
    const ready = selected.start < selected.end;
    origin.disabled = released.disabled = !ready;
    stats.replaceChildren(metric("当前片段", time(selected.start, selected.end)),
      metric("显示范围", time(visible.start, visible.end)), metric("范围毫秒数", visible.end - visible.start));
    const active = partition(recording, draft.grants, visible.start, visible.end);
    rows.replaceChildren(table(["原带区间", "该声部", "发布表现"], active.map(row => [
      button(time(row.start, row.end), () => {
        selected = { start: row.start, end: row.end };
        show();
      }),
      row.active.includes(pick.value) ? "有发声" : "无发声",
      row.kept.includes(pick.value) ? "可听" : row.blocked.includes(pick.value) ? "屏蔽" : "无声音",
    ])));
    more.disabled = visible.end - visible.start <= 250;
    less.disabled = visible.end - visible.start >= recording.durationMs;
    requestAnimationFrame(() => { if (dialog.open && display.isConnected) paint(); });
  }

  function position(e) {
    const rec = display.getBoundingClientRect();
    return timeAt(e.clientX - rec.x, rec.width, visible);
  }

  display.addEventListener("pointerdown", e => {
    if (!e.isPrimary || drag) return;
    const at = position(e);
    drag = { id: e.pointerId, at, before: selected };
    display.setPointerCapture(e.pointerId);
  });
  display.addEventListener("pointermove", e => {
    if (!drag || drag.id !== e.pointerId) return;
    const to = position(e);
    selected = { start: Math.min(drag.at, to), end: Math.max(drag.at, to) };
    paint();
  });
  display.addEventListener("pointerup", e => {
    if (!drag || drag.id !== e.pointerId) return;
    const to = position(e);
    const first = Math.min(drag.at, to);
    const last = Math.max(drag.at, to);
    drag = null;
    const bounded = selectionWindow(recording.durationMs, { start: first, end: last }, min);
    choose(bounded.start, bounded.end);
  });
  display.addEventListener("pointercancel", e => {
    if (!drag || drag.id !== e.pointerId) return;
    selected = drag.before;
    drag = null;
    show();
  });
  display.addEventListener("keydown", event => {
    const directions = new Map([["ArrowLeft", -1], ["ArrowRight", 1], ["ArrowUp", -1], ["ArrowDown", 1]]);
    if (event.key === "Home" || event.key === "End") {
      event.preventDefault();
      const length = selected.end - selected.start;
      const first = event.key === "Home" ? 0 : recording.durationMs - length;
      choose(first, first + length, true);
      return;
    }
    if (event.key === "+" || event.key === "=" || event.key === "-") {
      event.preventDefault();
      zoom(event.key === "-" ? 2 : .5);
      return;
    }
    if (!directions.has(event.key)) return;
    event.preventDefault();
    const next = slideWindow(recording.durationMs, selected, directions.get(event.key) * (event.shiftKey ? 100 : 20));
    choose(next.start, next.end, true);
  });
  const firstPoint = button("前往原带开始", () => {
    const length = selected.end - selected.start;
    choose(0, length, true);
    display.focus();
  });
  const finalPoint = button("前往原带结束", () => {
    const length = selected.end - selected.start;
    choose(recording.durationMs - length, recording.durationMs, true);
    display.focus();
  });
  toolbar.append(firstPoint, finalPoint);
  pick.addEventListener("input", show);
  const resize = new ResizeObserver(() => { if (dialog.open) paint(); });
  resize.observe(display);
  dialog.addEventListener("close", () => resize.disconnect(), { once: true });
  show();
}
