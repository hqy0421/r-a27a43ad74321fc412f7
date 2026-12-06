import { levelReport, windowSummary } from "../audio/levels.mjs";
import { compile, render } from "../audio/mix.mjs";
import { button, dialogTitle, field, label, metric, node, save, seconds, select, status, table, time } from "./widgets.mjs";

function db(value) {
  return value <= -120 ? "静音" : value.toFixed(1) + " dBFS";
}

function visual(canvas, points) {
  const rec = canvas.getBoundingClientRect();
  if (!rec.width) return;
  const ratio = window.devicePixelRatio || 1;
  const width = Math.round(rec.width * ratio);
  const height = Math.round(140 * ratio);
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#f3f6f0";
  ctx.fillRect(0, 0, width, height);
  const position = value => height * (1 - Math.max(0, Math.min(1, (value + 80) / 84)));
  ctx.strokeStyle = "#cfdbd1";
  ctx.lineWidth = ratio;
  for (const db of [-60, -40, -20, 0]) {
    ctx.beginPath();
    ctx.moveTo(0, position(db));
    ctx.lineTo(width, position(db));
    ctx.stroke();
  }
  if (!points.length) return;
  const stride = width / points.length;
  for (const [index, point] of points.entries()) {
    const x = index * stride;
    const peak = position(point.peakDb);
    const mean = position(point.rmsDb);
    ctx.fillStyle = point.clipped ? "#b34b3c" : "#27766b";
    ctx.fillRect(x, peak, Math.max(1, stride * .65), Math.max(1, height - peak));
    ctx.fillStyle = "#7db1a3";
    ctx.fillRect(x, mean, Math.max(1, stride * .55), Math.max(1, height - mean));
  }
}

export function levelsDesk(dialog, recording, draft, stems) {
  const mode = select([["public", "成片发布音"], ["original", "同摘录的内部原声"]]);
  const notice = node("p", null, { role: "status" });
  const metrics = node("div", null, { class: "ft-stats" });
  const measurement = node("div");
  const start = field("number", 0, { min: 0, step: ".001" });
  const end = field("number", 0, { min: 0, step: ".001" });
  const display = node("div");
  const chart = node("canvas", undefined, { class: "ft-level-curve", height: "140",
    role: "img", "aria-label": "成片采样幅度。相同数据按摘录提供在下面的表格。" });
  const tools = node("div", null, { class: "ft-fields" });
  const test = button("测量这段", measure);
  const exportButton = button("下载当前测量", write);
  tools.append(label("测量信号", mode), label("成片开始秒", start), label("成片结束秒", end), test, exportButton);
  dialogTitle(dialog, "输出电平检查", "逐采样核对截幅与有效信号。报告使用现有混音，不修改许可或音量。");
  dialog.append(tools, notice, metrics, chart, measurement, display);
  let audio;
  let summary;
  let latest;

  function show(result, title) {
    const cells = [
      metric("峰值", db(result.peakDb)),
      metric("平均有效电平", db(result.rmsDb)),
      metric("超过 WAV 幅度的采样", result.clipped),
      metric("样本数", result.count),
      metric("数字零值", result.zeros),
    ];
    display.replaceChildren(node("h3", title), node("div", null, { class: "ft-stats" }));
    display.lastElementChild.append(...cells);
  }

  function write() {
    if (!latest) return;
    const record = { recording: recording.id, signal: mode.value, sampleRate: summary.sampleRate,
      durationMs: summary.durationMs, measurement: latest };
    save(recording.id + "-levels.json", JSON.stringify(record, null, 2) + "\n", "application/json");
  }

  function measure() {
    try {
      latest = windowSummary(audio, Math.round(start.valueAsNumber * 1000), Math.round(end.valueAsNumber * 1000));
      show(latest, "选区 " + time(latest.from, latest.end));
      exportButton.disabled = false;
      status(notice, "");
    } catch (error) {
      latest = null;
      exportButton.disabled = true;
      display.replaceChildren();
      status(notice, error.message, true);
    }
  }

  function rebuild() {
    audio = render(compile(recording, draft.grants, draft.cuts, mode.value), stems);
    summary = levelReport(audio);
    chart.hidden = !audio.durationMs;
    start.value = "0";
    end.value = seconds(audio.durationMs);
    const limited = summary.all.clipped;
    const detail = !audio.durationMs ? "请先加入一个摘录。" : limited ? limited + " 个采样高于 WAV 写入范围。" : "当前采样均处于 WAV 写入范围。";
    status(notice, detail);
    test.disabled = exportButton.disabled = !audio.durationMs;
    latest = audio.durationMs ? { ...summary.all, from: 0, end: audio.durationMs } : null;
    metrics.replaceChildren(metric("成片时长（秒）", seconds(audio.durationMs)), metric("峰值", db(summary.all.peakDb)),
      metric("平均有效电平", db(summary.all.rmsDb)), metric("超出幅度采样", summary.all.clipped));
    const cols = ["摘录", "成片时间", "峰值", "平均有效电平", "越限采样"];
    const rows = summary.cuts.map(row => [
      button(row.id, () => {
        start.value = seconds(row.outputStart);
        end.value = seconds(row.outputEnd);
        measure();
      }), time(row.outputStart, row.outputEnd), db(row.peakDb), db(row.rmsDb), row.clipped,
    ]);
    measurement.replaceChildren(table(cols, rows));
    display.replaceChildren();
    requestAnimationFrame(() => { if (dialog.open && chart.isConnected) visual(chart, summary.curve); });
  }
  mode.addEventListener("change", rebuild);
  rebuild();
}
