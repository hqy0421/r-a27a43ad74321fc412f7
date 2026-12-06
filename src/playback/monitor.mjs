import { deviceDetails, monitorSignal } from "../audio/monitor.mjs";

export class Monitor {
  #device;
  #voice;
  #generation = 0;
  #interval;

  constructor(makeContext = () => new AudioContext()) {
    this.makeContext = makeContext;
  }

  async run(mode, gain, receive, finished) {
    this.stop();
    const ticket = this.#generation;
    const audio = monitorSignal(mode, gain);
    const device = this.#device ??= this.makeContext();
    await device.resume();
    if (ticket !== this.#generation || device.state === "closed") return null;
    if (device.state !== "running") throw new Error("浏览器音频尚未就绪，请点开始试音。");
    const buffer = device.createBuffer(1, audio.samples.length, audio.sampleRate);
    buffer.copyToChannel(audio.samples, 0);
    const node = device.createBufferSource();
    node.buffer = buffer;
    node.connect(device.destination);
    this.#voice = node;
    const start = device.currentTime;
    node.onended = () => {
      if (ticket !== this.#generation) return;
      clearInterval(this.#interval);
      this.#voice = undefined;
      node.disconnect();
      finished();
    };
    node.start(start);
    this.#interval = setInterval(() => {
      if (ticket === this.#generation) receive(Math.min(audio.durationMs, (device.currentTime - start) * 1000), audio.durationMs);
    }, 45);
    return deviceDetails(device);
  }

  stop() {
    this.#generation += 1;
    clearInterval(this.#interval);
    if (!this.#voice) return;
    this.#voice.onended = null;
    this.#voice.stop();
    this.#voice.disconnect();
    this.#voice = undefined;
  }

  dispose() {
    this.stop();
    if (this.#device && this.#device.state !== "closed") void this.#device.close().catch(() => {});
    this.#device = undefined;
  }
}
