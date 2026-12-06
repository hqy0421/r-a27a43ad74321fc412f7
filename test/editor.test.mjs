import test from 'node:test';
import assert from 'node:assert/strict';
import { framesPerMs, recordings, sampleRate, synthesize } from '../src/fixtures/catalog.mjs';
import { canonicalRanges, parseRange } from '../src/consent/ranges.mjs';
import { appendCut, layoutCuts, locateSource, moveCut } from '../src/edit/cuts.mjs';
import { compile, coverage, partition, render, waveform } from '../src/audio/mix.mjs';
import { prepareRelease } from '../src/release/wav.mjs';
import { initialDraft, restoreDrafts, serializeDrafts } from '../src/workspace/drafts.mjs';

const demo = {
  id: 'demo', durationMs: 8, tracks: [
    { id: 'a', speech: [[0, 6]] },
    { id: 'b', speech: [[2, 8]] }
  ]
};
const grants = { a: [[0, 3]], b: [[4, 7]] };
const stems = {
  a: new Float32Array(8 * framesPerMs).fill(0.125),
  b: new Float32Array(8 * framesPerMs).fill(0.25)
};
const single = [{ id: 'cut-1', start: 0, end: 8 }];

test('seconds accept millisecond precision and reject negative, malformed and empty ranges', () => {
  assert.deepEqual(parseRange('3.019', '3.02', 3020), [3019, 3020]);
  for (const [start, end] of [['', '1'], ['-1', '1'], ['1e0', '2'], ['0.0001', '1'], ['8', '8'], ['0', '9']]) {
    assert.throws(() => parseRange(start, end, 8000), RangeError);
  }
});

test('unsorted touching licenses produce a deterministic union without mutating inputs', () => {
  const input = [[4, 8], [1, 3], [3, 5], [10, 12]];
  assert.deepEqual(canonicalRanges(input, 12), [[1, 8], [10, 12]]);
  assert.deepEqual(input, [[4, 8], [1, 3], [3, 5], [10, 12]]);
});

test('overlap table distinguishes withheld speech from silence and preserves other voices', () => {
  const regions = partition(demo, grants);
  assert.deepEqual(regions.find(region => region.start === 2), {
    start: 2, end: 3, active: ['a', 'b'], kept: ['a'], blocked: ['b']
  });
  assert.deepEqual(coverage(compile(demo, grants, single)), {
    withAudio: 6, silenced: 2, withBlocked: 5
  });
});

test('sample immediately before and at each half-open edge agrees with a direct frame oracle', () => {
  const publicAudio = render(compile(demo, grants, single), stems);
  const original = render(compile(demo, grants, single, 'original'), stems);
  for (let i = 0; i < 8 * framesPerMs; i += 1) {
    const time = i / framesPerMs;
    const expected = (time < 3 ? 0.125 : 0) + (time >= 4 && time < 7 ? 0.25 : 0);
    const raw = (time < 6 ? 0.125 : 0) + (time >= 2 ? 0.25 : 0);
    assert.equal(publicAudio.samples[i], expected);
    assert.equal(original.samples[i], raw);
  }
});

test('two appearances of the same source keep distinct cut IDs after reordering', () => {
  let cuts = appendCut(single, [4, 6], 8);
  cuts = appendCut(cuts, [4, 6], 8);
  cuts = moveCut(cuts, 'cut-3', -1);
  const layout = layoutCuts(cuts);
  assert.deepEqual(layout.map(cut => cut.id), ['cut-1', 'cut-3', 'cut-2']);
  assert.deepEqual(locateSource(layout, 8), { id: 'cut-3', sourceMs: 4 });
  assert.deepEqual(locateSource(layout, 10), { id: 'cut-2', sourceMs: 4 });
  assert.equal(locateSource(layout, 12), null);
  assert.equal(render(compile(demo, grants, cuts), stems).samples[10 * framesPerMs], 0.25);
});

test('published WAV contains recent grants and precisely the samples in public audition', () => {
  const cuts = [{ id: 'cut-1', start: 2, end: 5 }, { id: 'cut-2', start: 0, end: 1 }];
  const next = { ...grants, a: [] };
  const release = prepareRelease(demo, { grants: next, cuts }, stems);
  const view = new DataView(release.bytes);
  const chunk = offset => String.fromCharCode(...new Uint8Array(release.bytes, offset, 4));
  assert.equal(release.filename, 'demo-public.wav');
  assert.equal(chunk(0), 'RIFF');
  assert.equal(chunk(8), 'WAVE');
  assert.equal(chunk(36), 'data');
  assert.equal(view.getUint16(22, true), 1);
  assert.equal(view.getUint32(24, true), sampleRate);
  assert.equal(view.getUint32(40, true), 4 * framesPerMs * 2);
  const audition = render(compile(demo, next, cuts), stems).samples;
  assert.equal(view.byteLength, 44 + audition.length * 2);
  for (let i = 0; i < audition.length; i += 1) {
    assert.equal(view.getInt16(44 + i * 2, true), Math.round(audition[i] * 32767));
  }
  assert.throws(() => prepareRelease(demo, { grants: next, cuts: [] }, stems), RangeError);
});

test('a needed but absent stem aborts release', () => {
  assert.throws(() => prepareRelease(demo, { grants, cuts: single }, { a: stems.a }), /完整声部/);
});

test('drafts recover cut order and isolate shared track names across recordings', () => {
  const drafts = restoreDrafts(recordings, null);
  drafts.window.grants.he = [[6000, 6600]];
  drafts.window.cuts.reverse();
  const roundTrip = restoreDrafts(recordings, serializeDrafts(drafts));
  assert.deepEqual(roundTrip, drafts);
  assert.deepEqual(roundTrip.ferry.grants.he, recordings[1].defaultGrants.he);
  drafts.window.grants.he = [[4000, 40500]];
  assert.throws(() => restoreDrafts(recordings, serializeDrafts(drafts)), RangeError);
  assert.throws(() => restoreDrafts(recordings, '{"version":1,"drafts":{}}'));
});

test('synthetic assets actually render bounded, audible public and original mixes for both projects', () => {
  for (const recording of recordings) {
    const stemMap = synthesize(recording);
    const { grants, cuts } = initialDraft(recording);
    const publicPeaks = waveform(render(compile(recording, grants, cuts), stemMap).samples, 200);
    const originalPeaks = waveform(render(compile(recording, grants, cuts, 'original'), stemMap).samples, 200);
    assert.ok(publicPeaks.some(peak => peak > 0.05));
    assert.ok(publicPeaks.every(peak => peak < 1));
    assert.ok(originalPeaks.some((peak, index) => peak > 0.05 && publicPeaks[index] === 0));
  }
});
