import { compile, partition } from "../audio/mix.mjs";

function voiceTotals(tracks, regions) {
  const counts = new Map(tracks.map(track => [track.id, {
    id: track.id, name: track.name, color: track.color,
    audible: 0, retained: 0, blocked: 0, appearances: 0,
  }]));
  for (const region of regions) {
    const duration = region.end - region.start;
    for (const id of region.active) counts.get(id).audible += duration;
    for (const id of region.kept) counts.get(id).retained += duration;
    for (const id of region.blocked) counts.get(id).blocked += duration;
  }
  for (const [id, row] of counts) {
    row.appearances = new Set(regions.filter(region => region.active.includes(id))
      .map(region => region.cutId ?? "source")).size;
  }
  return [...counts.values()];
}

function area(rows) {
  const summary = { empty: 0, retained: 0, blockedOnly: 0, mixed: 0 };
  for (const group of rows) {
    const span = group.end - group.start;
    if (!group.active.length) summary.empty += span;
    else if (!group.kept.length) summary.blockedOnly += span;
    else if (group.blocked.length) summary.mixed += span;
    else summary.retained += span;
  }
  return summary;
}

export function inspectPermission(recording, draft) {
  const output = compile(recording, draft.grants, draft.cuts);
  const original = partition(recording, draft.grants);
  return {
    id: recording.id,
    recording: recording.title,
    source: { tracks: voiceTotals(recording.tracks, original), duration: recording.durationMs, groups: area(original) },
    released: { tracks: voiceTotals(recording.tracks, output.regions), duration: output.durationMs, groups: area(output.regions) },
    segments: output.layout.map(cut => {
      const selected = output.regions.filter(region => region.cutId === cut.id);
      return { ...cut, groups: area(selected), tracks: voiceTotals(recording.tracks, selected) };
    }),
  };
}

export function filterSegments(report, { speaker = "", quality = "" } = {}) {
  return report.segments.filter(row => {
    if (speaker && !row.tracks.some(track => track.id === speaker && track.audible > 0)) return false;
    return !quality || row.groups[quality] > 0;
  });
}
