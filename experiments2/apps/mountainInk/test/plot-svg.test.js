import assert from "node:assert/strict";
import test from "node:test";
import { buildPlotSvg } from "../src/plot-svg.js";
import { createOccluder, projectPoint } from "../src/projection.js";
import {
  createMountainMesh,
  createInkDots,
  createFootDots,
} from "../src/mountain.js";

const topDown = [1, 0, 0, 0, 0, 0, -0.1, 0, 0, 1, 0, 0, 0, 0, 0.5, 1];
const perspective = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 1, 0, 0, -1, 0];
const meshOf = (points, indices = [0, 1, 2]) => ({
  vertices: new Float32Array(
    points.flatMap(([x, h, z]) => [x, h, z, 0, 0, 0, 1, 0]),
  ),
  indices: new Uint32Array(indices),
  vertexCount: points.length,
});
const emptyMesh = meshOf([], []);
const dotsOf = (points) => ({
  instances: new Float32Array(
    points.flatMap(([x, h, z, size = 1]) => [x, h, z, size, 0.5, 0, 1, 0.5]),
  ),
  count: points.length,
});
const base = {
  mesh: emptyMesh,
  surfaceDots: dotsOf([]),
  footDots: dotsOf([]),
  viewProjection: topDown,
  right: [1, 0, 0],
  paper: { margin: 0 },
  settings: {
    heightThreshold: 0.01,
    dotOffset: 0.004,
    dotRadius: 0.0062,
    footBand: 0.002,
    showDots: true,
    showFootDots: true,
  },
};
const circles = (svg) =>
  [...svg.matchAll(/<circle cx="([^"]+)" cy="([^"]+)" r="([^"]+)"/g)].map(
    ([, cx, cy, r]) => ({ cx: Number(cx), cy: Number(cy), r: Number(r) }),
  );

test("A5 output contains only physical, unfilled concentric circle paths", () => {
  const output = buildPlotSvg({
    ...base,
    surfaceDots: dotsOf([
      [-0.4, 1, 0, 0.6],
      [0.4, 1, 0, 1.4],
    ]),
  });
  assert.equal(output.width, 148);
  assert.equal(output.height, 210);
  assert.match(
    output.svg,
    /width="148mm" height="210mm" viewBox="0 0 148 210"/,
  );
  assert.match(output.svg, /fill="none"/);
  assert.match(output.svg, /stroke="#000000"/);
  assert.doesNotMatch(output.svg, /<(?:image|rect|mask|clipPath|filter)\b/);
  const paths = circles(output.svg),
    small = paths.filter((p) => p.cx < 74),
    large = paths.filter((p) => p.cx > 74);
  assert.ok(small.length >= 1);
  assert.ok(large.length > small.length);
  assert.ok(paths.every((p) => p.r > 0 && p.cy === 105));
  assert.equal(new Set(small.map((p) => p.cx)).size, 1);
  assert.equal(new Set(large.map((p) => p.cx)).size, 1);
  assert.equal(new Set(large.map((p) => p.r)).size, large.length);
  assert.equal(output.stats.visibleDots, 2);
  assert.equal(output.stats.circles, paths.length);
});

test("mesh depth removes rear dots while retaining front and coplanar centres", () => {
  const mesh = meshOf(
    [
      [-0.8, 1, -0.8],
      [0.8, 1, -0.8],
      [0.8, 1, 0.8],
      [-0.8, 1, 0.8],
    ],
    [0, 1, 2, 0, 2, 3],
  );
  const output = buildPlotSvg({
    ...base,
    mesh,
    surfaceDots: dotsOf([
      [-0.3, 0.5, 0],
      [0, 1.5, 0],
      [0.3, 1, 0],
    ]),
    settings: { ...base.settings, dotOffset: 0 },
  });
  assert.equal(output.stats.eligibleDots, 3);
  assert.equal(output.stats.visibleDots, 2);
  assert.equal(output.stats.hiddenDots, 1);
  assert.ok(circles(output.svg).every((p) => p.cx >= 74));
  // Two-sided geometry must occlude identically after reversing triangle winding.
  assert.equal(
    output.svg,
    buildPlotSvg({
      ...base,
      mesh: { ...mesh, indices: new Uint32Array([2, 1, 0, 3, 2, 0]) },
      surfaceDots: dotsOf([
        [-0.3, 0.5, 0],
        [0, 1.5, 0],
        [0.3, 1, 0],
      ]),
      settings: { ...base.settings, dotOffset: 0 },
    }).svg,
  );
});

