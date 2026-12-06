import { inspectPermission } from "../consent/survey.mjs";

function safe(value) {
  return String(value ?? "").replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;").replaceAll("'", "&#39;");
}

const css = `
  body{max-width:825px;margin:28px auto;padding:0 18px;color:#243b35;background:#fff;font:15px system-ui,sans-serif}
  h1,h2,h3{line-height:1.25}
  p{line-height:1.5}
  header{border-bottom:2px solid #94a99e;margin-bottom:16px}
  table{border-collapse:collapse;width:100%}
  td,th{padding:7px;border:1px solid #a9bdb2;text-align:left;vertical-align:top}
  th{background:#eef5ef}
  dl{display:grid;grid-template-columns:max-content 1fr;gap:7px 12px}
  dd{margin:0}
  h2{break-after:avoid}
  tr,article{break-inside:avoid}
  @media print{body{margin:0;padding:0}}
`;

function list(items) {
  return items.map(([name, value]) => "<dt>" + safe(name) + "</dt><dd>" + safe(value) + "</dd>").join("");
}

function table(header, rows) {
  const heading = header.map(title => "<th scope=\"col\">" + safe(title) + "</th>").join("");
  const body = rows.map(row => "<tr>" + row.map(value => "<td>" + safe(value) + "</td>").join("") + "</tr>").join("");
  return "<table><thead><tr>" + heading + "</tr></thead><tbody>" + body + "</tbody></table>";
}

function seconds(time) {
  return (time / 1000).toFixed(3) + " 秒";
}

function when(start, end) {
  return seconds(start) + " – " + seconds(end);
}

function count(group) {
  return [
    ["时长", seconds(group.duration)], ["原带无发声", seconds(group.groups.empty)],
    ["只有允许声部", seconds(group.groups.retained)],
    ["部分声音被屏蔽", seconds(group.groups.mixed)],
    ["全部发声被屏蔽", seconds(group.groups.blockedOnly)],
  ];
}

function people(lane) {
  return table(["声部", "原有发声", "保留", "屏蔽"],
    lane.tracks.map(item => [item.name, seconds(item.audible), seconds(item.retained), seconds(item.blocked)]));
}

export function listeningSheet(recording, draft, notes = []) {
  const report = inspectPermission(recording, draft);
  const cuts = report.segments.map(cut => [
    cut.id, when(cut.start, cut.end), when(cut.outputStart, cut.outputEnd),
    seconds(cut.groups.mixed), seconds(cut.groups.blockedOnly),
  ]);
  const noteRows = notes.map(note => [note.title, note.kind, when(note.start, note.end), note.remark || "—"]);
  return '<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width">' +
    "<title>" + safe(recording.title) + " · 出片审阅</title><style>" + css + "</style><main><header><h1>" +
    safe(recording.title) + " · 出片审阅</h1><p>按当前许可和成片顺序列出原带位置与各类发声时长。</p></header><article>" +
    "<h2>成片结构</h2><dl>" + list(count(report.released)) + "</dl>" + people(report.released) +
    "</article><h2>各摘录在成片的位置</h2>" + table(["摘录", "原带", "成片", "部分屏蔽", "全部屏蔽"], cuts) +
    (noteRows.length ? "<h2>原带审片书签</h2>" + table(["标题", "类别", "原带时间", "说明"], noteRows) : "") +
    "</main></html>";
}
