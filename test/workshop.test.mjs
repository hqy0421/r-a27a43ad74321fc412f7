import assert from "node:assert/strict";
import test from "node:test";
import { levelReport, windowSummary } from "../src/audio/levels.mjs";
import { compile, render } from "../src/audio/mix.mjs";
import { monitorSignal } from "../src/audio/monitor.mjs";
import { frequencies, topPeaks } from "../src/audio/spectrum.mjs";
import { inspectPermission } from "../src/consent/survey.mjs";
import { bookmarkCsv, bookmarkShelf } from "../src/edit/bookmarks.mjs";
import { selectionWindow, timeAt, zoomAround } from "../src/edit/selection.mjs";
import { recordings, synthesize } from "../src/fixtures/catalog.mjs";
import { outputPositions, sourceTime } from "../src/playback/cue-time.mjs";
import { releaseTimeline } from "../src/playback/timeline.mjs";
import { listeningSheet } from "../src/release/listening-sheet.mjs";
import { parsePcm } from "../src/release/read-wav.mjs";
import { prepareRelease } from "../src/release/wav.mjs";
import { initialDraft } from "../src/workspace/drafts.mjs";
import { copyShelf, exportCopy, openCopy } from "../src/workspace/library.mjs";

const recording = recordings[0];

function memory() {
  const data = new Map();
  return { getItem: key => data.get(key) ?? null, setItem: (key, value) => data.set(key, value) };
}

test("书签锁定原带录音与毫秒，改动版本互不覆盖并可安全导出", () => {
  const storage = memory();
  const shelf = bookmarkShelf(storage, recordings);
  const row = shelf.save({ recording: recording.id, start: 500, end: 1200, kind: "待核实", title: "检查头尾", remark: "=1+2" });
  const modified = shelf.save({ ...row, end: 1300 }, row);
  assert.equal(modified.revision, 2);
  assert.throws(() => shelf.save(row, row), /已改动/);
  assert.match(bookmarkCsv(recording, [modified]), /"'=1\+2"/);
  assert.deepEqual(bookmarkShelf(storage, recordings).list(recordings[1].id), []);
});

test("剪辑副本独立于原草稿并拒绝加载给另一条原带", () => {
  const storage = memory();
  const library = copyShelf(storage, recordings);
  const draft = initialDraft(recording);
  const record = library.save({
    title: "甲 <审阅>", by: "编辑", recording: recording.id, timestamp: "2026-12-04T00:00:00Z",
    draft, remark: "",
  });
  const copy = exportCopy(recording, record);
  draft.cuts.pop();
  assert.equal(openCopy(recording, copy).draft.cuts.length, draft.cuts.length + 1);
  assert.throws(() => openCopy(recordings[1], copy), /属于其他录音/);
  library.remove(record.id);
  assert.equal(library.list(recording.id).length, 0);
});

test("发布时间表和听审单使用真实摘录顺序及覆盖状态", () => {
  const draft = initialDraft(recording);
  const first = draft.cuts[0];
  draft.cuts.push({ ...first, id: "cut-17" });
  const position = outputPositions(recording, draft, first.start);
  assert.ok(position.length >= 2);
  for (const occurrence of position) {
    assert.deepEqual(sourceTime(recording, draft, occurrence.output), { id: occurrence.cutId, sourceMs: first.start });
  }
  const report = inspectPermission(recording, draft);
  const timeline = releaseTimeline(recording, draft);
  assert.equal(Object.values(report.released.groups).reduce((a, b) => a + b, 0), timeline.duration);
  assert.equal(timeline.cuts.at(-1).id, "cut-17");
  const sheet = listeningSheet(recording, draft, [{ title: "<注释>", start: 1, end: 2, kind: "内容" }]);
  assert.match(sheet, /&lt;注释&gt;/);
});

test("移动波形缩放和平移后的定位保持实际毫秒", () => {
  const part = zoomAround(10000, { start: 0, end: 10000 }, 6000, .5);
  assert.deepEqual(part, { start: 3000, end: 8000 });
  assert.equal(timeAt(60, 100, part), 6000);
  assert.deepEqual(selectionWindow(10000, { start: 9990, end: 9990 }, 100), { start: 9900, end: 10000 });
});

test("电平按实际混音采样计算，标准 WAV 可以重新读取", () => {
  const draft = initialDraft(recording);
  const stems = synthesize(recording);
  const audio = render(compile(recording, draft.grants, draft.cuts), stems);
  const report = levelReport(audio);
  assert.equal(report.all.count, audio.samples.length);
  assert.equal(windowSummary(audio, 0, 30).count, 480);
  const { bytes } = prepareRelease(recording, draft, stems);
  const parsed = parsePcm(bytes);
  assert.equal(parsed.channels, 1);
  assert.equal(parsed.tracks[0].length, audio.samples.length);
  assert.throws(() => parsePcm(bytes.slice(0, -2)), /长度/);
});

test("试音与频谱使用实际采样，并保持指定音量和间隔", () => {
  const tone = monitorSignal("mid", .1);
  const result = frequencies(tone.samples, tone.sampleRate, 250, 4096);
  assert.ok(Math.abs(topPeaks(result)[0].hz - 440) < result.step);
  assert.ok(tone.samples.every(sample => Math.abs(sample) <= .10001));
  const pulse = monitorSignal("cadence", .07);
  assert.ok(pulse.samples.slice(240 * 16, 450 * 16).every(sample => sample === 0));
});