test("mesh clipping uses perspective-correct raw height and linear screen depth", () => {
  const lowTerrain = meshOf([
    [-1, 0, 1],
    [1, 0, 1],
    [0, 4, 4],
  ]);
  assert.equal(
    createOccluder(lowTerrain, perspective, 1).isOccluded(0, 1 / 3, 0.5),
    false,
  );
  const highTerrain = meshOf([
    [-4, 0, 4],
    [4, 0, 4],
    [0, 1, 1],
  ]);
  const occluder = createOccluder(highTerrain, perspective, 0.5);
  assert.equal(occluder.isOccluded(0, 1 / 3, 0.75), true);
  assert.equal(occluder.isOccluded(0, 1 / 3, 0.4), false);
});

test("near-plane clipping retains visible triangle fragments without phantom occluders", () => {
  const mesh = meshOf([
    [-0.5, 0, 0.5],
    [1, 0, 2],
    [0, 2, 2],
  ]);
  const occluder = createOccluder(mesh, perspective, 0.25);
  assert.equal(occluder.isOccluded(1 / 6, 1 / 3, 0.5), true);
  assert.equal(occluder.isOccluded(-1 / 3, 1 / 3, 0.5), false);
  assert.equal(projectPoint([0, 0.5, -2], perspective), null);
  assert.equal(projectPoint([0, 0.5, 0.5], perspective), null);
});

test("height cutoff removes the base and changes occlusion instead of shifting geometry", () => {
  const mesh = meshOf([
    [-0.8, 0.5, -0.8],
    [0.8, 0.5, -0.8],
    [0, 0.5, 0.8],
  ]);
  assert.equal(createOccluder(mesh, topDown, 0.4).isOccluded(0, 0, 0.48), true);
  assert.equal(
    createOccluder(mesh, topDown, 0.5).isOccluded(0, 0, 0.48),
    false,
  );
  const output = buildPlotSvg({
    ...base,
    surfaceDots: dotsOf([
      [0, 0, 0],
      [0, 0.01, 0],
      [0.2, 0.02, 0],
    ]),
  });
  assert.equal(output.stats.eligibleDots, 1);
  assert.equal(output.stats.visibleDots, 1);
});

test("foot points follow the cutoff plane with offset while retaining the raw height band", () => {
  const output = buildPlotSvg({
    ...base,
    viewProjection: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0.1, 0, 0, 0, 0.5, 1],
    surfaceDots: dotsOf([]),
    footDots: dotsOf([
      [-0.6, 0, 0],
      [-0.3, 0.009, 0],
      [0.3, 0.011, 0],
      [0.6, 0.02, 0],
    ]),
  });
  assert.equal(output.stats.eligibleDots, 2);
  assert.equal(output.stats.visibleDots, 2);
  // Both sides of the height band share y = 0.01 + 0.004, not their raw height.
  assert.ok(
    circles(output.svg).every((circle) => Math.abs(circle.cy - 103.53) < 1e-5),
  );
  const cutoffRim = {
    ...base,
    footDots: dotsOf([[0, 0.01, 0]]),
    mesh: meshOf([
      [-0.8, 0.012, -0.8],
      [0.8, 0.012, -0.8],
      [0, 0.012, 0.8],
    ]),
  };
  assert.equal(buildPlotSvg(cutoffRim).stats.visibleDots, 1);
  assert.equal(
    buildPlotSvg({
      ...cutoffRim,
      settings: { ...base.settings, dotOffset: 0 },
    }).stats.visibleDots,
    0,
  );
  const hidden = buildPlotSvg({
    ...base,
    footDots: dotsOf([[0, 0.01, 0]]),
    mesh: meshOf([
      [-0.8, 0.5, -0.8],
      [0.8, 0.5, -0.8],
      [0, 0.5, 0.8],
    ]),
  });
  assert.equal(hidden.stats.visibleDots, 0);
  assert.equal(hidden.stats.hiddenDots, 1);
  assert.equal(
    buildPlotSvg({
      ...base,
      footDots: dotsOf([[0, 0.01, 0]]),
      settings: { ...base.settings, footBand: 0 },
    }).stats.eligibleDots,
    0,
  );
});

