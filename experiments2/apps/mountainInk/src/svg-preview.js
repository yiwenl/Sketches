/** Own the SVG worker, latest-scene queue, preview and download lifecycle. */
export function createSvgPreview({
  settings,
  paperElement,
  canvas,
  previewElement,
  snapshot,
  onStatus,
  onError,
}) {
  const worker = new Worker(new URL("./svg-worker.js", import.meta.url), {
    type: "module",
  });
  let disposed = false;
  let workerFailure = null;
  let timer = 0;
  let revision = 0;
  let nextId = 0;
  let active = null;
  let desired = null;
  let cached = null;
  let waiters = [];
  const downloads = new Map();

  function settle(error, entry) {
    const pending = waiters;
    waiters = [];
    for (const { resolve, reject } of pending) {
      if (error) reject(error);
      else resolve(entry);
    }
  }

  function pump() {
    if (disposed || active || !desired || workerFailure) return;
    if (cached?.key === desired.key) {
      settle(null, cached);
      return;
    }
    active = { ...desired, id: ++nextId };
    try {
      worker.postMessage({ id: active.id, payload: active.payload });
    } catch (error) {
      active = null;
      desired = null;
      settle(error);
    }
  }

  worker.onmessage = ({ data }) => {
    if (disposed || data.id !== active?.id) return;
    const completed = active;
    active = null;
    // An older result never replaces a newer requested scene.
    if (completed.key === desired?.key) {
      if (data.error) {
        desired = null;
        settle(new Error(data.error));
      } else {
        cached = {
          key: completed.key,
          seed: completed.seed,
          result: data.result,
        };
        settle(null, cached);
      }
    }
    pump();
  };

  function failWorker(error) {
    workerFailure = error;
    active = null;
    desired = null;
    settle(error);
  }
  worker.onerror = (event) => {
    event.preventDefault();
    failWorker(new Error(event.message || "SVG worker 無法啟動"));
  };
  worker.onmessageerror = () =>
    failWorker(new Error("SVG worker 資料讀取失敗"));

  async function getResult() {
    if (disposed) throw new Error("SVG 預覽已關閉");
    if (workerFailure) throw workerFailure;
    const scene = snapshot();
    desired = { ...scene, seed: settings.seed };
    if (cached?.key === scene.key) {
      settle(null, cached);
      return cached;
    }
    const result = new Promise((resolve, reject) =>
      waiters.push({ resolve, reject }),
    );
    pump();
    return result;
  }

  function syncLayout() {
    const enabled = Boolean(settings.previewSvg);
    const ratio = settings.paperWidth / settings.paperHeight;
    paperElement.style.setProperty(
      "--paper-ratio",
      String(enabled && Number.isFinite(ratio) && ratio > 0 ? ratio : 9 / 16),
    );
    paperElement.dataset.previewSvg = String(enabled);
    canvas.setAttribute("aria-hidden", String(enabled));
    previewElement.hidden = !enabled;
  }

  function pending() {
    previewElement.dataset.ready = "false";
    previewElement.classList.add("pending");
    previewElement.setAttribute("aria-busy", "true");
    onStatus("正在計算 SVG…");
  }

  function describe(result) {
    const { visibleDots, circles, hiddenDots } = result.stats;
    return `${visibleDots.toLocaleString()} 墨點 · ${circles.toLocaleString()} 同心圓 · ${hiddenDots.toLocaleString()} 點略過`;
  }

  function show(entry) {
    previewElement.innerHTML = entry.result.svg;
    previewElement.dataset.ready = "true";
    previewElement.classList.remove("pending");
    previewElement.setAttribute("aria-busy", "false");
    onStatus(describe(entry.result));
  }

  function report(error) {
    previewElement.dataset.ready = "false";
    previewElement.classList.remove("pending");
    previewElement.setAttribute("aria-busy", "false");
    if (settings.previewSvg) previewElement.replaceChildren();
    onError(error);
  }

  async function renderPreview(token) {
    try {
      const entry = await getResult();
      if (!disposed && settings.previewSvg && token === revision) show(entry);
    } catch (error) {
      if (!disposed && settings.previewSvg && token === revision) report(error);
    }
  }

  function setEnabled() {
    clearTimeout(timer);
    revision++;
    syncLayout();
    if (settings.previewSvg) {
      pending();
      void renderPreview(revision);
    } else {
      previewElement.classList.remove("pending");
      previewElement.setAttribute("aria-busy", "false");
      onStatus("已返回 WebGPU 預覽");
      // Turning preview off during its debounce must not strand an export
      // already waiting for the latest scene. Finish that work offscreen.
      if (waiters.length) void getResult().catch(() => {});
    }
  }

  function invalidate() {
    if (disposed) return;
    clearTimeout(timer);
    revision++;
    syncLayout();
    if (!settings.previewSvg) return;
    // Invalidate immediately, before the debounce ends, so a finishing old job
    // cannot satisfy a pending download or refresh the preview with stale data.
    desired = null;
    pending();
    const token = revision;
    timer = setTimeout(() => {
      timer = 0;
      void renderPreview(token);
    }, 120);
  }

  async function save() {
    if (disposed) return;
    clearTimeout(timer);
    onStatus("正在產生 SVG…");
    const token = revision;
    try {
      const entry = await getResult();
      if (disposed) return;
      const { svg, width, height } = entry.result;
      const url = URL.createObjectURL(
        new Blob([svg], { type: "image/svg+xml" }),
      );
      const link = document.createElement("a");
      link.href = url;
      link.download = `mountain-ink-${entry.seed}-${width}x${height}mm.svg`;
      link.click();
      downloads.set(
        url,
        setTimeout(() => {
          URL.revokeObjectURL(url);
          downloads.delete(url);
        }, 1000),
      );
      if (settings.previewSvg && token === revision) show(entry);
      else if (token === revision)
        onStatus(`已匯出 SVG · ${describe(entry.result)}`);
    } catch (error) {
      if (!disposed) report(error);
    }
  }

  function destroy() {
    if (disposed) return;
    disposed = true;
    clearTimeout(timer);
    worker.terminate();
    active = null;
    desired = null;
    cached = null;
    settle(new Error("SVG 預覽已關閉"));
    for (const [url, revokeTimer] of downloads) {
      clearTimeout(revokeTimer);
      URL.revokeObjectURL(url);
    }
    downloads.clear();
  }

  syncLayout();
  return { setEnabled, invalidate, save, destroy };
}
