const CAMERA_INTERVAL_MS = 120;

/** Own the worker, latest-camera preview and fixed-snapshot download queue. */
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
  let reportedWorkerFailure = false;
  let debounceTimer = 0;
  let cameraTimer = 0;
  let revision = 0;
  let nextId = 0;
  let active = null;
  let cached = null;
  let failedPreview = null;
  let previewDirty = false;
  let lastPreviewStarted = -Infinity;
  const exportQueue = [];
  const downloads = new Map();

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

  function pending(settingsChanged = false) {
    previewElement.dataset.ready = "false";
    previewElement.setAttribute("aria-busy", "true");
    // Keep completed camera frames fully visible while the next is computed.
    if (settingsChanged) previewElement.classList.add("pending");
  }

  function describe(result) {
    const { visibleDots, circles, hiddenDots } = result.stats;
    return `${visibleDots.toLocaleString()} 墨點 · ${circles.toLocaleString()} 同心圓 · ${hiddenDots.toLocaleString()} 點略過`;
  }

  function show(entry) {
    const busy =
      previewDirty ||
      debounceTimer ||
      exportQueue.some((job) => job.revision === revision);
    previewElement.innerHTML = entry.result.svg;
    previewElement.dataset.ready = String(!busy);
    previewElement.classList.remove("pending");
    previewElement.setAttribute("aria-busy", String(Boolean(busy)));
    onStatus(describe(entry.result));
  }

  function report(error) {
    previewElement.dataset.ready = "false";
    previewElement.classList.remove("pending");
    previewElement.setAttribute("aria-busy", "false");
    if (settings.previewSvg) previewElement.replaceChildren();
    onError(error);
  }

  function capture() {
    return { ...snapshot(), seed: settings.seed };
  }

  function complete(job, error, result) {
    if (error) {
      if (job.revision === revision) {
        // A newer camera pose may already be waiting. Remember only the failed
        // snapshot so that pose can proceed without retrying identical input.
        failedPreview = { key: job.scene.key, revision, error };
      }
      if (job.reject) job.reject(error);
      else if (settings.previewSvg && job.revision === revision) report(error);
      return;
    }
    const entry = { key: job.scene.key, seed: job.scene.seed, result };
    cached = entry;
    // Camera motion may advance during a job; presenting intermediate frames
    // keeps dragging live. A changed setting or mode invalidates the whole job.
    if (settings.previewSvg && job.revision === revision) show(entry);
    job.resolve?.(entry);
  }

  function launch(job) {
    active = { ...job, id: ++nextId };
    try {
      worker.postMessage({ id: active.id, payload: job.scene.payload });
    } catch (error) {
      active = null;
      complete(job, error);
      pump();
    }
  }

  function pump() {
    if (disposed || active || workerFailure) return;
    // Explicit exports cannot be starved by a continuously moving camera.
    while (exportQueue.length) {
      const job = exportQueue.shift();
      if (cached?.key === job.scene.key) complete(job, null, cached.result);
      else {
        launch(job);
        return;
      }
    }
    if (!settings.previewSvg || !previewDirty || debounceTimer) return;
    pending();
    const delay = CAMERA_INTERVAL_MS - (performance.now() - lastPreviewStarted);
    if (delay > 0) {
      if (!cameraTimer)
        cameraTimer = setTimeout(() => {
          cameraTimer = 0;
          pump();
        }, delay);
      return;
    }
    clearTimeout(cameraTimer);
    cameraTimer = 0;
    previewDirty = false;
    lastPreviewStarted = performance.now();
    try {
      const scene = capture();
      if (cached?.key === scene.key) show(cached);
      else if (
        failedPreview?.revision === revision &&
        failedPreview.key === scene.key
      )
        report(failedPreview.error);
      else launch({ scene, revision });
    } catch (error) {
      report(error);
    }
  }

  worker.onmessage = ({ data }) => {
    if (disposed || data.id !== active?.id) return;
    const job = active;
    active = null;
    complete(job, data.error ? new Error(data.error) : null, data.result);
    pump();
  };

  function failWorker(error) {
    if (disposed) return;
    workerFailure = error;
    clearTimeout(debounceTimer);
    clearTimeout(cameraTimer);
    debounceTimer = cameraTimer = 0;
    previewDirty = false;
    active?.reject?.(error);
    active = null;
    for (const job of exportQueue.splice(0)) job.reject(error);
    if (settings.previewSvg) {
      reportedWorkerFailure = true;
      report(error);
    }
  }
  worker.onerror = (event) => {
    event.preventDefault();
    failWorker(new Error(event.message || "SVG worker 無法啟動"));
  };
  worker.onmessageerror = () =>
    failWorker(new Error("SVG worker 資料讀取失敗"));

  function setEnabled() {
    if (disposed) return;
    clearTimeout(debounceTimer);
    clearTimeout(cameraTimer);
    debounceTimer = cameraTimer = 0;
    revision++;
    syncLayout();
    previewDirty = Boolean(settings.previewSvg);
    if (settings.previewSvg) {
      pending(true);
      onStatus("正在計算 SVG…");
      lastPreviewStarted = -Infinity;
      if (workerFailure) {
        previewDirty = false;
        report(workerFailure);
      } else pump();
    } else {
      previewElement.dataset.ready = "false";
      previewElement.classList.remove("pending");
      previewElement.setAttribute("aria-busy", "false");
      onStatus("已返回 WebGPU 預覽");
      pump();
    }
  }

  function invalidate() {
    if (disposed) return;
    clearTimeout(debounceTimer);
    clearTimeout(cameraTimer);
    debounceTimer = cameraTimer = 0;
    revision++;
    syncLayout();
    previewDirty = Boolean(settings.previewSvg);
    if (!settings.previewSvg) return;
    if (workerFailure) {
      previewDirty = false;
      report(workerFailure);
      return;
    }
    pending(true);
    onStatus("正在計算 SVG…");
    debounceTimer = setTimeout(() => {
      debounceTimer = 0;
      pump();
    }, 120);
  }

  function cameraChanged() {
    if (disposed || workerFailure || !settings.previewSvg) return;
    previewDirty = true;
    pending();
    // No snapshot or buffer clone until the worker has a free throttled slot.
    pump();
  }

  async function save() {
    if (disposed) return;
    const token = revision;
    onStatus("正在產生 SVG…");
    try {
      if (workerFailure) throw workerFailure;
      const scene = capture();
      clearTimeout(debounceTimer);
      debounceTimer = 0;
      if (settings.previewSvg) {
        previewDirty = false; // This exact snapshot also refreshes the preview.
        pending();
      }
      const result = new Promise((resolve, reject) => {
        exportQueue.push({ scene, revision: token, resolve, reject });
      });
      pump();
      const entry = await result;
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
      if (!settings.previewSvg && token === revision)
        onStatus(`已匯出 SVG · ${describe(entry.result)}`);
    } catch (error) {
      if (!disposed && !(error === workerFailure && reportedWorkerFailure)) {
        if (settings.previewSvg && token !== revision) onError(error);
        else report(error);
      }
    }
  }

  function destroy() {
    if (disposed) return;
    disposed = true;
    clearTimeout(debounceTimer);
    clearTimeout(cameraTimer);
    worker.terminate();
    const error = new Error("SVG 預覽已關閉");
    active?.reject?.(error);
    active = null;
    for (const job of exportQueue.splice(0)) job.reject(error);
    cached = null;
    failedPreview = null;
    for (const [url, revokeTimer] of downloads) {
      clearTimeout(revokeTimer);
      URL.revokeObjectURL(url);
    }
    downloads.clear();
  }

  syncLayout();
  return { setEnabled, invalidate, cameraChanged, save, destroy };
}
