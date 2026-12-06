import { locateSource } from '../edit/cuts.mjs';

export class Player {
  #context;
  #active;
  #epoch = 0;
  #frame;

  constructor(onPosition, onFinish, makeContext = () => new AudioContext()) {
    this.onPosition = onPosition;
    this.onFinish = onFinish;
    this.makeContext = makeContext;
  }

  stop() {
    this.#epoch += 1;
    cancelAnimationFrame(this.#frame);
    if (!this.#active) return;
    this.#active.onended = null;
    this.#active.stop();
    this.#active.disconnect();
    this.#active = null;
  }

  async play(audio) {
    this.stop();
    const epoch = this.#epoch;
    if (!audio.samples.length) return false;
    try {
      const context = this.#context ??= this.makeContext();
      await context.resume();
      if (epoch !== this.#epoch) return false;
      if (context.state !== 'running') throw new Error('音频设备未就绪。');
      const buffer = context.createBuffer(1, audio.samples.length, audio.sampleRate);
      buffer.copyToChannel(audio.samples, 0);
      const source = context.createBufferSource();
      source.buffer = buffer;
      source.connect(context.destination);
      source.onended = () => {
        if (epoch !== this.#epoch) return;
        cancelAnimationFrame(this.#frame);
        source.disconnect();
        this.#active = null;
        this.onFinish();
      };
      const start = context.currentTime;
      source.start(start);
      this.#active = source;
      const tick = () => {
        if (epoch !== this.#epoch || !this.#active) return;
        const elapsed = Math.min(audio.durationMs, (context.currentTime - start) * 1000);
        this.onPosition(elapsed, locateSource(audio.layout, elapsed));
        this.#frame = requestAnimationFrame(tick);
      };
      tick();
      return true;
    } catch (error) {
      if (epoch !== this.#epoch) return false;
      this.stop();
      throw error;
    }
  }
}
