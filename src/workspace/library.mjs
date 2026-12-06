import { normalizeGrants } from "../consent/ranges.mjs";
import { normalizeCuts } from "../edit/cuts.mjs";

const libraryKey = "foldtone.workshop-copies.v1";
const maxItems = 24;
const maxBytes = 370000;

function brief(value, name, limit, optional = false) {
  if (typeof value !== "string" || value.length > limit || (!optional && !value.trim()) ||
      /[\u0000-\u001f]/u.test(value)) throw new Error(name + "需要填写一行文字，最多 " + limit + " 字。");
  return value.trim();
}

function safeDraft(recording, data) {
  if (!data || typeof data !== "object" || !data.grants || !Array.isArray(data.cuts)) {
    throw new Error("副本缺少声部许可或摘录。");
  }
  return { grants: normalizeGrants(recording, data.grants), cuts: normalizeCuts(data.cuts, recording.durationMs) };
}

export function describeCopy(recording, copy) {
  if (copy?.recording !== recording.id || typeof copy.timestamp !== "string" ||
      !Number.isFinite(Date.parse(copy.timestamp))) throw new Error("副本属于其他录音，或其保存时间无效。");
  return {
    recording: recording.id,
    timestamp: copy.timestamp,
    title: brief(copy.title, "副本名称", 72),
    by: brief(copy.by, "记录人", 48),
    remark: brief(copy.remark, "用途", 200, true),
    draft: safeDraft(recording, copy.draft),
  };
}

export function exportCopy(recording, copy) {
  return JSON.stringify({ format: "foldtone-draft-copy", version: 1, copy: describeCopy(recording, copy) }, null, 2) + "\n";
}

export function openCopy(recording, source) {
  if (typeof source !== "string" || source.length > maxBytes) throw new Error("副本文件超过 370KB。");
  const body = JSON.parse(source.replace(/^\ufeff/u, ""));
  if (body?.format !== "foldtone-draft-copy" || body.version !== 1) throw new Error("不认识这份 Foldtone 副本。");
  return describeCopy(recording, body.copy);
}

function identify() {
  const bytes = crypto.getRandomValues(new Uint8Array(12));
  return [...bytes].map(value => value.toString(16).padStart(2, "0")).join("");
}

export function copyShelf(storage, catalog) {
  const library = new Map(catalog.map(recording => [recording.id, recording]));
  function list() {
    const raw = storage.getItem(libraryKey);
    if (raw === null) return [];
    if (raw.length > maxBytes) throw new Error("剪辑副本库太大，无法加载。");
    const data = JSON.parse(raw);
    if (data?.version !== 1 || !Array.isArray(data.items) || data.items.length > maxItems) {
      throw new Error("不认识这份副本库。");
    }
    const known = new Set();
    const rows = [];
    for (const item of data.items) {
      const recording = library.get(item.recording);
      if (!recording || typeof item.id !== "string" || !/^[0-9a-f]{24}$/u.test(item.id) || known.has(item.id)) {
        throw new Error("副本库存在未知的录音或重复身份。");
      }
      known.add(item.id);
      rows.push({ id: item.id, ...describeCopy(recording, item) });
    }
    return rows.sort((a, b) => b.timestamp.localeCompare(a.timestamp) || a.id.localeCompare(b.id));
  }

  function write(items) {
    const raw = JSON.stringify({ version: 1, items });
    if (items.length > maxItems || raw.length > maxBytes) throw new Error("本机副本库空间不足，请先导出并移除一份。");
    storage.setItem(libraryKey, raw);
  }

  return {
    list(recording) {
      return list().filter(row => row.recording === recording);
    },
    save(copy) {
      const record = library.get(copy?.recording);
      if (!record) throw new Error("请选择已知录音的副本。");
      const next = { id: identify(), ...describeCopy(record, copy) };
      write([...list(), next]);
      return next;
    },
    remove(id) {
      const items = list();
      if (!items.some(row => row.id === id)) throw new Error("另一窗口已移除此副本。");
      write(items.filter(item => item.id !== id));
    },
  };
}
