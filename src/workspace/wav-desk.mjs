import { sampleSummary } from "../audio/levels.mjs";
import { waveform } from "../audio/mix.mjs";
import { Player } from "../playback/player.mjs";
import { importedAudio, parsePcm } from "../release/read-wav.mjs";
import { button, dialogTitle, field, label, metric, node, populate, save, seconds, select, status, table } from "./widgets.mjs";

function picture(canvas, data) {
  const width = Math.round(canvas.clientWidth * window.devicePixelRatio);
  if (!width) return;
  canvas.width = width;
  const height = canvas.height;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#f1f5ec";
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = "#adc5b7";
  ctx.fillRect(0, height / 2, width, 1);
  const values = waveform(data, Math.min(width, 420));
  const stride = width / values.length;
  ctx.fillStyle = "#347560";
  for (const [index, point] of values.entries()) {
    const size = Math.min(height * .48, point * height * .45);
    ctx.fillRect(index * stride, height / 2 - size, Math.max(1, stride * .72), size * 2);
  }
}

export function wavDesk(dialog) {
  const file = field("file", "", { accept: ".wav,audio/wav,audio/x-wav" });
  const channel = select([]);
  const chart = node("canvas", undefined, { height: "120", class: "ft-checked-wave", role: "img", "aria-label": "文件所选声道波形" });
  const current = node("p", null, { role: "status" });
  const receipt = node("div", null, { class: "ft-stats" });
  const sections = node("div");
  const seen = node("div");
  const open = node("div", null, { class: "ft-fields" });
  let result;
  let filename;
  let generation = 0;
  let playing = 0;
  let selected;
  const player = new Player(
    (position) => status(current, "播放导入文件 " + seconds(position) + " 秒"),
    () => { stop.disabled = true; status(current, "导入文件试听结束。"); },
  );
  const stop = button("停止试听", halt);
  const play = button("试听所选声道", listen);
  const json = button("导出文件检查 JSON", () => {
    if (!result) return;
    const { tracks, ...metadata } = result;
    save("wav-file-inspection.json", JSON.stringify({ file: filename, ...metadata, channelChecks: tracks.map(samples => sampleSummary(samples)) },
      null, 2) + "\n", "application/json");
  });
  open.append(label("选择 WAV", file), label("试听声道", channel), play, stop, json);
  dialogTitle(dialog, "WAV 文件查看", "检查拿到的 PCM 文件格式、声道和采样。打开文件只用于这个面板。", () => {
    halt();
    dialog.close();
  });
  dialog.append(open, current, receipt, chart, sections, seen);
  const cancel = () => halt();
  dialog.addEventListener("cancel", cancel);
  dialog.addEventListener("close", () => dialog.removeEventListener("cancel", cancel), { once: true });

  function halt() {
    playing++;
    player.stop();
    stop.disabled = true;
    status(current, result ? "已载入 " + filename + "。" : "");
  }

  async function listen() {
    if (!result || !selected?.samples.length) return;
    const ticket = ++playing;
    stop.disabled = false;
    try {
      const started = await player.play(selected);
      if (ticket !== playing) return;
      if (!started) halt();
    } catch (error) {
      if (ticket === playing) {
        halt();
        status(current, error.message, true);
      }
    }
  }

  function draw() {
    if (!result) {
      receipt.replaceChildren();
      seen.replaceChildren();
      sections.replaceChildren();
      chart.hidden = play.disabled = stop.disabled = json.disabled = true;
      return;
    }
    selected = importedAudio(result, Number(channel.value));
    const measures = sampleSummary(selected.samples);
    chart.hidden = false;
    play.disabled = !selected.samples.length;
    json.disabled = false;
    receipt.replaceChildren(metric("声道", result.channels), metric("采样率", result.sampleRate + " Hz"),
      metric("每采样位数", result.bits), metric("时长（秒）", seconds(result.durationMs)), metric("总帧数", result.count));
    sections.replaceChildren(table(["数据块", "偏移字节", "长度字节"],
      result.chunks.map(chunk => [chunk.name, chunk.offset, chunk.length])));
    seen.replaceChildren(table(["峰值", "实际均方根", "数字零", "正负采样均值"], [[
      measures.peak.toFixed(5), measures.rms.toFixed(5), measures.zeros, measures.dc.toFixed(6),
    ]]));
    requestAnimationFrame(() => { if (dialog.open && chart.isConnected) picture(chart, selected.samples); });
  }

  channel.addEventListener("change", () => { halt(); draw(); });
  file.addEventListener("change", async () => {
    const choice = file.files[0];
    file.value = "";
    if (!choice) return;
    halt();
    const ticket = ++generation;
    try {
      if (choice.size > 16 * 1024 * 1024) throw new Error("请选择 16MB 内的 WAV 文件。");
      const decoded = parsePcm(await choice.arrayBuffer());
      if (ticket !== generation || !file.isConnected || !dialog.open) return;
      result = decoded;
      filename = choice.name;
      populate(channel, decoded.tracks.map((_, index) => [index, "声道 " + (index + 1)]), 0);
      draw();
      status(current, "已载入 " + filename + "。");
    } catch (error) {
      if (ticket === generation && file.isConnected) status(current, error.message, true);
    }
  });
  draw();
}