test("dot centre lifting is applied before projection and occlusion", () => {
  const mesh = meshOf([
    [-0.8, 0.5, -0.8],
    [0.8, 0.5, -0.8],
    [0, 0.5, 0.8],
  ]);
  const source = { ...base, mesh, surfaceDots: dotsOf([[0, 0.49, 0]]) };
  assert.equal(
    buildPlotSvg({ ...source, settings: { ...base.settings, dotOffset: 0 } })
      .stats.visibleDots,
    0,
  );
  assert.equal(
    buildPlotSvg({ ...source, settings: { ...base.settings, dotOffset: 0.02 } })
      .stats.visibleDots,
    1,
  );
});

test("complete circles stay on the sheet and points behind the camera are omitted", () => {
  const output = buildPlotSvg({
    ...base,
    surfaceDots: dotsOf([
      [0.999, 1, 0],
      [0, 1, 0],
      [2, 1, 0],
    ]),
  });
  assert.equal(output.stats.visibleDots, 1);
  assert.equal(output.stats.hiddenDots, 2);
  const behind = buildPlotSvg({
    ...base,
    viewProjection: perspective,
    surfaceDots: dotsOf([
      [0, 0.1, -2],
      [0, 0.1, 0.5],
    ]),
  });
  assert.equal(behind.stats.visibleDots, 0);
});

test("empty or disabled ink layers produce a valid empty SVG", () => {
  const output = buildPlotSvg({
    ...base,
    surfaceDots: dotsOf([[0, 1, 0]]),
    footDots: dotsOf([[0, 0.01, 0]]),
    settings: { ...base.settings, showDots: false, showFootDots: false },
  });
  assert.match(output.svg, /^<svg\b/);
  assert.match(output.svg, /<\/svg>$/);
  assert.equal(circles(output.svg).length, 0);
  assert.deepEqual(output.stats, {
    visibleDots: 0,
    hiddenDots: 0,
    eligibleDots: 0,
    circles: 0,
  });
});

test("seeded source data yields deterministic SVG and ignores raster wash options", () => {
  const settings = {
    ...base.settings,
    dotZJitter: 0.003,
    lineSpacingMin: 0.2,
    lineSpacingMax: 0.3,
    pointSpacingMin: 0.15,
    pointSpacingMax: 0.2,
    footSpacing: 0.2,
  };
  const data = {
    ...base,
    settings,
    mesh: createMountainMesh(undefined, 20),
    surfaceDots: createInkDots(undefined, settings),
    footDots: createFootDots(undefined, settings),
  };
  const first = buildPlotSvg(data);
  assert.equal(
    first.svg,
    buildPlotSvg({
      ...data,
      settings: { ...settings, hideBaseInk: true, invertInk: true },
    }).svg,
  );
  assert.equal(first.svg, buildPlotSvg(data).svg);
  assert.ok(first.stats.visibleDots > 0);
});

test("invalid physical settings and oversized circle output fail before unbounded work", () => {
  for (const paper of [
    { width: 0 },
    { height: NaN },
    { ringSpacing: 0 },
    { strokeWidth: -1 },
  ])
    assert.throws(() => buildPlotSvg({ ...base, paper }), RangeError);
  assert.throws(
    () =>
      buildPlotSvg({
        ...base,
        surfaceDots: dotsOf([[0, 1, 0]]),
        paper: { ringSpacing: 1e-9 },
      }),
    /250000|250,000/,
  );
  assert.throws(
    () => buildPlotSvg({ ...base, viewProjection: [1, 2] }),
    RangeError,
  );
  assert.throws(
    () => createOccluder(meshOf([[0, 1, 0]], [0, 1, 2]), topDown, 0.01),
    RangeError,
  );
});
