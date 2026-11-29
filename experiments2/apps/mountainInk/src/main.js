import init, {
  Device,
  Draw,
  Buffer,
  BufferUsage,
  Mesh,
  BindGroup,
  UniformBlock,
  PerspectiveCamera,
  OrbitalControl,
} from "@belfast/wasm";
import { DEFAULT_SHAPE } from "./mountain.js";
import { DEFAULT_COMPOSITION, createMountainScene } from "./mountain-scene.js";
import { bakeInkIntoMesh } from "./ink-map.js";
import {
  paperShader,
  mountainShader,
  dotsShader,
  footDotsShader,
} from "./shaders.js";
import { createControls } from "./controls.js";
import { createSvgPreview } from "./svg-preview.js";
import "./style.css";

const canvas = document.querySelector("#artwork");
const paperElement = document.querySelector("#paper");
const status = document.querySelector("#status");
const defaults = Object.freeze({
  ...DEFAULT_SHAPE,
  ...DEFAULT_COMPOSITION,
  heightThreshold: 0.16,
  lineSpacingMin: 0.016,
  lineSpacingMax: 0.052,
  pointSpacingMin: 0.008,
  pointSpacingMax: 0.03,
  dotOffset: 0.004,
  dotZJitter: 0.003,
  dotRadius: 0.0062,
  footBand: 0.026,
  footSpacing: 0.02,
  inkWash: 0.028,
  invertInk: false,
  hideBaseInk: false,
  fogEnabled: true,
  fogDensity: 0.1,
  fogStart: 18,
  showDots: true,
  showFootDots: true,
  previewSvg: false,
  paperWidth: 148,
  paperHeight: 210,
  paperMargin: 10,
  ringSpacing: 0.1,
  svgStrokeWidth: 0.1,
});
const settings = { ...defaults };
const reportError = (error) => {
  console.error(error);
  status.classList.add("error");
  status.textContent = `無法顯示作品：${error.message ?? error}`;
};

