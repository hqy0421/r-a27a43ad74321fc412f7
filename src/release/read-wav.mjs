const MAX_SIZE = 16 * 1024 * 1024;

function marker(view, offset) {
  return String.fromCharCode(view.getUint8(offset), view.getUint8(offset + 1), view.getUint8(offset + 2), view.getUint8(offset + 3));
}

function header(view, offset, length) {
  if (length < 16) throw new Error("WAV 缺少格式字段。");
  return {
    format: view.getUint16(offset, true),
    channels: view.getUint16(offset + 2, true),
    sampleRate: view.getUint32(offset + 4, true),
    byteRate: view.getUint32(offset + 8, true),
    blockAlign: view.getUint16(offset + 12, true),
    bits: view.getUint16(offset + 14, true),
  };
}

export function parsePcm(buffer) {
  if (!(buffer instanceof ArrayBuffer) || buffer.byteLength < 44 || buffer.byteLength > MAX_SIZE) {
    throw new Error("请选择 16MB 内的 PCM WAV 文件。");
  }
  const view = new DataView(buffer);
  if (marker(view, 0) !== "RIFF" || marker(view, 8) !== "WAVE") throw new Error("文件不是 RIFF/WAVE。");
  if (view.getUint32(4, true) + 8 !== buffer.byteLength) throw new Error("WAV 容器长度与文件不一致。");
  const chunks = [];
  let format;
  let audio;
  for (let offset = 12; offset < buffer.byteLength;) {
    if (offset + 8 > buffer.byteLength) throw new Error("文件在数据块头中断。");
    if (chunks.length >= 100) throw new Error("WAV 数据块过多。");
    const name = marker(view, offset);
    const length = view.getUint32(offset + 4, true);
    const start = offset + 8;
    if (start + length + (length % 2) > buffer.byteLength) throw new Error("WAV 数据块被截断。");
    chunks.push({ name, length, offset });
    if (name === "fmt ") {
      if (format) throw new Error("检测到重复的格式块。");
      format = header(view, start, length);
    } else if (name === "data") {
      if (audio) throw new Error("检测到重复的音频块。");
      audio = { start, length };
    }
    offset = start + length + (length % 2);
  }
  if (!format || !audio) throw new Error("WAV 需要一个格式块和一个音频块。");
  const { channels, sampleRate, bits, blockAlign, byteRate } = format;
  if (format.format !== 1 || ![1, 2].includes(channels) || bits !== 16 ||
      sampleRate < 8000 || sampleRate > 96000 || blockAlign !== channels * 2 ||
      byteRate !== sampleRate * blockAlign || audio.length % blockAlign) {
    throw new Error("仅查看结构完好的 16 位单声道或立体声 PCM。");
  }
  const count = audio.length / blockAlign;
  const tracks = Array.from({ length: channels }, () => new Float32Array(count));
  for (let frame = 0; frame < count; frame++) {
    for (let channel = 0; channel < channels; channel++) {
      const reading = view.getInt16(audio.start + frame * blockAlign + channel * 2, true);
      tracks[channel][frame] = Math.abs(reading) === 32768 ? -1 : reading / 32767;
    }
  }
  return { ...format, count, durationMs: count * 1000 / sampleRate, chunks, tracks };
}

export function importedAudio(data, channel) {
  const samples = data.tracks[channel];
  if (!samples) throw new Error("没有这个声道。");
  return { sampleRate: data.sampleRate, samples, durationMs: data.durationMs, layout: [] };
}
