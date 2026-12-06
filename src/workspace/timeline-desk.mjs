import { modeLabels, releaseTimeline, visibleSegments } from "../playback/timeline.mjs";
import { button, dialogTitle, label, metric, node, save, seconds, select, table, time } from "./widgets.mjs";

function paint(canvas, model, active) {
  const visible = canvas.clientWidth;
  if (!visible || !model.duration) return;
  const ratio = window.devicePixelRatio || 1;
  const width = Math.round(visible * ratio);
  const step = width / model.duration;
  const height = Math.round(88 * ratio);
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  const colors = { quiet: "#e9ebe3", open: "#7cb49e", masked: "#e5cc86", closed: "#cb8878" };
  ctx.fillStyle = "#f4f5ee";
  ctx.fillRect(0, 0, width, height);
  ctx.font = Math.round(11 * ratio) + "px sans-serif";
  for (const chunk of model.cuts) {
    const x = chunk.outputStart * step;
    ctx.fillStyle = "#58796d";
    ctx.fillText(chunk.id, x + 2 * ratio, height * .26, width - x);
    ctx.fillStyle = "#8fa99c";
    ctx.fillRect(x, height * .34, ratio, height * .56);
    for (const entry of chunk.segments) {
      ctx.fillStyle = colors[entry.mode];
      const x = entry.outputStart * step;
      ctx.fillRect(x, height * .40, Math.max(ratio, (entry.outputEnd - entry.outputStart) * step), height * .41);
      if (active === entry) {
        ctx.fillStyle = "#163e32";
        ctx.fillRect(x, height * .88, Math.max(2, (entry.outputEnd - entry.outputStart) * step), 2 * ratio);
      }
    }
  }
}

function csv(rows) {
  const title = ["摘录", "原带开始ms", "原带结束ms", "成片开始ms", "成片结束ms", "情况", "保留", "屏蔽"];
  const fields = rows.map(item => [
    item.cutId, item.start, item.end, item.outputStart, item.outputEnd, modeLabels[item.mode],
    item.kept.join("、"), item.blocked.join("、"),
  ]);
  return "\uFEFF" + [title, ...fields].map(row => row.map(item => '"' + String(item).replaceAll('"', '""') + '"')
    .join(",")).join("\r\n") + "\r\n";
}

export function timelineDesk(dialog, recording, draft, go) {
  const timeline = releaseTimeline(recording, draft);
  const pick = select([["", "全部摘录"], ...timeline.cuts.map(row => [row.id, row.id])]);
  const mode = select([["", "全部状态"], ...Object.entries(modeLabels)]);
  const grid = node("div");
  const inspector = node("div");
  const stats = node("div", null, { class: "ft-stats" });
  const controls = node("div", null, { class: "ft-fields" });
  const canvas = node("canvas", null, { class: "ft-cue-map", height: "88", role: "img", "aria-label": "成片状态分布。下表提供对应时间。" });
  const saveCsv = button("导出筛选时间表", () => {
    save(recording.id + "-timeline.csv", csv(visibleSegments(timeline, pick.value, mode.value)), "text/csv");
  });
  controls.append(label("摘录", pick), label("发布状态", mode), saveCsv);
  const cue = node("div", null, { class: "ft-cue-legend" });
  for (const [key, title] of Object.entries(modeLabels)) {
    const legend = node("span", title);
    legend.dataset.mode = key;
    cue.append(legend);
  }
  dialogTitle(dialog, "发布状态时间表", "沿成片时间查看可听、被屏蔽和原带无声的片段。");
  dialog.append(controls, canvas, cue, stats, inspector, grid);
  let selected;

  function rowDetails(row) {
    selected = row;
    inspector.replaceChildren(node("h3", row.cutId + " · " + modeLabels[row.mode]),
      node("p", "成片 " + time(row.outputStart, row.outputEnd) + " 对应原带 " + time(row.start, row.end)),
      button("把该段送回剪辑台", () => {
        dialog.close();
        go(row.start, row.end);
      }));
    paint(canvas, timeline, selected);
  }

  function draw() {
    const rows = visibleSegments(timeline, pick.value, mode.value);
    saveCsv.disabled = !rows.length;
    if (!rows.includes(selected)) {
      selected = undefined;
      inspector.replaceChildren();
    }
    stats.replaceChildren(metric("成片总时长（秒）", seconds(timeline.duration)), metric("显示段", rows.length),
      metric("显示段总时长（秒）", seconds(rows.reduce((sum, row) => sum + row.end - row.start, 0))));
    grid.replaceChildren(rows.length ? table(["成片时间", "原带", "状态", "保留声部", "屏蔽声部"], rows.map(row => [
      button(time(row.outputStart, row.outputEnd), () => rowDetails(row)), time(row.start, row.end), modeLabels[row.mode],
      row.kept.join("、") || "—", row.blocked.join("、") || "—",
    ])) : node("p", "没有符合条件的片段。"));
    requestAnimationFrame(() => { if (dialog.open && canvas.isConnected) paint(canvas, timeline, selected); });
  }
  for (const input of [pick, mode]) input.addEventListener("change", draw);
  draw();
}
