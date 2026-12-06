import assert from "node:assert/strict";
import test from "node:test";
import { compile, render } from "../src/audio/mix.mjs";
import { framesPerMs, recordings, sampleRate, synthesize } from "../src/fixtures/catalog.mjs";
import { parsePcm } from "../src/release/read-wav.mjs";
import { encodeWav } from "../src/release/wav.mjs";
import { defaultVolumeLimitSeconds, planVolumes, prepareVolumes } from "../src/release/volumes.mjs";
import { initialDraft } from "../src/workspace/drafts.mjs";

function waveformInts(recording, draft, stems) {
  const bytes = encodeWav(render(compile(recording, draft.grants, draft.cuts), stems));
  const view = new DataView(bytes);
  const ints = [];
  for (let offset = 44; offset < bytes.byteLength; offset += 2) ints.push(view.getInt16(offset, true));
  return ints;
}

function joinedInts(files) {
  const ints = [];
  for (const file of files) {
    const parsed = parsePcm(file.bytes);
    for (const sample of parsed.tracks[0]) ints.push(Math.round(sample * 32767));
  }
  return ints;
}

test("volumes are numbered in order and concatenate back to the release sample by sample", () => {
  for (const recording of recordings) {
    const draft = initialDraft(recording);
    const stems = synthesize(recording);
    const expected = waveformInts(recording, draft, stems);
    for (const limitMs of [1000, 3000, 6000, 7000, 9000, defaultVolumeLimitSeconds * 1000, 120000]) {
      const release = prepareVolumes(recording, draft, stems, limitMs);
      assert.equal(release.files.length, release.volumes.length);
      release.files.forEach((file, index) => {
        assert.equal(file.index, index);
        assert.match(file.name, new RegExp("^" + recording.id + "-public-" + String(index + 1).padStart(2, "0") + "\\.wav$"));
        assert.equal(parsePcm(file.bytes).sampleRate, sampleRate);
        assert.equal(file.durationMs, file.end - file.start);
      });
      assert.deepEqual(joinedInts(release.files), expected);
      const total = release.volumes.reduce((sum, volume) => sum + volume.duration, 0);
      assert.equal(total, compile(recording, draft.grants, draft.cuts).durationMs);
      for (let index = 1; index < release.volumes.length; index += 1) {
        assert.equal(release.volumes[index].start, release.volumes[index - 1].end);
      }
      for (const volume of release.volumes) {
        if (!volume.oversized) assert.ok(volume.duration <= limitMs);
      }
    }
  }
});

test("a cut waits for overlapping voices to both stop and never splits a line", () => {
  const recording = {
    id: "duo", durationMs: 9000,
    tracks: [
      { id: "a", name: "甲", speech: [[0, 5000]] },
      { id: "b", name: "乙", speech: [[1000, 3000], [6000, 8000]] }
    ]
  };
  const draft = { grants: { a: [[0, 9000]], b: [[0, 9000]] },
    cuts: [{ id: "cut-1", start: 0, end: 9000 }] };
  // 乙 stops at 3000 but 甲 is still speaking; the earliest legal stop is 5000.
  const plan = planVolumes(recording, draft, 3000);
  assert.deepEqual(plan.volumes.map(volume => [volume.start, volume.end, volume.oversized]),
    [[0, 5000, true], [5000, 8000, false], [8000, 9000, false]]);
  assert.equal(plan.exceptions.length, 1);
  assert.deepEqual(plan.exceptions[0].passages.map(row => [row.outputStart, row.outputEnd, row.voices]),
    [[0, 5000, ["甲", "乙"]]]);

  const together = {
    id: "together", durationMs: 7000,
    tracks: [
      { id: "a", name: "甲", speech: [[0, 5000]] },
      { id: "b", name: "乙", speech: [[2000, 6000]] }
    ]
  };
  const joint = planVolumes(together, { grants: { a: [[0, 7000]], b: [[0, 7000]] },
    cuts: [{ id: "cut-1", start: 0, end: 7000 }] }, 3000);
  // 3000 is inside both overlapping lines, so it is not a stop at all.
  assert.deepEqual(joint.volumes.map(volume => [volume.start, volume.end, volume.oversized]),
    [[0, 6000, true], [6000, 7000, false]]);
});

