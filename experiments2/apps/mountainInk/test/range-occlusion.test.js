import assert from "node:assert/strict";
import test from "node:test";
import { buildPlotSvg } from "../src/plot-svg.js";

const meshOf = (points, indices) => ({
  vertices: new Float32Array(
    points.flatMap(([x, h, z]) => [x, h, z, 0, 0, 0, 1, 0]),
  ),
  indices: new Uint32Array(indices),
  vertexCount: points.length,
});
const dotsOf = (points) => ({
  instances: new Float32Array(
    points.flatMap(([x, h, z]) => [x, h, z, 1, 0.5, 0, 1, 0.5]),
  ),
  count: points.length,
});
const settings = {
  heightThreshold: 0.4,
  dotOffset: 0.004,
  dotRadius: 0.004,
  footBand: 0.026,
  showDots: true,
  showFootDots: true,
};
const circleCentres = (svg) =>
  [...svg.matchAll(/<circle cx="([^"]+)" cy="([^"]+)"/g)].map(([, x, y]) => [
    Number(x),
    Number(y),
  ]);

test("a foreground mountain hides rear surface and foot dots regardless of triangle order", () => {
  // Oblique view: a high foreground shelf covers both rear dot centres.
  const viewProjection = [
    1, 0, 0, 0, 0, 1, -0.05, 0, 0, 0.5, 0.1, 0, 0, 0, 0.5, 1,
  ];
  const points = [
    [-0.8, 1, -0.8],
    [0.8, 1, -0.8],
    [0.8, 1, 0],
    [-0.8, 1, 0],
    [-0.45, 0.6, 0.3],
    [0, 0.6, 0.3],
    [-0.2, 0.6, 0.9],
  ];
  const front = [0, 1, 2, 0, 2, 3];
  const rear = [4, 5, 6];
  const source = {
    paper: { margin: 0 },
    viewProjection,
    right: [1, 0, 0],
    settings,
    surfaceDots: dotsOf([
      [0.2, 1, -0.4],
      [-0.2, 0.6, 0.6],
    ]),
    footDots: dotsOf([[0.25, 0.4, 1]]),
  };
  const unobstructed = buildPlotSvg({
    ...source,
    mesh: meshOf(points, rear),
  });
  assert.equal(unobstructed.stats.visibleDots, 3);

  const combined = buildPlotSvg({
    ...source,
    mesh: meshOf(points, [...front, ...rear]),
  });
  assert.equal(combined.stats.eligibleDots, 3);
  assert.equal(combined.stats.visibleDots, 1);
  assert.equal(combined.stats.hiddenDots, 2);
  // The surviving point is the foreground surface dot, at paper x = 88.8 mm.
  assert.ok(
    circleCentres(combined.svg).every(([x]) => Math.abs(x - 88.8) < 1e-5),
  );
  assert.equal(
    buildPlotSvg({
      ...source,
      mesh: meshOf(points, [...rear, ...front]),
    }).svg,
    combined.svg,
  );
});

test("cutting away the foreground mountain reveals an eligible rear surface dot", () => {
  // In perspective, the taller rear point projects behind the smaller front peak.
  const source = {
    paper: { margin: 0 },
    mesh: meshOf(
      [
        [-0.8, 0.4, 2],
        [0.8, 0.4, 2],
        [0, 1.2, 2.3],
      ],
      [0, 1, 2],
    ),
    surfaceDots: dotsOf([[0, 1.8, 4]]),
    footDots: dotsOf([]),
    viewProjection: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 1, 0, 0, -1, 0],
    right: [1, 0, 0],
  };
  const hidden = buildPlotSvg({ ...source, settings });
  assert.equal(hidden.stats.eligibleDots, 1);
  assert.equal(hidden.stats.visibleDots, 0);
  assert.equal(hidden.stats.hiddenDots, 1);

  const revealed = buildPlotSvg({
    ...source,
    settings: { ...settings, heightThreshold: 1.3 },
  });
  assert.equal(revealed.stats.eligibleDots, 1);
  assert.equal(revealed.stats.visibleDots, 1);
  assert.equal(revealed.stats.hiddenDots, 0);
  assert.ok(circleCentres(revealed.svg).length > 0);
});

test("all mountain foot dots share the changing cutoff plane plus the ink offset", () => {
  const source = {
    paper: { margin: 0 },
    mesh: meshOf([], []),
    surfaceDots: dotsOf([]),
    footDots: dotsOf([
      [-0.6, 0.15, 0],
      [-0.2, 0.17, 0],
      [0.2, 0.31, 0],
      [0.6, 0.33, 0],
    ]),
    viewProjection: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0.1, 0, 0, 0, 0.5, 1],
    right: [1, 0, 0],
  };
  for (const [heightThreshold, expectedY] of [
    [0.16, 87.78],
    [0.32, 70.98],
  ]) {
    const output = buildPlotSvg({
      ...source,
      settings: { ...settings, heightThreshold },
    });
    assert.equal(output.stats.eligibleDots, 2);
    assert.equal(output.stats.visibleDots, 2);
    assert.ok(
      circleCentres(output.svg).every(
        ([, y]) => Math.abs(y - expectedY) < 1e-5,
      ),
    );
  }
});
