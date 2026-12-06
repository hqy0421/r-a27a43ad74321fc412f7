const sizeOptions = new Set([256, 512, 1024, 2048, 4096]);

function fft(real, imaginary) {
  const length = real.length;
  for (let first = 1, second = 0; first < length; first++) {
    let bit = length >> 1;
    while (second & bit) {
      second ^= bit;
      bit >>= 1;
    }
    second ^= bit;
    if (first < second) [real[first], real[second]] = [real[second], real[first]];
  }
  for (let block = 2; block <= length; block *= 2) {
    const half = block / 2;
    for (let start = 0; start < length; start += block) {
      for (let index = 0; index < half; index++) {
        const angle = -2 * Math.PI * index / block;
        const c = Math.cos(angle);
        const s = Math.sin(angle);
        const left = start + index;
        const right = left + half;
        const re = c * real[right] - s * imaginary[right];
        const im = s * real[right] + c * imaginary[right];
        real[right] = real[left] - re;
        imaginary[right] = imaginary[left] - im;
        real[left] += re;
        imaginary[left] += im;
      }
    }
  }
}

export function frequencies(samples, rate, center, size) {
  if (!sizeOptions.has(size) || !Number.isFinite(center) || center < 0 || !Number.isInteger(rate) || rate <= 0) {
    throw new Error("频谱窗口与采样条件无效。");
  }
  const point = Math.round(center / 1000 * rate);
  if (point >= samples.length) throw new Error("所选时刻已超过音频。");
  const left = Math.max(0, Math.min(Math.max(0, samples.length - size), point - size / 2));
  const real = new Float64Array(size);
  const imaginary = new Float64Array(size);
  let sumGain = 0;
  for (let index = 0; index < size; index++) {
    const factor = .5 - .5 * Math.cos(2 * Math.PI * index / (size - 1));
    if (left + index < samples.length) {
      sumGain += factor;
      real[index] = samples[left + index] * factor;
    }
  }
  fft(real, imaginary);
  const bins = Array.from({ length: size / 2 + 1 }, (_, index) => ({
    hz: index * rate / size,
    amount: Math.hypot(real[index], imaginary[index]) * (index === 0 || index === size / 2 ? 1 : 2) /
      Math.max(sumGain, 1e-12),
  }));
  return {
    rate, window: size, step: rate / size, start: left * 1000 / rate,
    end: Math.min(samples.length, left + size) * 1000 / rate, bins,
  };
}

export function topPeaks(data, count = 8) {
  const output = [];
  for (let index = 1; index < data.bins.length - 1; index++) {
    const point = data.bins[index];
    if (point.amount <= 1e-5 || point.amount <= data.bins[index - 1].amount || point.amount <= data.bins[index + 1].amount) continue;
    output.push(point);
  }
  return output.sort((a, b) => b.amount - a.amount || a.hz - b.hz).slice(0, count);
}

export function frequencyBands(data) {
  const edges = [0, 125, 250, 500, 1000, 2000, 4000, data.rate / 2].filter((value, index, all) => index === 0 || value > all[index - 1]);
  return edges.slice(1).map((last, index) => {
    const first = edges[index];
    const content = data.bins.filter(row => first <= row.hz && (row.hz < last || last === data.rate / 2 && row.hz === last));
    const actual = content.reduce((sum, row) => sum + row.amount ** 2, 0);
    return { first, last, amount: Math.sqrt(actual), bins: content.length };
  });
}
