import assert from "node:assert/strict";
import test from "node:test";
import { createSvgPreview } from "../src/svg-preview.js";

function element() {
  const classes = new Set();
  return {
    dataset: {},
    attributes: {},
    style: { setProperty() {} },
    classList: {
      add: (value) => classes.add(value),
      remove: (value) => classes.delete(value),
      contains: (value) => classes.has(value),
    },
    innerHTML: "",
    setAttribute(name, value) {
      this.attributes[name] = value;
    },
    replaceChildren() {
      this.innerHTML = "";
    },
  };
}

function setup(t) {
  let now = 0;
  let camera = "A";
  let snapshots = 0;
  const workers = [],
    downloads = [],
    errors = [],
    urls = new Map();
  class WorkerStub {
    constructor() {
      this.messages = [];
      workers.push(this);
    }
    postMessage(message) {
      this.messages.push(message);
    }
    terminate() {
      this.terminated = true;
    }
    reply(index) {
      const { id, payload } = this.messages[index];
      this.onmessage({
        data: {
          id,
          result: {
            svg: `<svg data-camera="${payload.camera}"></svg>`,
            stats: { visibleDots: 1, circles: 2, hiddenDots: 0 },
            width: 148,
            height: 210,
          },
        },
      });
    }
  }
  const previousWorker = globalThis.Worker;
  const previousDocument = globalThis.document;
  globalThis.Worker = WorkerStub;
  globalThis.document = {
    createElement: () => ({
      click() {
        downloads.push({ href: this.href, filename: this.download });
      },
    }),
  };
  t.after(() => {
    globalThis.Worker = previousWorker;
    globalThis.document = previousDocument;
  });
  t.mock.timers.enable({ apis: ["setTimeout"] });
  t.mock.method(performance, "now", () => now);
  t.mock.method(URL, "createObjectURL", (blob) => {
    const url = `blob:test-${urls.size}`;
    urls.set(url, blob);
    return url;
  });
  t.mock.method(URL, "revokeObjectURL", (url) => urls.delete(url));
  const settings = {
    previewSvg: true,
    paperWidth: 148,
    paperHeight: 210,
    seed: 77,
  };
  const preview = element();
  const controller = createSvgPreview({
    settings,
    paperElement: element(),
    canvas: element(),
    previewElement: preview,
    snapshot() {
      snapshots++;
      return { key: camera, payload: { camera } };
    },
    onStatus() {},
    onError: (error) => errors.push(error),
  });
  t.after(() => controller.destroy());
  return {
    controller,
    settings,
    preview,
    worker: workers[0],
    downloads,
    urls,
    errors,
    setCamera(value) {
      camera = value;
    },
    snapshots: () => snapshots,
    tick(ms) {
      now += ms;
      t.mock.timers.tick(ms);
    },
  };
}

test("moving the camera keeps presenting frames without cloning a scene every event", (t) => {
  const s = setup(t);
  s.controller.setEnabled();
  for (const camera of ["B", "C", "D"]) {
    s.setCamera(camera);
    s.controller.cameraChanged();
  }
  assert.equal(s.snapshots(), 1);
  s.worker.reply(0);
  assert.match(s.preview.innerHTML, /camera="A"/);
  assert.equal(s.preview.dataset.ready, "false");
  s.tick(120);
  assert.equal(s.snapshots(), 2);
  assert.equal(s.worker.messages[1].payload.camera, "D");
  s.setCamera("E");
  s.controller.cameraChanged();
  s.worker.reply(1);
  assert.match(s.preview.innerHTML, /camera="D"/);
  assert.equal(s.preview.classList.contains("pending"), false);
  s.tick(120);
  s.worker.reply(2);
  assert.match(s.preview.innerHTML, /camera="E"/);
  assert.equal(s.preview.dataset.ready, "true");
  assert.equal(s.snapshots(), 3);
});

test("changed settings discard an in-flight frame and debounce the replacement", (t) => {
  const s = setup(t);
  s.controller.setEnabled();
  s.setCamera("new-settings");
  s.controller.invalidate();
  s.controller.cameraChanged();
  s.worker.reply(0);
  assert.equal(s.preview.innerHTML, "");
  s.tick(119);
  assert.equal(s.worker.messages.length, 1);
  s.tick(1);
  s.worker.reply(1);
  assert.match(s.preview.innerHTML, /camera="new-settings"/);
  assert.equal(s.preview.dataset.ready, "true");
});

