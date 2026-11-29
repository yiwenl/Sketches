import GUI from "lil-gui";

export function createControls(settings, actions) {
  const gui = new GUI({
    container: document.querySelector("#gui"),
    title: "山水 · 參數",
  });
  const composition = gui.addFolder("群山排列");
  composition
    .add(settings, "multiMountains")
    .name("群山")
    .onChange(() => actions.changeComposition());
  composition
    .add(settings, "mountainCount", 2, 10, 1)
    .name("山的數量")
    .onFinishChange(() => actions.rebuild(true));
  composition
    .add(settings, "mountainSpacing", 0.65, 1.6, 0.01)
    .name("山間距")
    .onFinishChange(() => actions.rebuild(true));
  composition
    .add(settings, "heightVariation", 0, 1.5, 0.01)
    .name("高低變化")
    .onFinishChange(() => actions.rebuild(true));
  gui
    .add(settings, "heightThreshold", 0, 3.5, 0.001)
    .name("Height threshold")
    .onChange(() => actions.svgChanged());
  gui.add(settings, "hideBaseInk").name("隱藏底墨");
  gui
    .add(settings, "previewSvg")
    .name("Preview SVG")
    .onChange(() => actions.syncSvgPreview());
  const fog = gui.addFolder("遠景霧化 · Fog");
  fog.add(settings, "fogEnabled").name("啟用 Fog");
  fog.add(settings, "fogDensity", 0, 0.5, 0.005).name("霧濃度");
  fog.add(settings, "fogStart", 0, 45, 0.1).name("起始距離");
  const plot = gui.addFolder("SVG / Plot");
  plot
    .add(settings, "paperWidth", 50, 600, 1)
    .name("紙寬 mm")
    .onChange(() => actions.svgChanged());
  plot
    .add(settings, "paperHeight", 50, 600, 1)
    .name("紙高 mm")
    .onChange(() => actions.svgChanged());
  plot
    .add(settings, "paperMargin", 0, 50, 0.5)
    .name("邊距 mm")
    .onChange(() => actions.svgChanged());
  plot
    .add(settings, "ringSpacing", 0.02, 0.5, 0.01)
    .name("圈距 mm")
    .onChange(() => actions.svgChanged());
  plot
    .add(settings, "svgStrokeWidth", 0.03, 0.5, 0.01)
    .name("筆畫寬 mm")
    .onChange(() => actions.svgChanged());
  plot.close();
  const lines = gui.addFolder("線距 · z 軸");
  lines
    .add(settings, "lineSpacingMin", 0.006, 0.12, 0.001)
    .name("最小線距")
    .onFinishChange(() => actions.rebuild());
  lines
    .add(settings, "lineSpacingMax", 0.006, 0.16, 0.001)
    .name("最大線距")
    .onFinishChange(() => actions.rebuild());
  const points = gui.addFolder("點距 · x 軸");
  points
    .add(settings, "pointSpacingMin", 0.006, 0.08, 0.001)
    .name("最小點距")
    .onFinishChange(() => actions.rebuild());
  points
    .add(settings, "pointSpacingMax", 0.006, 0.1, 0.001)
    .name("最大點距")
    .onFinishChange(() => actions.rebuild());
  gui
    .add(settings, "dotOffset", 0, 0.04, 0.0001)
    .name("墨點 y offset")
    .onChange(() => actions.svgChanged());
  gui
    .add(settings, "dotZJitter", 0, 0.02, 0.0001)
    .name("墨點 z jitter")
    .onFinishChange(() => actions.rebuild());
  gui
    .add(settings, "dotRadius", 0.001, 0.009, 0.0001)
    .name("墨點大小")
    .onChange(() => actions.svgChanged());
  const foot = gui.addFolder("山腳墨圈");
  foot
    .add(settings, "showFootDots")
    .name("山腳墨點")
    .onChange(() => actions.svgChanged());
  foot
    .add(settings, "footBand", 0, 0.08, 0.001)
    .name("山腳帶寬")
    .onChange(() => actions.svgChanged());
  foot
    .add(settings, "footSpacing", 0.006, 0.04, 0.001)
    .name("山腳點距")
    .onFinishChange(() => actions.rebuild(false, true));
  const shape = gui.addFolder("山形與底墨");
  shape
    .add(settings, "height", 1, 3.5, 0.01)
    .name("整體山高")
    .onFinishChange(() => actions.rebuild(true));
  shape
    .add(settings, "power", 1, 5, 0.01)
    .name("山腳展開")
    .onFinishChange(() => actions.rebuild(true));
  shape
    .add(settings, "noiseAmplitude", 0, 0.8, 0.01)
    .name("Noise 強度")
    .onFinishChange(() => actions.rebuild(true));
  shape
    .add(settings, "noiseFrequency", 0.5, 7, 0.1)
    .name("Noise 頻率")
    .onFinishChange(() => actions.rebuild(true));
  shape.add(settings, "inkWash", 0, 0.18, 0.001).name("底墨濃度");
  shape.add(settings, "invertInk").name("Invert color");
  shape
    .add(settings, "seed", 1, 9999, 1)
    .name("Seed")
    .onFinishChange(() => actions.rebuild(true));
  shape.close();
  const layers = gui.addFolder("圖層檢視");
  layers
    .add(settings, "showDots")
    .name("墨點")
    .onChange(() => actions.svgChanged());
  layers.close();
  gui.add(actions, "resetView").name("還原視角");
  gui.add(actions, "resetAll").name("還原參考設定");
  gui.add(actions, "saveSVG").name("儲存 SVG");
  gui.add(actions, "savePNG").name("儲存 PNG · 2160 × 3840");
  return gui;
}