test("a cut can back off from the limit and settle at a line that just ended", () => {
  const recording = {
    id: "back", durationMs: 5000,
    tracks: [{ id: "a", name: "甲", speech: [[0, 5000]] }]
  };
  const draft = { grants: { a: [[0, 5000]] }, cuts: [{ id: "cut-1", start: 0, end: 5000 }] };
  // 4000 lies inside 甲's one unbroken line, so the volume retreats to 0... no:
  // there is no earlier clear point, the line runs to the release end at 5000.
  const plan = planVolumes(recording, draft, 4000);
  assert.deepEqual(plan.volumes.map(volume => [volume.start, volume.end]), [[0, 5000]]);

  const quiet = {
    id: "quiet", durationMs: 8000,
    tracks: [
      { id: "a", name: "甲", speech: [[0, 2000]] },
      { id: "b", name: "乙", speech: [[5000, 7000]] }
    ]
  };
  const staged = planVolumes(quiet, { grants: { a: [[0, 8000]], b: [[0, 8000]] },
    cuts: [{ id: "cut-1", start: 0, end: 8000 }] }, 4000);
  // 4000 is inside the silent stretch, so it is taken exactly; 8000 closes the file.
  assert.deepEqual(staged.volumes.map(volume => [volume.start, volume.end]), [[0, 4000], [4000, 8000]]);
  assert.deepEqual(staged.exceptions, []);
});

test("an exact limit may end on a line edge", () => {
  const recording = {
    id: "edge", durationMs: 4000,
    tracks: [{ id: "a", name: "甲", speech: [[0, 3000]] }, { id: "b", name: "乙", speech: [[3000, 3500]] }]
  };
  const draft = { grants: { a: [[0, 4000]], b: [[0, 4000]] },
    cuts: [{ id: "cut-1", start: 0, end: 4000 }] };
  const plan = planVolumes(recording, draft, 3000);
  assert.deepEqual(plan.volumes.map(volume => [volume.start, volume.end, volume.oversized]),
    [[0, 3000, false], [3000, 4000, false]]);
  assert.deepEqual(plan.exceptions, []);
});

test("an uncuttable passage longer than the limit is reported with its excerpts and kept whole", () => {
  const recording = recordings[0];
  const draft = initialDraft(recording);
  const stems = synthesize(recording);
  const release = prepareVolumes(recording, draft, stems, 6000);
  assert.equal(release.exceptions.length, 1);
  const [exception] = release.exceptions;
  assert.equal(exception.duration, 6300);
  assert.ok(exception.duration > exception.limitMs);
  assert.deepEqual(exception.excerpts.map(row => row.id), ["cut-1"]);
  assert.deepEqual(exception.passages.map(row => [row.outputStart, row.outputEnd]), [[700, 7000]]);
  assert.deepEqual(exception.passages[0].voices, ["阿芹", "老周"]);
  assert.deepEqual(release.volumes[exception.index],
    { index: 1, start: 700, end: 7000, duration: 6300, oversized: true });
});

test("bad limits and empty releases are refused", () => {
  const recording = recordings[0];
  const draft = initialDraft(recording);
  for (const limitMs of [0, -1, 1.5, 3000.5, "3000", NaN]) {
    assert.throws(() => planVolumes(recording, draft, limitMs), RangeError);
  }
  assert.throws(() => planVolumes(recording, { grants: draft.grants, cuts: [] }, 3000), /至少需要/);
  assert.throws(() => prepareVolumes(recording, draft, {}, 3000), /完整声部/);
});

test("volumes split on whole samples even when the limit is not a whole sample count", () => {
  const recording = recordings[1];
  const draft = initialDraft(recording);
  const stems = synthesize(recording);
  for (const limitMs of [1, 2, 3, 7, 13, 17, 29]) {
    const release = prepareVolumes(recording, draft, stems, limitMs);
    for (const file of release.files) {
      assert.equal((file.end - file.start) * framesPerMs, parsePcm(file.bytes).count);
    }
    assert.deepEqual(joinedInts(release.files), waveformInts(recording, draft, stems));
  }
});
