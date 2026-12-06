import { permissionDiff } from "../consent/compare.mjs";
import { compile } from "../audio/mix.mjs";
import { exportCopy, openCopy } from "./library.mjs";
import { button, dialogTitle, field, label, metric, node, save, seconds, status, table, time } from "./widgets.mjs";

function compareOrder(before, after) {
  const length = Math.max(before.length, after.length);
  const changes = [];
  for (let index = 0; index < length; index++) {
    const first = before[index];
    const second = after[index];
    if (first?.id === second?.id && first?.start === second?.start && first?.end === second?.end) continue;
    changes.push({ index, first, second });
  }
  return changes;
}

function cutName(row) {
  return row ? row.id + " · " + time(row.start, row.end) : "—";
}

export function copiesDesk(dialog, recording, current, shelf, apply) {
  const name = field("text", "", { maxlength: 72, required: true });
  const worker = field("text", "", { maxlength: 48, required: true });
  const note = field("text", "", { maxlength: 200 });
  const file = field("file", "", { accept: ".json,application/json" });
  const form = node("form", null, { class: "ft-fields" });
  const imports = node("div", null, { class: "ft-fields" });
  const notice = node("p", null, { role: "status" });
  const list = node("div");
  const detail = node("div");
  let read = 0;
  const create = node("button", "保存当前剪辑的独立副本", { type: "submit", class: "primary" });
  dialogTitle(dialog, "剪辑副本", "复制目前的许可和摘录供单独比对。恢复时会先核对这份录音和改动。");
  form.append(label("副本名称", name), label("剪辑者", worker), label("用途", note), create);
  imports.append(label("打开副本 JSON", file));
  dialog.append(form, imports, notice, list, detail);

  function draw() {
    try {
      const rows = shelf.list(recording.id);
      if (!rows.length) {
        list.replaceChildren(node("p", "这条录音暂无本机副本。"));
        return;
      }
      list.replaceChildren(table(["副本", "剪辑者", "保存时间", "说明", ""], rows.map(copy => {
        const controls = node("div", null, { class: "ft-actions" });
        controls.append(button("导出", () => exportOne(copy)), button("删除", () => remove(copy)));
        return [button(copy.title, () => inspect(copy)), copy.by, new Date(copy.timestamp).toLocaleString(),
          copy.remark || "—", controls];
      })));
    } catch (error) {
      status(notice, error.message, true);
    }
  }

  function exportOne(copy) {
    save(recording.id + "-draft-copy.json", exportCopy(recording, copy), "application/json");
    status(notice, "已导出剪辑副本。");
  }

  function remove(copy) {
    if (!window.confirm("移除本机副本“" + copy.title + "”？")) return;
    try {
      shelf.remove(copy.id);
      detail.replaceChildren();
      draw();
      status(notice, "已移除副本。");
    } catch (error) {
      status(notice, error.message, true);
    }
  }

  function inspect(copy) {
    const before = compile(recording, current.grants, current.cuts).durationMs;
    const after = compile(recording, copy.draft.grants, copy.draft.cuts).durationMs;
    const differences = permissionDiff(recording, current, copy.draft);
    const title = node("h3", copy.title);
    const stats = node("div", null, { class: "ft-stats" });
    stats.append(metric("当前成片时长（秒）", seconds(before)), metric("副本成片时长（秒）", seconds(after)),
      metric("副本摘录数", copy.draft.cuts.length));
    const commands = node("div", null, { class: "ft-actions" });
    commands.append(button("恢复到剪辑台", () => {
      if (!window.confirm("用“" + copy.title + "”替换当前剪辑吗？")) return;
      apply(copy.draft);
      dialog.close();
    }, "primary"), button("导出这份副本", () => exportOne(copy)));
    if (!copy.id) commands.append(button("保留到本机副本库", () => {
      try {
        const added = shelf.save(copy);
        draw();
        inspect(added);
        status(notice, "已保存导入副本。");
      } catch (error) {
        status(notice, error.message, true);
      }
    }));
    const touched = differences.filter(row => row.spans.length);
    const grants = touched.flatMap(track => track.spans.map(span => [
      track.name, time(span.start, span.end), span.state === "added" ? "副本允许" : "副本屏蔽", span.audible ? "原带有发声" : "原带无发声",
    ]));
    const rows = compareOrder(current.cuts, copy.draft.cuts);
    detail.replaceChildren(title, stats, commands, node("h4", "许可差异"),
      grants.length ? table(["声部", "原带时间", "副本相对当前", "活动"], grants) : node("p", "许可范围相同。"),
      node("h4", "位置变化的摘录"),
      rows.length ? table(["成片顺序", "当前摘录", "副本摘录"], rows.map(item =>
        [item.index + 1, cutName(item.first), cutName(item.second)])) : node("p", "摘录与顺序相同。"));
  }

  form.addEventListener("submit", event => {
    event.preventDefault();
    try {
      const copy = shelf.save({ recording: recording.id, title: name.value, by: worker.value, remark: note.value,
        draft: current, timestamp: new Date().toISOString() });
      name.value = "";
      note.value = "";
      draw();
      inspect(copy);
      status(notice, "已保存独立副本。");
    } catch (error) {
      status(notice, error.message, true);
    }
  });
  file.addEventListener("change", async () => {
    const selected = file.files[0];
    file.value = "";
    if (!selected) return;
    const ticket = ++read;
    try {
      if (selected.size > 370000) throw new Error("副本文件超过 370KB。");
      const source = await selected.text();
      if (ticket !== read || !dialog.open || !detail.isConnected) return;
      inspect(openCopy(recording, source));
      status(notice, "打开了用于比对的副本。");
    } catch (error) {
      if (ticket === read) status(notice, error.message, true);
    }
  });
  draw();
}
