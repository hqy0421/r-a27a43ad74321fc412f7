import { validRange } from "../consent/ranges.mjs";

const shelfKey = "foldtone.review-ranges.v1";
const allowed = ["位置", "听感", "内容", "待核实"];

function line(value, label, limit, optional = false) {
  if (typeof value !== "string" || (!optional && !value.trim()) || Array.from(value).length > limit ||
      /[\u0000-\u001f]/u.test(value)) throw new Error(label + "须是一行，最多 " + limit + " 字。");
  return value.trim();
}

function clean(data, recording) {
  if (data?.recording !== recording.id || !validRange([data.start, data.end], recording.durationMs)) {
    throw new Error("书签时间应位于当前录音。");
  }
  if (!allowed.includes(data.kind)) throw new Error("请选择一个审片书签类别。");
  return {
    recording: recording.id, start: data.start, end: data.end, kind: data.kind,
    title: line(data.title, "书签标题", 64), remark: line(data.remark, "说明", 180, true),
  };
}

function valid(item, index) {
  const record = index.get(item?.recording);
  if (!record || !/^[0-9a-f]{24}$/u.test(item.id) || !Number.isInteger(item.revision) || item.revision <= 0 ||
      typeof item.updated !== "string" || !Number.isFinite(Date.parse(item.updated))) {
    throw new Error("书签库缺少录音身份或有效的保存时间。");
  }
  return { id: item.id, revision: item.revision, updated: item.updated, ...clean(item, record) };
}

export function bookmarkShelf(storage, recordings) {
  const index = new Map(recordings.map(entry => [entry.id, entry]));
  function read() {
    const raw = storage.getItem(shelfKey);
    if (raw === null) return [];
    if (raw.length > 120_000) throw new Error("书签库超过本机可读上限。");
    const pack = JSON.parse(raw);
    if (pack?.version !== 1 || !Array.isArray(pack.items) || pack.items.length > 90) {
      throw new Error("无法读取这份书签库。");
    }
    const rows = pack.items.map(item => valid(item, index));
    if (new Set(rows.map(item => item.id)).size !== rows.length) throw new Error("书签身份重复。");
    return rows;
  }

  function write(items) {
    const raw = JSON.stringify({ version: 1, items });
    if (items.length > 90 || raw.length > 120_000) throw new Error("书签库已满，请先移除一条旧书签。");
    storage.setItem(shelfKey, raw);
  }

  return {
    list(recording) {
      return read().filter(item => item.recording === recording).sort((a, b) =>
        a.start - b.start || a.end - b.end || a.id.localeCompare(b.id));
    },
    save(data, previous) {
      const recording = index.get(data.recording);
      if (!recording) throw new Error("录音不在书签库中。");
      const value = clean(data, recording);
      const rows = read();
      const old = previous && rows.find(item => item.id === previous.id);
      if (previous && (!old || old.revision !== previous.revision || old.recording !== value.recording)) {
        throw new Error("另一个窗口已改动该书签，请重新打开。");
      }
      const bytes = crypto.getRandomValues(new Uint8Array(12));
      const id = old?.id ?? [...bytes].map(byte => byte.toString(16).padStart(2, "0")).join("");
      const next = { ...value, id, revision: (old?.revision ?? 0) + 1, updated: new Date().toISOString() };
      write([...rows.filter(item => item.id !== id), next]);
      return next;
    },
    remove(id, revision) {
      const rows = read();
      if (!rows.some(item => item.id === id && item.revision === revision)) {
        throw new Error("书签已改变，重新打开后再移除。");
      }
      write(rows.filter(item => item.id !== id));
    },
  };
}

export const bookmarkCategories = Object.freeze(allowed.slice());

function csvField(value) {
  const text = String(value ?? "");
  const literal = /^[\t\r\n ]*[=+@-]/u.test(text) ? "'" + text : text;
  return '"' + literal.replaceAll('"', '""') + '"';
}

export function bookmarkCsv(recording, rows) {
  const valid = rows.map(item => clean(item, recording));
  const header = ["录音", "原带开始毫秒", "原带结束毫秒", "类别", "标题", "审片说明"];
  const result = valid.map(item => [recording.title, item.start, item.end, item.kind, item.title, item.remark]);
  return "\uFEFF" + [header, ...result].map(row => row.map(csvField).join(",")).join("\r\n") + "\r\n";
}