test("saving captures the click-time camera while later camera movement continues previewing", async (t) => {
  const s = setup(t);
  s.controller.setEnabled();
  s.setCamera("export-B");
  s.controller.cameraChanged();
  const saving = s.controller.save();
  s.setCamera("preview-C");
  s.controller.cameraChanged();
  s.worker.reply(0);
  assert.equal(s.worker.messages[1].payload.camera, "export-B");
  s.worker.reply(1);
  await saving;
  assert.equal(s.downloads.length, 1);
  const downloadedSvg = await s.urls.get(s.downloads[0].href).text();
  assert.match(downloadedSvg, /camera="export-B"/);
  assert.match(s.preview.innerHTML, /camera="export-B"/);
  assert.equal(s.preview.dataset.ready, "false");
  s.tick(120);
  s.worker.reply(2);
  assert.match(s.preview.innerHTML, /camera="preview-C"/);
  assert.equal(s.preview.dataset.ready, "true");
});

test("turning preview off leaves downloads working and prevents late frames from showing", async (t) => {
  const s = setup(t);
  s.controller.setEnabled();
  s.settings.previewSvg = false;
  s.controller.setEnabled();
  s.setCamera("offscreen-export");
  const saving = s.controller.save();
  s.worker.reply(0);
  assert.equal(s.preview.innerHTML, "");
  s.worker.reply(1);
  await saving;
  assert.equal(s.preview.hidden, true);
  assert.equal(s.downloads.length, 1);
  assert.equal(s.preview.innerHTML, "");
});

test("worker failures settle queued exports and destroy cancels camera work", async (t) => {
  const s = setup(t);
  s.controller.setEnabled();
  s.setCamera("B");
  const saving = s.controller.save();
  s.worker.onerror({ message: "worker crashed", preventDefault() {} });
  await saving;
  assert.equal(s.errors.length, 1);
  assert.match(s.errors[0].message, /worker crashed/);
  assert.equal(s.downloads.length, 0);
  s.controller.invalidate();
  assert.equal(s.preview.attributes["aria-busy"], "false");
  assert.equal(s.preview.classList.contains("pending"), false);
  s.tick(120);
  assert.equal(s.worker.messages.length, 1);
  s.controller.destroy();
  s.controller.cameraChanged();
  s.tick(1000);
  assert.equal(s.worker.terminated, true);
  assert.equal(s.worker.messages.length, 1);
});

test("a failed preview does not retry an unchanged snapshot", (t) => {
  const s = setup(t);
  s.controller.setEnabled();
  s.controller.cameraChanged();
  s.worker.onmessage({
    data: { id: s.worker.messages[0].id, error: "invalid paper" },
  });
  s.tick(1000);
  assert.equal(s.worker.messages.length, 1);
  assert.equal(s.preview.attributes["aria-busy"], "false");
  assert.equal(s.preview.classList.contains("pending"), false);
  s.setCamera("valid-paper");
  s.controller.invalidate();
  s.tick(120);
  s.worker.reply(1);
  assert.match(s.preview.innerHTML, /camera="valid-paper"/);
  assert.equal(s.preview.dataset.ready, "true");
});

test("a failed camera frame still renders a newer pose that already stopped moving", (t) => {
  const s = setup(t);
  s.controller.setEnabled();
  s.setCamera("B");
  s.controller.cameraChanged();
  s.worker.onmessage({
    data: { id: s.worker.messages[0].id, error: "too many circles at A" },
  });
  s.tick(120);
  assert.equal(s.worker.messages.length, 2);
  assert.equal(s.worker.messages[1].payload.camera, "B");
  s.worker.reply(1);
  assert.match(s.preview.innerHTML, /camera="B"/);
  assert.equal(s.preview.dataset.ready, "true");
  s.tick(1000);
  assert.equal(s.worker.messages.length, 2);
});

test("destroy settles pending downloads and ignores late worker events", async (t) => {
  const s = setup(t);
  s.controller.setEnabled();
  s.setCamera("B");
  const saving = s.controller.save();
  s.controller.destroy();
  await saving;
  s.worker.reply(0);
  s.worker.onerror({ message: "late error", preventDefault() {} });
  s.tick(1000);
  assert.equal(s.preview.innerHTML, "");
  assert.equal(s.downloads.length, 0);
  assert.equal(s.errors.length, 0);
});
