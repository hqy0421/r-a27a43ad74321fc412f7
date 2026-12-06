import { parseRange } from "../consent/ranges.mjs";
import { bookmarkCategories, bookmarkCsv } from "../edit/bookmarks.mjs";
import { button, dialogTitle, field, label, node, save, seconds, select, status, table, time } from "./widgets.mjs";

export function bookmarkDesk(dialog, recording, shelf, selected, choose) {
  const form = node("form", null, { class: "ft-fields" });
  const title = field("text", "", { maxlength: 64, required: true });
  const description = field("text", "", { maxlength: 180 });
  const kind = select(bookmarkCategories.map(value => [value, value]));
  const first = field("text", seconds(selected[0]), { required: true, inputmode: "decimal" });
  const last = field("text", seconds(selected[1]), { required: true, inputmode: "decimal" });
  const commit = node("button", "保存书签", { type: "submit", class: "primary" });
  const fresh = button("从当前选区新建", initialize);
  const jump = button("把位置送回剪辑台", () => {
    try {
      const [start, end] = parseRange(first.value, last.value, recording.durationMs);
      apply(start, end);
    } catch (error) {
      status(notice, error.message, true);
    }
  });
  const toolbar = node("div", null, { class: "ft-fields" });
  const look = select([["", "全部"], ...bookmarkCategories.map(value => [value, value])]);
  const text = field("search", "", { maxlength: 90, placeholder: "标题或说明" });
  const download = button("下载当前列表", exportList);
  download.disabled = true;
  const resetFilters = button("清除筛选", () => {
    text.value = "";
    look.value = "";
    render();
    text.focus();
  });
  toolbar.append(label("类别", look), label("查找书签", text), resetFilters, download);
  const tableBox = node("div");
  const notice = node("p", null, { role: "status" });
  let active = null;
  let dirty = false;
  let visible = [];
  const close = () => {
    if (canDiscard()) dialog.close();
  };
  dialogTitle(dialog, "原带审片书签", "记录在合成原带上要重看的位置。书签不会改动成片或许可。", close);
  form.append(label("标题", title), label("归类", kind), label("开始秒", first), label("结束秒", last),
    label("审片说明", description), commit, fresh, jump);
  dialog.append(toolbar, notice, tableBox, form);
  const cancel = event => { if (!canDiscard()) event.preventDefault(); };
  dialog.addEventListener("cancel", cancel);
  dialog.addEventListener("close", () => dialog.removeEventListener("cancel", cancel), { once: true });

  function canDiscard() {
    return !dirty || window.confirm("有未保存的书签编辑，是否舍弃？");
  }

  function apply(start, end) {
    if (!canDiscard()) return;
    dirty = false;
    dialog.close();
    choose(start, end);
  }

  function initialize() {
    if (!canDiscard()) return;
    active = null;
    dirty = false;
    title.value = description.value = "";
    kind.value = bookmarkCategories[0];
    first.value = seconds(selected[0]);
    last.value = seconds(selected[1]);
    status(notice, "可给当前选区登记书签。");
  }

  function open(row) {
    if (!canDiscard()) return;
    active = row;
    dirty = false;
    title.value = row.title;
    description.value = row.remark;
    kind.value = row.kind;
    first.value = seconds(row.start);
    last.value = seconds(row.end);
    status(notice, "已打开“" + row.title + "”。");
  }

  function remove(row) {
    if (!window.confirm("删除书签“" + row.title + "”？")) return;
    try {
      shelf.remove(row.id, row.revision);
      if (active?.id === row.id) {
        dirty = false;
        initialize();
      }
      render();
      status(notice, "已删去书签。");
    } catch (error) {
      status(notice, error.message, true);
    }
  }

  function render() {
    try {
      const needle = text.value.trim().toLocaleLowerCase();
      const rows = shelf.list(recording.id).filter(row => (!look.value || row.kind === look.value) &&
        (!needle || (row.title + " " + row.remark).toLocaleLowerCase().includes(needle)));
      visible = rows;
      download.disabled = !rows.length;
      resetFilters.disabled = !text.value && !look.value;
      if (!rows.length) {
        tableBox.replaceChildren(node("p", "当前没有符合筛选条件的书签。", { class: "ft-muted" }));
        return;
      }
      tableBox.replaceChildren(table(["书签", "类别", "原带范围", "备注", ""], rows.map(row => {
        const actions = node("div", null, { class: "ft-actions" });
        actions.append(button("定位", () => apply(row.start, row.end)), button("删除", () => remove(row)));
        return [button(row.title, () => open(row)), row.kind, time(row.start, row.end), row.remark || "—", actions];
      })));
    } catch (error) {
      visible = [];
      download.disabled = true;
      status(notice, error.message, true);
    }
  }

  function exportList() {
    try {
      if (!visible.length) return;
      const content = bookmarkCsv(recording, visible);
      save(recording.id + "-bookmarks.csv", content, "text/csv;charset=utf-8");
      status(notice, "已导出当前显示的 " + visible.length + " 条书签。");
    } catch (error) {
      status(notice, error.message, true);
    }
  }

  for (const change of [text, look]) change.addEventListener("input", render);
  form.addEventListener("input", () => { dirty = true; });
  form.addEventListener("submit", event => {
    event.preventDefault();
    try {
      const [start, end] = parseRange(first.value, last.value, recording.durationMs);
      active = shelf.save({ recording: recording.id, start, end,
        kind: kind.value, title: title.value, remark: description.value }, active);
      dirty = false;
      render();
      status(notice, "已保存书签“" + active.title + "”。");
    } catch (error) {
      status(notice, error.message, true);
    }
  });
  render();
}
