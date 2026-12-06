import { defaultVolumeLimitSeconds, prepareVolumes } from "../release/volumes.mjs";
import { downloadRelease } from "../release/wav.mjs";
import { button, dialogTitle, field, label, metric, node, save, seconds, status, table, time } from "./widgets.mjs";

function manifest(release) {
  const lines = ["卷,文件名,成片开始秒,成片结束秒,时长秒,超过上限"];
  for (const [index, volume] of release.volumes.entries()) {
    lines.push([index + 1, release.files[index].name, (volume.start / 1000).toFixed(3),
      (volume.end / 1000).toFixed(3), (volume.duration / 1000).toFixed(3), volume.oversized ? "是" : ""].join(","));
  }
  return lines.join("\n") + "\n";
}

export function volumesDesk(dialog, recording, draft, stems) {
  const limit = field("number", defaultVolumeLimitSeconds, { min: 0.001, step: ".001", required: true });
  const notice = node("p", null, { role: "status" });
  const metrics = node("div", null, { class: "ft-stats" });
  const warnings = node("div");
  const listing = node("div");
  const tools = node("div", null, { class: "ft-fields" });
  const recompute = button("重新分卷", plan);
  const sheet = button("导出分卷清单", writeManifest);
  let release;

  tools.append(label("每卷上限（秒）", limit), recompute, sheet);
  dialogTitle(dialog, "分卷下载",
    "播放器装不下长成片时，按上限分成连续的几卷。只在允许的声音结束处切开；两句叠着说时等两句都停下。");
  dialog.append(tools, notice, metrics, warnings, listing);

  function excerptLabel(cut) {
    return "摘录 " + cut.id + "（原带 " + seconds(cut.sourceStart) + "–" + seconds(cut.sourceEnd) + " 秒）";
  }

  function exceptionBlock(item) {
    const panel = node("section", null, { class: "ft-section" });
    panel.append(node("h3", "第 " + (item.index + 1) + " 卷超过上限"),
      node("p", "成片 " + time(item.start, item.end) + " 共 " + seconds(item.duration)
        + " 秒，超过每卷 " + seconds(item.limitMs) + " 秒的上限。这一段中间没有可切的停口，已原样保留为一卷。"));
    for (const passage of item.passages) {
      panel.append(node("p", passage.voices.join("、") + "在成片 " + time(passage.outputStart, passage.outputEnd)
        + " 秒的连续口述不能切分。"));
    }
    for (const cut of item.excerpts) {
      panel.append(node("p", excerptLabel(cut) + "在成片 " + time(cut.outputStart, cut.outputEnd) + " 秒。"));
    }
    return panel;
  }

  function draw() {
    sheet.disabled = !release;
    if (!release) {
      metrics.replaceChildren();
      warnings.replaceChildren();
      listing.replaceChildren();
      return;
    }
    const { files, exceptions } = release;
    metrics.replaceChildren(
      metric("成片时长（秒）", seconds(release.durationMs)),
      metric("每卷上限（秒）", seconds(release.limitMs)),
      metric("卷数", String(files.length)),
      metric("超过上限的卷", String(exceptions.length)));
    warnings.replaceChildren(...exceptions.map(exceptionBlock));
    const rows = files.map(file => [
      String(file.index + 1),
      file.name,
      time(file.start, file.end),
      seconds(file.durationMs),
      button("下载", () => downloadRelease({ filename: file.name, bytes: file.bytes })),
    ]);
    listing.replaceChildren(
      node("h3", "各卷"),
      node("p", "按文件名顺序接回，与同一次成片逐采样相同。"),
      table(["卷", "文件名", "成片时间", "时长（秒）", ""], rows));
  }

  function writeManifest() {
    if (!release) return;
    save(recording.id + "-public-volumes.csv", manifest(release), "text/csv;charset=utf-8");
    status(notice, "已导出 " + release.files.length + " 卷的分卷清单。");
  }

  function plan() {
    try {
      const value = Number(limit.value);
      const limitMs = Math.round(value * 1000);
      if (!Number.isFinite(value) || limitMs <= 0) throw new RangeError("每卷上限须是正数秒。");
      release = prepareVolumes(recording, draft, stems, limitMs);
      draw();
      status(notice, "分为 " + release.files.length + " 卷。"
        + (release.exceptions.length ? "其中 " + release.exceptions.length + " 卷因不可切而超过上限。" : ""));
    } catch (error) {
      release = null;
      draw();
      status(notice, error.message, true);
    }
  }

  limit.addEventListener("input", plan);
  plan();
}
