import { compile, render } from '../audio/mix.mjs';

export function encodeWav({ samples, sampleRate }) {
  const dataLength = 2 * samples.length;
  const bytes = new ArrayBuffer(44 + dataLength);
  const view = new DataView(bytes);
  const tag = (offset, value) => {
    for (let index = 0; index < value.length; index += 1) view.setUint8(offset + index, value.charCodeAt(index));
  };
  tag(0, 'RIFF');
  view.setUint32(4, 36 + dataLength, true);
  tag(8, 'WAVE');
  tag(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  tag(36, 'data');
  view.setUint32(40, dataLength, true);
  for (let index = 0; index < samples.length; index += 1) {
    const value = Math.min(1, Math.max(-1, samples[index]));
    view.setInt16(44 + 2 * index, Math.round(value * (value < 0 ? 32768 : 32767)), true);
  }
  return bytes;
}

export function prepareRelease(recording, draft, stems) {
  const plan = compile(recording, draft.grants, draft.cuts);
  if (!plan.durationMs) throw new RangeError('成片里至少需要一个摘录。');
  return { filename: recording.id + '-public.wav', bytes: encodeWav(render(plan, stems)) };
}

export function downloadRelease(release) {
  const url = URL.createObjectURL(new Blob([release.bytes], { type: 'audio/wav' }));
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = release.filename;
  try {
    anchor.click();
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 15000);
  }
}
