import { toneModes } from "../audio/monitor.mjs";
import { Monitor } from "../playback/monitor.mjs";
import { button, dialogTitle, field, label, metric, node, seconds, select, status, table } from "./widgets.mjs";

const key = "foldtone.monitor-history.v1";

function delay(value) {
  return value === null ? "浏览器未报告" : (value * 1000).toFixed(1) + " 毫秒";
}

function history(storage) {
  const raw = storage.getItem(key);
  if (raw === null) return [];
  if (raw.length > 18000) throw new Error("试音记录大于本机存储上限。");
  const rows = JSON.parse(raw);
  if (!Array.isArray(rows) || rows.length > 10 || rows.some(item => !Object.hasOwn(toneModes, item.mode) ||
      !["通过", "偏响", "太轻", "听不到", "断续"].includes(item.result) ||
      typeof item.saved !== "string" || !Number.isFinite(Date.parse(item.saved)) ||
      !Number.isFinite(item.volume) || item.volume < 0 || item.volume > 20 ||
      typeof item.note !== "string" || item.note.length > 90)) throw new Error("无法识别试音记录。");
  return rows;
}

export function monitorDesk(dialog, storage = localStorage) {
  const monitor = new Monitor();
  const mode = select(Object.entries(toneModes).map(([key, data]) => [key, data.caption]));
  const gain = field("range", 7, { min: 0, max: 20, step: 1 });
  const gainLabel = node("output", "7%");
  const result = select(["通过", "偏响", "太轻", "听不到", "断续"].map(name => [name, name]));
  const memo = field("text", "", { maxlength: 90 });
  const device = node("div", null, { class: "ft-stats" });
  const current = node("p", null, { role: "status" });
  const record = node("p", null, { role: "status" });
  const log = node("div");
  const controls = node("div", null, { class: "ft-actions" });
  const notes = node("form", null, { class: "ft-fields" });
  const progress = node("progress", "0", { max: "1", value: "0", "aria-label": "本次试音进度" });
  const start = button("开始试音", play, "primary");
  const end = button("停止", stop);
  const commit = node("button", "登记试音结果", { type: "submit" });
  commit.disabled = true;
  end.disabled = true;
  gain.addEventListener("input", () => { gainLabel.value = gain.value + "%"; });
  const volume = label("音量", gain);
  volume.append(gainLabel);
  controls.append(label("信号", mode), volume, start, end);
  notes.append(label("听到的结果", result), label("备注", memo), commit);
  dialogTitle(dialog, "监听设备试音", "用低音量的合成音检查当前设备。设备记录与剪辑稿各自保存。", () => {
    monitor.dispose();
    dialog.close();
  });
  dialog.append(controls, progress, current, device, notes, record, log);
  let last;
  let token = 0;
  function stop() {
    token++;
    monitor.stop();
    end.disabled = true;
    progress.value = 0;
    status(current, "已停止试音。");
  }

  async function play() {
    const generation = ++token;
    const signal = mode.value;
    const volume = gain.valueAsNumber;
    last = { mode: signal, volume };
    commit.disabled = false;
    progress.value = 0;
    end.disabled = false;
    status(current, "正在准备试音…");
    try {
      const hardware = await monitor.run(signal, volume / 100, (position, total) => {
        progress.value = position / total;
        status(current, "播放 " + seconds(position) + " / " + seconds(total) + " 秒");
      }, () => {
        if (generation !== token || !current.isConnected) return;
        progress.value = 1;
        end.disabled = true;
        status(current, "试音完成，可登记听到的情况。");
      });
      if (generation !== token || !hardware || !current.isConnected) return;
      device.replaceChildren(metric("当前采样率", hardware.sampleRate + " Hz"), metric("基础延迟", delay(hardware.baseDelay)),
        metric("输出延迟", delay(hardware.outputDelay)));
    } catch (error) {
      if (generation !== token) return;
      end.disabled = true;
      status(current, error.message, true);
    }
  }

  function drawLog() {
    const prior = history(storage);
    log.replaceChildren(node("h3", "本机试音记录"));
    if (!prior.length) log.append(node("p", "还没有保存试音结果。"));
    else log.append(table(["登记时间", "信号", "音量", "结果", "备注"], prior.map(item => [
      new Date(item.saved).toLocaleString(), toneModes[item.mode].caption, item.volume + "%", item.result, item.note || "—",
    ])));
  }

  notes.addEventListener("submit", event => {
    event.preventDefault();
    if (!last) return;
    try {
      const next = { ...last, saved: new Date().toISOString(), result: result.value, note: memo.value.trim() };
      storage.setItem(key, JSON.stringify([next, ...history(storage)].slice(0, 10)));
      drawLog();
      memo.value = "";
      status(record, "试音结果已登记。");
    } catch (error) {
      status(record, error.message, true);
    }
  });
  dialog.addEventListener("cancel", () => monitor.dispose(), { once: true });
  try {
    drawLog();
  } catch (error) {
    status(record, error.message, true);
  }
}
