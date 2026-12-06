import { covers } from "./ranges.mjs";

function borders(first, second, active) {
  const marks = new Set([...first, ...second, ...active].flat());
  return [...marks].sort((a, b) => a - b);
}

function changed(earlier, later, speech) {
  const fences = borders(earlier, later, speech);
  const spans = [];
  for (const [index, first] of fences.slice(0, -1).entries()) {
    const end = fences[index + 1];
    const old = covers(earlier, first);
    const current = covers(later, first);
    if (old === current) continue;
    const state = current ? "added" : "removed";
    const audible = covers(speech, first);
    const previous = spans.at(-1);
    if (previous && previous.end === first && previous.state === state && previous.audible === audible) {
      previous.end = end;
    } else {
      spans.push({ start: first, end, state, audible });
    }
  }
  return spans;
}

export function permissionDiff(recording, before, after) {
  return recording.tracks.map(track => {
    const spans = changed(before.grants[track.id], after.grants[track.id], track.speech);
    const length = state => spans.filter(row => row.state === state && row.audible)
      .reduce((sum, row) => sum + row.end - row.start, 0);
    return { id: track.id, name: track.name, spans, newlyAllowed: length("added"), takenAway: length("removed") };
  });
}
