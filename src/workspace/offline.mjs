export function setupOffline(notice, update, save) {
  if (!("serviceWorker" in navigator) || !globalThis.isSecureContext) {
    notice.textContent = "在线剪辑";
    update.hidden = true;
    return;
  }
  let registration;
  let applying = false;
  const draw = () => {
    const waiting = registration?.waiting;
    update.hidden = !waiting;
    if (!navigator.onLine) notice.textContent = "离线剪辑";
    else if (navigator.serviceWorker.controller) notice.textContent = "已备离线";
    else notice.textContent = "准备离线…";
  };
  const watch = worker => worker?.addEventListener("statechange", draw);
  update.addEventListener("click", () => {
    if (!registration?.waiting || !save()) return;
    update.disabled = applying = true;
    registration.waiting.postMessage({ apply: "foldtone-shell" });
  });
  window.addEventListener("offline", draw);
  window.addEventListener("online", draw);
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (applying) location.reload();
    else draw();
  });
  navigator.serviceWorker.register("/worker.mjs", { type: "module" }).then(value => {
    registration = value;
    registration.addEventListener("updatefound", () => watch(registration.installing));
    watch(registration.installing);
    draw();
  }).catch(() => { notice.textContent = "离线准备失败 · 在线剪辑可用"; });
}
