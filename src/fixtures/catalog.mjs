export const sampleRate = 16000;
export const framesPerMs = sampleRate / 1000;

export const recordings = [
  {
    id: 'window', title: '木窗访谈', description: '木匠学徒回忆旧街的窗格与街坊。',
    durationMs: 24000,
    tracks: [
      { id: 'qin', name: '阿芹', role: '访谈', color: '#9a6131', pitch: 178,
        speech: [[700, 4800], [7500, 11600], [18000, 23000]] },
      { id: 'zhou', name: '老周', role: '受访', color: '#3c846e', pitch: 111,
        speech: [[3500, 7100], [9000, 14300], [15200, 20300]] },
      { id: 'he', name: '小禾', role: '补述', color: '#645bad', pitch: 237,
        speech: [[5700, 7200], [10200, 12500], [20700, 23200]] }
    ],
    defaultGrants: { qin: [[0, 3600], [18200, 24000]], zhou: [[3500, 7000], [9000, 13000]], he: [] },
    defaultCuts: [[0, 7200], [8800, 14400], [18000, 24000]]
  },
  {
    id: 'ferry', title: '最后一班渡船', description: '几位过渡客谈到码头迁移前的记忆。',
    durationMs: 21000,
    tracks: [
      { id: 'jing', name: '景叔', role: '受访', color: '#3c846e', pitch: 126,
        speech: [[400, 4300], [6500, 11900], [15900, 19900]] },
      { id: 'he', name: '小禾', role: '访谈', color: '#645bad', pitch: 225,
        speech: [[2600, 5400], [10100, 13000], [17200, 20500]] },
      { id: 'lu', name: '阿陆', role: '补述', color: '#9a6131', pitch: 153,
        speech: [[6900, 9000], [12700, 14800], [18300, 20900]] }
    ],
    defaultGrants: { jing: [[400, 4300], [7000, 10300]], he: [[2600, 3900], [18200, 21000]], lu: [] },
    defaultCuts: [[0, 5500], [6400, 15000], [17200, 21000]]
  }
];

function syllable(time, pitch, spanIndex, trackIndex) {
  const rhythm = 3.3 + trackIndex * 0.7;
  const beat = time * rhythm;
  const phase = beat - Math.floor(beat);
  const envelope = Math.sin(Math.PI * phase) ** 1.6;
  const base = time * pitch + Math.sin(time * 9 + spanIndex) * 0.8;
  const fundamental = Math.sin(2 * Math.PI * base);
  const harmonics = 0.45 * Math.sin(4 * Math.PI * base + phase) + 0.22 * Math.sin(6 * Math.PI * base);
  return 0.18 * envelope * (fundamental + harmonics);
}

export function synthesize(recording) {
  const frames = recording.durationMs * framesPerMs;
  return Object.fromEntries(recording.tracks.map((track, trackIndex) => {
    const pcm = new Float32Array(frames);
    for (const [spanIndex, [start, end]] of track.speech.entries()) {
      const first = start * framesPerMs;
      const last = end * framesPerMs;
      for (let i = first; i < last; i += 1) {
        const skirt = Math.min(1, (i - first) / 180, (last - i) / 180);
        pcm[i] = skirt * syllable((i - first) / sampleRate, track.pitch, spanIndex, trackIndex);
      }
    }
    return [track.id, pcm];
  }));
}
