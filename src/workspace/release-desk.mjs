import { filterSegments, inspectPermission } from "../consent/survey.mjs";
import { listeningSheet } from "../release/listening-sheet.mjs";
import { button, dialogTitle, label, metric, node, save, seconds, select, table, time } from "./widgets.mjs";

const stateLabels = {
  retained: "仅有已许可发声", mixed: "一部分发声屏蔽", blockedOnly: "发声全部屏蔽", empty: "原带无发声",
};

function coverageRow(groups) {
  return Object.keys(stateLabels).map(key => seconds(groups[key]));
}

function personal(tracks) {
  return table(["声部", "发声秒", "保留秒", "屏蔽秒", "所在摘录数"], tracks.map(row => [
    row.name, seconds(row.audible), seconds(row.retained), seconds(row.blocked), row.appearances,
  ]));
}

function block(label, summary) {
  const panel = node("section", null, { class: "ft-section" });
  panel.append(node("h3", label));
  const stats = node("div", null, { class: "ft-stats" });
  stats.append(metric("总时长（秒）", seconds(summary.duration)));
  for (const name of Object.keys(stateLabels)) stats.append(metric(stateLabels[name] + "（秒）", seconds(summary.groups[name])));
  panel.append(stats, personal(summary.tracks));
  return panel;
}

export function releaseDesk(dialog, recording, draft, shelf, choose) {
  const report = inspectPermission(recording, draft);
  const tools = node("div", null, { class: "ft-actions" });
  const notices = node("p", recording.title + " · " + report.segments.length + " 个摘录");
  const page = select([["released", "成片"], ["source", "整段原带"]]);
  const topic = select([["", "所有声部"], ...recording.tracks.map(item => [item.id, item.name])]);
  const flag = select([["", "所有情况"], ...Object.entries(stateLabels)]);
  const content = node("div");
  const output = node("div");
  const detail = node("div");
  const exportSheet = button("下载出片审阅单", () => {
    try {
      const notes = shelf.list(recording.id);
      save(recording.id + "-listening.html", listeningSheet(recording, draft, notes), "text/html;charset=utf-8");
    } catch (error) {
      notices.textContent = error.message;
    }
  });
  dialogTitle(dialog, "出片审阅单", "核对当前剪辑取了哪些段，每个声部实际保留和屏蔽了多少时间。");
  tools.append(label("统计来源", page), label("查看摘录中的声部", topic), label("按发声情况筛选摘录", flag), exportSheet);
  dialog.append(tools, notices, content, output, detail);

  function inspect(row) {
    const container = node("section", null, { class: "ft-section" });
    container.append(node("h3", "摘录 " + row.id), node("p", "原带 " + time(row.start, row.end) +
      " · 成片 " + time(row.outputStart, row.outputEnd)), personal(row.tracks),
    button("把这一段送回原带选区", () => {
      dialog.close();
      choose(row.start, row.end);
    }));
    detail.replaceChildren(container);
  }

  function render() {
    const active = page.value;
    const header = active === "released" ? "成片覆盖" : "原带覆盖";
    content.replaceChildren(block(header, report[active]));
    detail.replaceChildren();
    const selected = filterSegments(report, { speaker: topic.value, quality: flag.value });
    if (!selected.length) {
      output.replaceChildren(node("p", "找不到符合当前条件的成片摘录。"));
      return;
    }
    output.replaceChildren(node("h3", "各摘录的出处"),
      table(["摘录", "原带", "成片", ...Object.values(stateLabels)], selected.map(row => [
        button(row.id, () => inspect(row)), time(row.start, row.end), time(row.outputStart, row.outputEnd),
        ...coverageRow(row.groups),
      ])));
  }
  for (const field of [page, topic, flag]) field.addEventListener("input", render);
  render();
}
