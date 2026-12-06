import { normalizeGrants } from '../consent/ranges.mjs';
import { normalizeCuts } from '../edit/cuts.mjs';

export const storageKey = 'foldtone.drafts.v1';

export function initialDraft(recording) {
  return {
    grants: normalizeGrants(recording, recording.defaultGrants),
    cuts: recording.defaultCuts.map(([start, end], index) => ({ id: 'cut-' + (index + 1), start, end }))
  };
}

export function restoreDrafts(recordings, raw) {
  if (raw === null) {
    return Object.fromEntries(recordings.map(recording => [recording.id, initialDraft(recording)]));
  }
  const saved = JSON.parse(raw);
  if (!saved || saved.version !== 1 || !saved.drafts || Array.isArray(saved.drafts)
      || typeof saved.drafts !== 'object') {
    throw new Error('草稿格式无法识别。');
  }
  return Object.fromEntries(recordings.map(recording => {
    const draft = saved.drafts[recording.id];
    if (!draft || !draft.grants || typeof draft.grants !== 'object' || Array.isArray(draft.grants)) {
      throw new Error('录音缺少有效草稿。');
    }
    return [recording.id, {
      grants: normalizeGrants(recording, draft.grants),
      cuts: normalizeCuts(draft.cuts, recording.durationMs)
    }];
  }));
}

export function serializeDrafts(drafts) {
  return JSON.stringify({ version: 1, drafts });
}