async function start() {
  if (!navigator.gpu) throw new Error("此瀏覽器未提供 WebGPU");
  await init();
  const device = await Device.create(canvas);
  let svgPreview;
  let geometryRevision = 0;
  const uniforms = UniformBlock.create(
    {
      viewProj: "mat4",
      right: "vec4",
      up: "vec4",
      settings: "vec4",
      paper: "vec4",
      effects: "vec4",
      fog: "vec4",
    },
    "MountainInkScene",
  );
  const uniformBuffer = Buffer.create(
    device,
    uniforms.byteSize,
    BufferUsage.uniform,
    "MountainInkScene",
  );
  const camera = new PerspectiveCamera((20 * Math.PI) / 180, 9 / 16, 0.1, 100);
  let orbit;
  const resetView = () => {
    // Recreate the control so reset also restores its panned centre.
    orbit?.destroy();
    orbit?.free();
    orbit = new OrbitalControl(camera, {
      listenerTarget: paperElement,
      radius: 15.8,
      center: [0, 0.65, 0],
      minRadius: 4,
      maxRadius: 35,
      panSensitivity: 2 * Math.tan(camera.getFieldOfView() / 2),
    });
    orbit.snapYaw(settings.multiMountains ? 0 : -0.25);
    orbit.snapPitch(settings.multiMountains ? 0.45 : 0.22);
    orbit.snapRadius(settings.multiMountains ? 22 : 15.8);
    orbit.update(0, camera);
    svgPreview?.invalidate();
  };
  resetView();
  const inputEvents = new AbortController();
  const releaseCameraDrag = () => {
    orbit.pointerUp("primary");
    orbit.pointerUp("middle");
  };
  for (const event of ["pointercancel", "lostpointercapture"])
    paperElement.addEventListener(event, releaseCameraDrag, {
      signal: inputEvents.signal,
    });
  window.addEventListener("blur", releaseCameraDrag, {
    signal: inputEvents.signal,
  });
  paperElement.addEventListener(
    "pointerdown",
    (event) => event.preventDefault(),
    {
      signal: inputEvents.signal,
    },
  );
  const response = await fetch(`${import.meta.env.BASE_URL}ink.jpg`);
  if (!response.ok) throw new Error(`墨底圖讀取失敗 (${response.status})`);
  const bitmap = await createImageBitmap(await response.blob());
  let inkImage;
  try {
    const source = document.createElement("canvas");
    source.width = bitmap.width;
    source.height = bitmap.height;
    const context = source.getContext("2d", { willReadFrequently: true });
    context.drawImage(bitmap, 0, 0);
    inkImage = context.getImageData(0, 0, source.width, source.height);
  } finally {
    bitmap.close();
  }
  // Current Belfast supports image + uniform only with its shadow layout.
  // Bake the River wash into vertex data so it shares the mountain draw.
  const makeMesh = (meshData) => {
    const data = bakeInkIntoMesh(meshData, inkImage);
    const vb = Buffer.fromData(
      device,
      data.vertices,
      BufferUsage.vertex,
      "MountainVertices",
    );
    const ib = Buffer.fromIndices(device, data.indices, "MountainIndices");
    const mesh = new Mesh(data.vertexCount)
      .addVertexBuffer(vb, {
        arrayStride: 36,
        slot: 0,
        stepMode: "vertex",
        attributes: [
          { shaderLocation: 0, format: "vec3", offset: 0 },
          { shaderLocation: 1, format: "vec2", offset: 12 },
          { shaderLocation: 2, format: "vec4", offset: 20 },
        ],
      })
      .setIndexBuffer(ib, data.indices.length, "uint32");
    return {
      mesh,
      data: meshData,
      free() {
        mesh.free();
        vb.free();
        ib.free();
      },
    };
  };
  const quadBuffer = Buffer.fromData(
    device,
    new Float32Array([-1, -1, 1, -1, 1, 1, -1, -1, 1, 1, -1, 1]),
    BufferUsage.vertex,
    "InkQuad",
  );
  const makeDots = (data) => {
    const vb = Buffer.fromData(
      device,
      data.instances.length ? data.instances : new Float32Array(8),
      BufferUsage.vertex,
      "InkInstances",
    );
    const mesh = new Mesh(6)
      .addVertexBuffer(quadBuffer, {
        arrayStride: 8,
        slot: 0,
        stepMode: "vertex",
        attributes: [{ shaderLocation: 0, format: "vec2", offset: 0 }],
      })
      .addVertexBuffer(vb, {
        arrayStride: 32,
        slot: 1,
        stepMode: "instance",
        attributes: [
          { shaderLocation: 1, format: "vec4", offset: 0 },
          { shaderLocation: 2, format: "vec4", offset: 16 },
        ],
      });
    return {
      mesh,
      data,
      count: data.count,
      free() {
        mesh.free();
        vb.free();
      },
    };
  };
  const initialScene = createMountainScene(settings);
  let mountain = makeMesh(initialScene.mesh);
  let dots = makeDots(initialScene.surfaceDots);
  let foot = makeDots(initialScene.footDots);
  let mountainCount = initialScene.mountainCount;
  let sceneIsMulti = settings.multiMountains;
  let needsFullRebuild = false;
  const options = { depth: true, primitive: { cullMode: "none" } };
  const mountainDraw = new Draw(device, mountainShader, mountain.mesh, {
    ...options,
    label: "MountainBase",
  });
  const dotsDraw = new Draw(device, dotsShader, dots.mesh, {
    ...options,
    label: "MountainInk",
  });
  const footDraw = new Draw(device, footDotsShader, foot.mesh, {
    ...options,
    label: "MountainFootInk",
  });
  const fullBuffer = Buffer.fromData(
    device,
    new Float32Array([-1, -1, 3, -1, -1, 3]),
    BufferUsage.vertex,
    "PaperTriangle",
  );
  const fullMesh = new Mesh(3).addVertexBuffer(fullBuffer, {
    arrayStride: 8,
    slot: 0,
    stepMode: "vertex",
    attributes: [{ shaderLocation: 0, format: "vec2", offset: 0 }],
  });
  const paperDraw = new Draw(device, paperShader, fullMesh, {
    ...options,
    label: "Paper",
  });
  const mountainBind = BindGroup.fromBuffer(
    device,
    mountainDraw,
    uniformBuffer,
  );
  const dotsBind = BindGroup.fromBuffer(device, dotsDraw, uniformBuffer);
  const footBind = BindGroup.fromBuffer(device, footDraw, uniformBuffer);
  const paperBind = BindGroup.fromBuffer(device, paperDraw, uniformBuffer);
  const updateStatus = () => {
    if (settings.previewSvg) return;
    status.classList.remove("error");
    status.textContent = `${mountainCount} 座山 · ${dots.count.toLocaleString()} 山面取樣 · ${foot.count.toLocaleString()} 山腳取樣 · seed ${settings.seed}`;
  };
  const rebuild = (shapeChanged = false, footChanged = false) => {
    try {
      const rebuildAll = shapeChanged || needsFullRebuild;
      const scene = createMountainScene(settings, {
        includeMesh: rebuildAll,
        includeFoot: rebuildAll || footChanged,
      });
      const nextDots = makeDots(scene.surfaceDots);
      const nextMountain = scene.mesh ? makeMesh(scene.mesh) : null;
      const nextFoot = scene.footDots ? makeDots(scene.footDots) : null;
      dotsDraw.setMesh(nextDots.mesh);
      dots.free();
      dots = nextDots;
      if (nextMountain) {
        mountainDraw.setMesh(nextMountain.mesh);
        mountain.free();
        mountain = nextMountain;
      }
      if (nextFoot) {
        footDraw.setMesh(nextFoot.mesh);
        foot.free();
        foot = nextFoot;
      }
      mountainCount = scene.mountainCount;
      const compositionChanged = sceneIsMulti !== settings.multiMountains;
      sceneIsMulti = settings.multiMountains;
      needsFullRebuild = false;
      geometryRevision++;
      if (compositionChanged) resetView();
      updateStatus();
      svgPreview?.invalidate();
      return true;
    } catch (error) {
      // A later spacing-only edit must not mix new dots with the previous
      // layout's mesh or footprint after a rejected scene rebuild.
      needsFullRebuild = true;
      reportError(error);
      return false;
    }
  };
  let stopped = false,
    exporting = false,
    raf = 0,
    lastTime = performance.now();
  const render = () => {
    if (!device.resize()) return;
    camera.setAspect(canvas.width / canvas.height);
    const view = camera.getViewMatrix();
    uniforms.set("viewProj", camera.getViewProjectionMatrix());
    uniforms.set("right", [view[0], view[4], view[8], 0]);
    uniforms.set("up", [view[1], view[5], view[9], 0]);
    uniforms.set("settings", [
      settings.heightThreshold,
      settings.dotOffset,
      settings.dotRadius,
      settings.inkWash,
    ]);
    uniforms.set("paper", [
      canvas.width,
      canvas.height,
      settings.seed,
      device.format().endsWith("Srgb") ? 1 : 0,
    ]);
    uniforms.set("effects", [
      settings.footBand,
      settings.invertInk ? 1 : 0,
      settings.hideBaseInk ? 1 : 0,
      0,
    ]);
    uniforms.set("fog", [
      settings.fogEnabled ? settings.fogDensity : 0,
      settings.fogStart,
      0,
      0,
    ]);
    uniformBuffer.write(device, uniforms);
    const frame = device.beginFrame();
    if (!frame) return;
    let consumed = false;
    try {
      frame.bindTarget(null, {
        clearColor: { r: 1, g: 1, b: 1, a: 1 },
        depth: true,
      });
      frame.render(paperDraw, paperBind);
      // Hiding the wash must not remove the surface's depth occlusion.
      frame.render(mountainDraw, mountainBind);
      if (settings.showFootDots && foot.count)
        frame.render(footDraw, footBind, foot.count);
      if (settings.showDots && dots.count)
        frame.render(dotsDraw, dotsBind, dots.count);
      consumed = true;
      frame.submit();
      canvas.dataset.ready = "true";
    } finally {
      if (!consumed) frame.free();
    }
  };
  const loop = () => {
    if (stopped) return;
    const now = performance.now();
    const cameraMoved = orbit.update(
      Math.min((now - lastTime) / 1000, 0.1),
      camera,
    );
    lastTime = now;
    try {
      if (settings.previewSvg && cameraMoved) svgPreview.cameraChanged();
      if (!exporting && !settings.previewSvg) render();
    } catch (error) {
      stopped = true;
      reportError(error);
      return;
    }
    raf = requestAnimationFrame(loop);
  };
  const savePNG = async () => {
    if (exporting || stopped) return;
    exporting = true;
    const oldStyle = canvas.style.cssText;
    try {
      // Belfast sizes the surface from CSS pixels multiplied by DPR.
      const dpr = window.devicePixelRatio || 1;
      canvas.style.width = `${2160 / dpr}px`;
      canvas.style.height = `${3840 / dpr}px`;
      render();
      // Copy this frame before the browser releases the WebGPU surface.
      const output = document.createElement("canvas");
      output.width = 2160;
      output.height = 3840;
      output.getContext("2d").drawImage(canvas, 0, 0, 2160, 3840);
      const blob = await new Promise((resolve) =>
        output.toBlob(resolve, "image/png"),
      );
      if (!blob) throw new Error("PNG 匯出失敗");
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `mountain-ink-${settings.seed}.png`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (error) {
      reportError(error);
    } finally {
      canvas.style.cssText = oldStyle;
      exporting = false;
      render();
    }
  };
  const snapshot = () => {
    const innerWidth = settings.paperWidth - 2 * settings.paperMargin;
    const innerHeight = settings.paperHeight - 2 * settings.paperMargin;
    if (
      !Number.isFinite(settings.paperMargin) ||
      settings.paperMargin < 0 ||
      innerWidth <= 0 ||
      innerHeight <= 0
    ) {
      throw new RangeError("邊距必須大於或等於 0，且小於紙張最短邊的一半");
    }
    const view = camera.getViewMatrix();
    let viewProjection;
    // Project into the printable area, independently of viewport/DPR.
    try {
      camera.setAspect(innerWidth / innerHeight);
      viewProjection = camera.getViewProjectionMatrix();
    } finally {
      camera.setAspect(canvas.width / canvas.height);
    }
    const plotSettings = {
      heightThreshold: settings.heightThreshold,
      dotOffset: settings.dotOffset,
      dotRadius: settings.dotRadius,
      footBand: settings.footBand,
      showDots: settings.showDots,
      showFootDots: settings.showFootDots,
    };
    const paper = {
      width: settings.paperWidth,
      height: settings.paperHeight,
      margin: settings.paperMargin,
      ringSpacing: settings.ringSpacing,
      strokeWidth: settings.svgStrokeWidth,
    };
    return {
      key: JSON.stringify([
        geometryRevision,
        Array.from(viewProjection),
        plotSettings,
        paper,
      ]),
      payload: {
        mesh: mountain.data,
        surfaceDots: dots.data,
        footDots: foot.data,
        viewProjection,
        right: [view[0], view[4], view[8]],
        settings: plotSettings,
        paper,
      },
    };
  };
  svgPreview = createSvgPreview({
    settings,
    paperElement,
    canvas,
    previewElement: document.querySelector("#svg-preview"),
    snapshot,
    onStatus(message) {
      status.classList.remove("error");
      status.textContent = message;
    },
    onError(error) {
      status.classList.add("error");
      status.textContent = `SVG：${error.message ?? error}`;
      console.error(error);
    },
  });
  const syncSvgPreview = () => {
    svgPreview.setEnabled();
    document.querySelector(".hint").innerHTML = settings.previewSvg
      ? "SVG 線稿預覽 · 拖曳轉動 · 滾輪縮放<br>Shift＋拖曳平移 · 邊距以毫米為單位"
      : "拖曳轉動 · 滾輪縮放 · Shift＋拖曳平移<br>還原視角可回到參考構圖";
    updateStatus();
  };
  const gui = createControls(settings, {
    rebuild,
    changeComposition() {
      rebuild(true);
    },
    resetView,
    savePNG,
    saveSVG: () => svgPreview.save(),
    syncSvgPreview,
    svgChanged: () => svgPreview.invalidate(),
    resetAll() {
      Object.assign(settings, defaults);
      rebuild(true);
      resetView();
      syncSvgPreview();
      gui.controllersRecursive().forEach((c) => c.updateDisplay());
    },
  });
  updateStatus();
  loop();
  window.addEventListener(
    "pagehide",
    () => {
      stopped = true;
      cancelAnimationFrame(raf);
      gui.destroy();
      svgPreview.destroy();
      inputEvents.abort();
      orbit.destroy();
      for (const r of [
        mountainBind,
        dotsBind,
        footBind,
        paperBind,
        mountainDraw,
        dotsDraw,
        footDraw,
        paperDraw,
      ])
        r.free();
      mountain.free();
      dots.free();
      foot.free();
      fullMesh.free();
      fullBuffer.free();
      quadBuffer.free();
      uniformBuffer.free();
      uniforms.free();
      orbit.free();
      camera.free();
      device.free();
    },
    { once: true },
  );
}
start().catch(reportError);
