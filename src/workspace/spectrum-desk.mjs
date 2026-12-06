import { compile, render } from "../audio/mix.mjs";
import { toDecimal } from "../audio/levels.mjs";
import { frequencies, frequencyBands, topPeaks } from "../audio/spectrum.mjs";
import { sampleRate } from "../fixtures/catalog.mjs";
import { dialogTitle, field, label, metric, node, seconds, select, status, table } from "./widgets.mjs";

function db(value) {
  return toDecimal(value).toFixed(1) + " dBFS";
}

function plot(canvas, report, maxHz) {
  const screen = canvas.clientWidth;
  if (!screen) return;
  const density = window.devicePixelRatio || 1;
  const width = Math.round(screen * density);
  const height = Math.round(145 * density);
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#f0f6ec";
  ctx.fillRect(0, 0, width, height);
  const points = report.bins.filter(row => row.hz <= maxHz);
  const base = height - Math.round(17 * density);
  ctx.beginPath();
  for (const [index, row] of points.entries()) {
    const x = row.hz / maxHz * width;
    const y = base * Math.max(0, Math.min(1, toDecimal(row.amount) / -100));
    if (index === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.strokeStyle = "#226354";
  ctx.lineWidth = Math.max(1, density);
  ctx.stroke();
  const grid = [0, .25, .5, .75, 1];
  ctx.font = Math.round(10 * density) + "px sans-serif";
  for (const fraction of grid) {
    const x = Math.round(fraction * width);
    const label = Math.round(fraction * maxHz) + " Hz";
    const near = Math.min(x + 2, width - ctx.measureText(label).width - 2);
    ctx.fillStyle = "#aac4b4";
    ctx.fillRect(x, 0, density, base);
    ctx.fillStyle = "#315a4d";
    ctx.fillText(label, near, height - 2 * density);
  }
}

export function spectrumDesk(dialog, recording, draft, stems, selected) {
  const modes = [["public", "成片发布音"], ["original", "摘录原声"], ...recording.tracks.map(item => [item.id, item.name + " · 原带"])];
  const input = select(modes, recording.tracks[0].id);
  const size = select([256, 512, 1024, 2048, 4096].map(value => [value, value + " 个采样"]), 1024);
  const viewing = select([[1000, "0–1 kHz"], [4000, "0–4 kHz"], [8000, "0–8 kHz"]], 1000);
  const at = field("number", seconds(selected[0]), { min: 0, step: ".001", required: true });
  const controls = node("form", null, { class: "ft-fields" });
  const renderResult = node("button", "查看频谱", { type: "submit", class: "primary" });
  controls.append(label("信号来源", input), label("位置（秒）", at),
    label("窗口长度", size), label("显示频段", viewing), renderResult);
  const canvas = node("canvas", null, { class: "ft-spectrum", height: "145", role: "img",
    "aria-label": "频谱图，可在下方按频带检查。" });
  const notice = node("p", null, { role: "status" });
  const counters = node("div", null, { class: "ft-stats" });
  const body = node("div");
  const guide = node("p", null, { class: "ft-muted" });
  let report;
  let signal;
  dialogTitle(dialog, "监听频谱", "查看一个短窗口的频率分布，便于对照试音、原带和发布音。");
  dialog.append(controls, notice, counters, canvas, guide, body);

  function load() {
    const mode = input.value;
    signal = stems[mode] ?? render(compile(recording, draft.grants, draft.cuts, mode), stems).samples;
    at.max = seconds(Math.max(0, (signal.length - 1) * 1000 / sampleRate));
    if (at.valueAsNumber > Number(at.max)) at.value = "0";
    const active = recording.tracks.find(track => track.id === mode);
    const source = active ? "原带声部 " + active.name : mode === "public" ? "发布成片" : "按成片顺序排列的原声";
    guide.textContent = source + " · 可查看至 " + at.max + " 秒。";
    renderResult.disabled = !signal.length;
    show();
  }

  function show() {
    if (!signal.length) {
      report = undefined;
      status(notice, "成片没有摘录。可以先选一个原带声部查看。");
      counters.replaceChildren();
      body.replaceChildren();
      canvas.hidden = true;
      return;
    }
    try {
      report = frequencies(signal, sampleRate, Math.round(at.valueAsNumber * 1000), Number(size.value));
      const bands = frequencyBands(report);
      const peaks = topPeaks(report);
      status(notice, "窗口取自所选实际信号，以音频毫秒为准。");
      counters.replaceChildren(metric("窗口开始（秒）", seconds(report.start)), metric("窗口结束（秒）", seconds(report.end)),
        metric("频率分辨率", report.step.toFixed(2) + " Hz"));
      body.replaceChildren(node("h3", "各频带幅度"), table(["频带", "频点数", "幅度"], bands.map(row => [
        row.first + "–" + row.last + " Hz", row.bins, db(row.amount),
      ])), node("h3", "明显峰值"), peaks.length ? table(["频率", "幅度"], peaks.map(row =>
        [row.hz.toFixed(2) + " Hz", db(row.amount)])) : node("p", "这个窗口没有明显峰值。"));
      canvas.hidden = false;
      requestAnimationFrame(() => { if (dialog.open && canvas.isConnected && report) plot(canvas, report, Number(viewing.value)); });
    } catch (error) {
      report = undefined;
      canvas.hidden = true;
      counters.replaceChildren();
      body.replaceChildren();
      status(notice, error.message, true);
    }
  }

  controls.addEventListener("submit", event => { event.preventDefault(); show(); });
  input.addEventListener("change", load);
  size.addEventListener("change", show);
  viewing.addEventListener("change", () => { if (report) plot(canvas, report, Number(viewing.value)); });
  load();
}
