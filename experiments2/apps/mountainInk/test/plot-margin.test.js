import assert from "node:assert/strict";
import test from "node:test";
import { buildPlotSvg } from "../src/plot-svg.js";

const dotsOf = (points) => ({
  instances: new Float32Array(
    points.flatMap(([x, z]) => [x, 1, z, 1, 0.5, 0, 1, 0.5]),
  ),
  count: points.length,
});
const base = {
  mesh: {
    vertices: new Float32Array(),
    indices: new Uint32Array(),
    vertexCount: 0,
  },
  surfaceDots: dotsOf([[0.5, 0.25]]),
  footDots: dotsOf([]),
  viewProjection: [1, 0, 0, 0, 0, 0, -0.1, 0, 0, 1, 0, 0, 0, 0, 0.5, 1],
  right: [1, 0, 0],
  settings: { dotRadius: 0.02 },
};
const circles = (svg) =>
  [...svg.matchAll(/<circle cx="([^"]+)" cy="([^"]+)" r="([^"]+)"/g)].map(
    ([, x, y, r]) => ({ x: Number(x), y: Number(y), r: Number(r) }),
  );
const close = (actual, expected) =>
  assert.ok(Math.abs(actual - expected) < 1e-7, `${actual} != ${expected}`);

test("default A5 margin maps ink centres and radii into a 10 mm inset", () => {
  const output = buildPlotSvg(base);
  const rings = circles(output.svg);
  assert.equal(output.width, 148);
  assert.equal(output.height, 210);
  assert.equal(output.stats.visibleDots, 1);
  assert.ok(rings.length > 1);
  for (const ring of rings) {
    close(ring.x, 106);
    close(ring.y, 81.25);
  }
  close(rings[0].r, 1.0112);
  assert.doesNotMatch(output.svg, /<(?:rect|clipPath|mask|image)\b/);
});

test("zero margin keeps the full paper projection and custom sheets use their inner dimensions", () => {
  const full = circles(buildPlotSvg({ ...base, paper: { margin: 0 } }).svg);
  close(full[0].x, 111);
  close(full[0].y, 78.75);
  close(full[0].r, 1.1692);

  const custom = buildPlotSvg({
    ...base,
    paper: { width: 200, height: 100, margin: 5 },
  });
  assert.equal(custom.width, 200);
  assert.equal(custom.height, 100);
  const rings = circles(custom.svg);
  close(rings[0].x, 147.5);
  close(rings[0].y, 38.75);
  close(rings[0].r, 1.501);
});

test("the complete ink stroke stays inside every margin edge", () => {
  const source = {
    ...base,
    surfaceDots: dotsOf([
      [0, 0],
      [-0.98, 0],
      [0.98, 0],
      [-0.99, 0],
      [0.99, 0],
      [0, -0.99],
      [0, 0.99],
    ]),
  };
  const output = buildPlotSvg(source);
  assert.equal(output.stats.visibleDots, 3);
  assert.equal(output.stats.hiddenDots, 4);
  for (const { x, y, r } of circles(output.svg)) {
    assert.ok(x - r - 0.05 >= 10);
    assert.ok(x + r + 0.05 <= 138);
    assert.ok(y - r - 0.05 >= 10);
    assert.ok(y + r + 0.05 <= 200);
  }
  // The centre and path radius fit at ±0.98, but a wider pen crosses the inset.
  const widePen = buildPlotSvg({ ...source, paper: { strokeWidth: 0.6 } });
  assert.equal(widePen.stats.visibleDots, 1);
  assert.equal(widePen.stats.hiddenDots, 6);
});

test("invalid or collapsed paper margins fail before generating geometry", () => {
  for (const margin of [-1, NaN, Infinity, -Infinity, 74, 100]) {
    assert.throws(() => buildPlotSvg({ ...base, paper: { margin } }), {
      name: "RangeError",
      message: /margin/i,
    });
  }
  assert.throws(
    () =>
      buildPlotSvg({ ...base, paper: { width: 200, height: 100, margin: 50 } }),
    /margin/i,
  );
  assert.doesNotThrow(() => buildPlotSvg({ ...base, paper: { margin: 0 } }));
});
