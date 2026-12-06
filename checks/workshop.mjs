import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import net from 'node:net';

async function until(predicate, description) {
  for (let attempt = 0; attempt < 100; attempt++) {
    if (await predicate()) return;
    await delay(70);
  }
  throw new Error('Timed out: ' + description);
}

async function connect(child) {
  let info = '';
  let failure;
  child.stderr.on('data', chunk => { info += chunk; });
  child.once('error', error => { failure = error; });
  await until(() => {
    if (failure) throw failure;
    return info.includes('DevTools listening on ws://127.0.0.1:');
  }, 'local browser started');
  const port = /DevTools listening on ws:\/\/127\.0\.0\.1:(\d+)/.exec(info)[1];
  const tabs = await (await fetch('http://127.0.0.1:' + port + '/json/list')).json();
  const socket = new WebSocket(tabs.find(item => item.type === 'page').webSocketDebuggerUrl);
  await once(socket, 'open');
  let sequence = 0;
  const pending = new Map();
  socket.addEventListener('message', event => {
    const result = JSON.parse(event.data);
    if (pending.has(result.id)) pending.get(result.id)(result);
  });
  async function send(method, params = {}) {
    const id = ++sequence;
    let timer;
    const reply = await new Promise((resolve, reject) => {
      timer = setTimeout(() => reject(new Error('Browser request timed out: ' + method)), 8_000);
      pending.set(id, resolve);
      socket.send(JSON.stringify({ id, method, params }));
    }).finally(() => {
      clearTimeout(timer);
      pending.delete(id);
    });
    if (reply.error) throw new Error(reply.error.message);
    return reply.result;
  }
  return {
    close: () => socket.close(), send,
    async evaluate(action) {
      const outcome = await send('Runtime.evaluate', {
        expression: '(' + action.toString() + ')()', returnByValue: true, awaitPromise: true,
      });
      if (outcome.exceptionDetails) throw new Error(outcome.exceptionDetails.exception?.description ?? outcome.exceptionDetails.text);
      return outcome.result.value;
    },
  };
}

const temporary = await mkdtemp(join(tmpdir(), "foldtone-browser-"));
const probe = net.createServer();
probe.listen(0, "127.0.0.1");
await once(probe, "listening");
const port = probe.address().port;
await new Promise((resolve, reject) => probe.close(error => error ? reject(error) : resolve()));
const origin = "http://127.0.0.1:" + port;
const server = spawn(process.execPath, ["server.mjs"], {
  env: { ...process.env, HOST: "127.0.0.1", PORT: String(port) }, stdio: "ignore",
});
const stoppedServer = new Promise(resolve => server.once("close", resolve));
const browser = spawn(process.env.CHROMIUM_BIN ?? "chromium", [
  "--headless", "--disable-gpu", "--remote-debugging-port=0", "--remote-debugging-address=127.0.0.1",
  "--autoplay-policy=no-user-gesture-required", "--user-data-dir=" + join(temporary, "profile"), "about:blank",
], { stdio: ["ignore", "ignore", "pipe"] });
const stoppedBrowser = new Promise(resolve => browser.once("close", resolve));
let page;
try {
  await until(async () => { try { return (await fetch(origin)).ok; } catch { return false; } }, "local editor server");
  page = await connect(browser);
  const evaluate = page.evaluate;
  await page.send("Emulation.setDeviceMetricsOverride", { width: 392, height: 840, deviceScaleFactor: 2, mobile: true });
  await page.send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 1 });
  await page.send("Page.navigate", { url: origin });
  await until(() => evaluate(() => navigator.serviceWorker.controller && document.querySelector("#grants .track")), "application and offline shell ready");
  await evaluate(() => document.querySelector("#tool-wave").click());
  await evaluate(() => {
    const modal = document.querySelector("dialog");
    const [start, end] = modal.querySelectorAll("form input");
    start.value = "1.200";
    end.value = "2.600";
    modal.querySelector("form").requestSubmit();
    [...modal.querySelectorAll("button")].find(button => button.textContent === "带着选区试听发布音").click();
  });
  await until(() => evaluate(() => document.querySelector("#status").textContent.includes("播放中")), "actual published audio playback");
  assert.deepEqual(await evaluate(() => [document.querySelector("#clip-start").value, document.querySelector("#clip-end").value]), ["1.200", "2.600"]);
  await evaluate(() => {
    document.querySelector("#tool-bookmarks").click();
    const form = document.querySelector("dialog form");
    form.querySelector("input").value = "剪辑定位";
    form.requestSubmit();
  });
  assert.match(await evaluate(() => document.querySelector("dialog tbody").textContent), /剪辑定位/);
  await evaluate(() => {
    document.querySelector("dialog").close();
    document.querySelector("#tool-levels").click();
  });
  assert.match(await evaluate(() => document.querySelector("dialog").textContent), /输出电平检查/);
  await evaluate(() => {
    document.querySelector("dialog").close();
    document.querySelector("#tool-spectrum").click();
  });
  assert.match(await evaluate(() => document.querySelector("dialog").textContent), /各频带幅度/);
  await evaluate(async () => {
    document.querySelector("dialog").close();
    document.querySelector("#tool-wav").click();
    const { recordings, synthesize } = await import("/src/fixtures/catalog.mjs");
    const { initialDraft } = await import("/src/workspace/drafts.mjs");
    const { prepareRelease } = await import("/src/release/wav.mjs");
    const first = recordings[0];
    const { bytes } = prepareRelease(first, initialDraft(first), synthesize(first));
    const transfer = new DataTransfer();
    transfer.items.add(new File([bytes], "clip.wav", { type: "audio/wav" }));
    const input = document.querySelector("dialog input[type=file]");
    input.files = transfer.files;
    input.dispatchEvent(new Event("change"));
  });
  await until(() => evaluate(() => document.querySelector("dialog").textContent.includes("16000 Hz")), "real PCM file readback");
  await evaluate(() => document.querySelector("dialog").close());
  server.kill();
  await stoppedServer;
  await assert.rejects(fetch(origin));
  await page.send("Page.navigate", { url: origin + "/?reopen=offline" });
  await until(() => evaluate(() => location.search === "?reopen=offline" &&
    !!document.querySelector("#grants .track")), "editor reopens after server stops");
  await evaluate(() => document.querySelector("#tool-bookmarks").click());
  assert.match(await evaluate(() => document.querySelector("dialog tbody").textContent), /剪辑定位/);
  console.log("FoldTone · mobile waveform, real audio, bookmarks, spectrum, WAV readback and offline reopen passed.");
} finally {
  page?.close();
  browser.kill();
  if (server.exitCode === null && server.signalCode === null) server.kill();
  await Promise.all([stoppedServer, stoppedBrowser]);
  await rm(temporary, { recursive: true, force: true, maxRetries: 8 });
}

