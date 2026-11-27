# Mountain Ink SVG Implementation Plan

**Goal:** Export plot-ready concentric ink circles with mountain occlusion and a matching A5 preview.
**Architecture:** Pure projection/occlusion/SVG module in a worker; main retains geometry and camera state, a preview controller handles stale requests and SVG lifecycle.
**Tech Stack:** Existing JavaScript, Belfast WASM, SVG, Web Worker, lil-gui and node:test.
**Spec:** docs/superpowers/specs/2026-11-27-mountain-ink-svg-design.md

## Constraints / review focus
Preserve raw height masks, footBand 0.002 and both dot layer switches. Default A5 148×210 mm. No raster/mesh fills in SVG. Remove hidden dots in geometry. Preview/download use same result. Correct camera aspect, homogeneous clipping and perspective height interpolation. Prevent stale worker results and limit extreme output sizes.

- [x] Pure src/plot-svg.js and projection.js, test/plot-svg.test.js: buildPlotSvg({mesh,surfaceDots,footDots,viewProjection,right,settings,paper}) returns svg, stats, width, height. Test front/back occlusion, cutoff holes, foot masks, behind-camera points, ring count, physical dimensions, deterministic/empty outputs and bounded inputs before implementation.
- [x] src/svg-worker.js and src/svg-preview.js: debounced single active job, newest queued snapshot, preview visibility/aspect, cached downloads and error handling. Root integration in main.js preserves CPU data and takes camera snapshots at paper aspect.
- [x] controls.js/index.html/style.css: Preview SVG, sheet dimensions, ring spacing and pen width; SVG download. Match ratio responsively, restore WebGPU layout and keep PNG working.
- [x] Run app tests/build, inspect SVG and browser preview, compare preview/download and occlusion, resolve independent review findings. Save sample SVG/screenshot and update README.

## Completed verification

- `npm test`: 32/32 passed; `npm run build`: passed, including bundled worker.
- Chrome WebGPU checks passed on both development and production servers: actual circles-only SVG, A5/custom sheet aspect, identical preview/download DOM, material-independent occlusion, circle spacing, rapid updates, empty output at high threshold, restored layout/defaults, 390 px mobile layout and PNG export during preview. No browser errors.
- Fixed a browser-discovered narrow-screen layout problem by positioning the canvas absolutely inside the ratio-controlled paper, so its intrinsic height cannot override the SVG aspect ratio.
- Independent review found no actionable issues. An independent ray/triangle check agreed with the projection depth queries for 100,000 sampled queries.
- Saved `plot-a5.svg` (2,885 visible centres, 7,028 circles) and `screenshot-svg.png`; README documents physical dimensions, complete-circle visibility semantics and output limits.
- Existing footBand default remains 0.002. No Belfast changes or commit.
