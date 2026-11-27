import assert from "node:assert/strict";
import test from "node:test";
import * as mountain from "../src/mountain.js";
import {
  DEFAULT_SHAPE,
  heightAt,
  createMountainMesh,
  createInkDots,
} from "../src/mountain.js";

const smoothShape = {
  ...DEFAULT_SHAPE,
  height: 2,
  power: 2,
  noiseAmplitude: 0,
};

test("the noiseless mountain follows River’s sine envelope", () => {
  for (const [x, z, expected] of [
    [0, 0, 2],
    [0.5, 0, 1],
    [0.5, 0.5, 0.5],
  ]) {
    assert.ok(Math.abs(heightAt(x, z, smoothShape) - expected) < 1e-12);
  }
});

test("the mountain ends at zero on and outside all four boundaries", () => {
  for (const [x, z] of [
    [-1, 0],
    [1, 0.3],
    [0, -1],
    [0.2, 1],
    [-2, 0],
    [0, 1.1],
  ]) {
    assert.equal(heightAt(x, z), 0);
  }
  assert.ok(heightAt(0, 0) > 0);
});

test("shape noise is deterministic, seed dependent, asymmetric and smooth", () => {
  const point = [0.21, -0.18];
  assert.equal(heightAt(...point), heightAt(...point, { ...DEFAULT_SHAPE }));
  assert.notEqual(
    heightAt(...point),
    heightAt(...point, { ...DEFAULT_SHAPE, seed: 78 }),
  );
  assert.ok(
    Math.abs(heightAt(...point) - heightAt(-point[0], point[1])) > 0.001,
  );
  let largestSecondDifference = 0;
  for (let i = 1; i < 199; i++) {
    const x = -1 + i * 0.01;
    const before = heightAt(x - 0.01, 0.17);
    const current = heightAt(x, 0.17);
    const after = heightAt(x + 0.01, 0.17);
    assert.ok(Number.isFinite(current) && current >= 0);
    largestSecondDifference = Math.max(
      largestSecondDifference,
      Math.abs(after - 2 * current + before),
    );
  }
  assert.ok(
    largestSecondDifference < 0.04,
    "the profile must not contain sharp noise steps",
  );
});

test("mesh vertices expose the shared raw height, UVs and upward unit normals", () => {
  const { vertices, indices, vertexCount } = createMountainMesh(smoothShape, 4);
  assert.ok(vertices instanceof Float32Array);
  assert.ok(indices instanceof Uint32Array);
  assert.equal(vertexCount, 25);
  assert.equal(vertices.length, vertexCount * 8);
  assert.equal(indices.length, 96);
  let foundPeak = false;
  for (let i = 0; i < vertices.length; i += 8) {
    const [x, h, z, u, v, nx, ny, nz] = vertices.subarray(i, i + 8);
    assert.ok([x, h, z, u, v, nx, ny, nz].every(Number.isFinite));
    assert.ok(x >= -1 && x <= 1 && z >= -1 && z <= 1);
    assert.ok(u >= 0 && u <= 1 && v >= 0 && v <= 1);
    assert.ok(Math.abs(h - heightAt(x, z, smoothShape)) < 1e-6);
    assert.ok(ny > 0);
    assert.ok(Math.abs(Math.hypot(nx, ny, nz) - 1) < 1e-6);
    if (x === 0 && z === 0) {
      assert.equal(h, 2);
      assert.ok(Math.abs(nx) < 1e-6 && Math.abs(nz) < 1e-6);
      foundPeak = true;
    }
    if (x === 0.5 && z === 0)
      assert.ok(nx > 0.9, "normals must follow the slope");
  }
  assert.ok(foundPeak);
});

test("every mesh triangle has counter-clockwise winding viewed from above", () => {
  const { vertices, indices, vertexCount } = createMountainMesh(
    DEFAULT_SHAPE,
    6,
  );
  assert.ok(indices.length > 0);
  for (let i = 0; i < indices.length; i += 3) {
    const [a, b, c] = indices.subarray(i, i + 3);
    assert.ok(a < vertexCount && b < vertexCount && c < vertexCount);
    const abx = vertices[b * 8] - vertices[a * 8];
    const abz = vertices[b * 8 + 2] - vertices[a * 8 + 2];
    const acx = vertices[c * 8] - vertices[a * 8];
    const acz = vertices[c * 8 + 2] - vertices[a * 8 + 2];
    assert.ok(abz * acx - abx * acz > 0);
  }
});

test("mesh resolution must be a positive bounded integer", () => {
  for (const value of [0, -1, 1.5, NaN, Infinity, 100000]) {
    assert.throws(() => createMountainMesh(DEFAULT_SHAPE, value), RangeError);
  }
});

test("ink instances carry raw surface height and bounded material variation", () => {
  const { instances, count } = createInkDots();
  assert.ok(instances instanceof Float32Array);
  assert.equal(instances.length, count * 8);
  assert.ok(count > 1000 && count < 200000);
  for (let i = 0; i < instances.length; i += 8) {
    const [x, h, z, size, shade, angle, aspect, seed] = instances.subarray(
      i,
      i + 8,
    );
    assert.ok(
      [x, h, z, size, shade, angle, aspect, seed].every(Number.isFinite),
    );
    assert.ok(x >= -1 && x <= 1 && z >= -1 && z <= 1);
    assert.ok(Math.abs(h - heightAt(x, z)) < 1e-6);
    assert.ok(size >= 0.6 && size <= 1.4);
    assert.ok(shade >= 0 && shade <= 1);
    assert.ok(angle >= 0 && angle <= Math.PI * 2);
    assert.ok(aspect >= 0.7 && aspect <= 1.3);
    assert.ok(seed >= 0 && seed <= 1);
  }
});

test("ink rows have fixed z and independently variable row and point gaps", () => {
  const { instances } = createInkDots(DEFAULT_SHAPE, {
    lineSpacingMin: 0.06,
    lineSpacingMax: 0.11,
    pointSpacingMin: 0.025,
    pointSpacingMax: 0.055,
  });
  const rows = new Map();
  for (let i = 0; i < instances.length; i += 8) {
    const x = instances[i];
    const z = instances[i + 2];
    if (!rows.has(z)) rows.set(z, []);
    rows.get(z).push(x);
  }
  const zs = [...rows.keys()];
  const rowGaps = zs.slice(1).map((z, i) => z - zs[i]);
  const pointGaps = [...rows.values()].flatMap((xs) =>
    xs.slice(1).map((x, i) => x - xs[i]),
  );
  assert.ok(rowGaps.length > 10);
  assert.ok(pointGaps.length > 100);
  assert.ok(rowGaps.every((gap) => gap >= 0.06 - 1e-6 && gap <= 0.11 + 1e-6));
  assert.ok(
    pointGaps.every((gap) => gap >= 0.025 - 1e-6 && gap <= 0.055 + 1e-6),
  );
  assert.ok(Math.max(...rowGaps) - Math.min(...rowGaps) > 0.02);
  assert.ok(Math.max(...pointGaps) - Math.min(...pointGaps) > 0.02);
});

test("ink positions and material variation stay reproducible across shape edits", () => {
  const first = createInkDots();
  assert.deepEqual(first, createInkDots({ ...DEFAULT_SHAPE }));
  const taller = createInkDots({ ...DEFAULT_SHAPE, height: 3.5, power: 3 });
  assert.equal(first.count, taller.count);
  for (let i = 0; i < first.instances.length; i++) {
    if (i % 8 !== 1) assert.equal(first.instances[i], taller.instances[i]);
  }
  assert.notDeepEqual(first, createInkDots({ ...DEFAULT_SHAPE, seed: 78 }));
});

test("reversing a spacing range normalizes to the same reproducible samples", () => {
  const ordered = createInkDots(DEFAULT_SHAPE, {
    lineSpacingMin: 0.08,
    lineSpacingMax: 0.12,
    pointSpacingMin: 0.03,
    pointSpacingMax: 0.04,
  });
  const reversed = createInkDots(DEFAULT_SHAPE, {
    lineSpacingMin: 0.12,
    lineSpacingMax: 0.08,
    pointSpacingMin: 0.04,
    pointSpacingMax: 0.03,
  });
  assert.ok(ordered.count > 100);
  assert.deepEqual(ordered, reversed);
});

test("nonpositive and nonfinite spacing is rejected before sampling", () => {
  for (const key of [
    "lineSpacingMin",
    "lineSpacingMax",
    "pointSpacingMin",
    "pointSpacingMax",
  ]) {
    for (const value of [0, -0.01, NaN, Infinity]) {
      assert.throws(
        () => createInkDots(DEFAULT_SHAPE, { [key]: value }),
        RangeError,
      );
    }
  }
});

test("excessive sample density fails explicitly instead of freezing the UI", () => {
  assert.throws(
    () =>
      createInkDots(DEFAULT_SHAPE, {
        lineSpacingMin: 0.001,
        lineSpacingMax: 0.001,
        pointSpacingMin: 0.001,
        pointSpacingMax: 0.001,
      }),
    /200[,.]?000/,
  );
  assert.throws(
    () =>
      createInkDots(DEFAULT_SHAPE, {
        lineSpacingMin: Number.MIN_VALUE,
        lineSpacingMax: Number.MIN_VALUE,
      }),
    /200[,.]?000/,
  );
});

test("z jitter moves each dot independently without changing x samples or ink appearance", () => {
  const baseline = createInkDots(DEFAULT_SHAPE, { dotZJitter: 0 });
  assert.deepEqual(baseline, createInkDots());
  const jittered = createInkDots(DEFAULT_SHAPE, { dotZJitter: 0.003 });
  assert.equal(jittered.count, baseline.count);
  assert.deepEqual(
    jittered,
    createInkDots(DEFAULT_SHAPE, { dotZJitter: 0.003 }),
  );
  let moved = 0;
  let changedHeight = 0;
  const displacements = new Set();
  for (let i = 0; i < baseline.instances.length; i += 8) {
    const a = baseline.instances;
    const b = jittered.instances;
    assert.equal(a[i], b[i]);
    assert.deepEqual(a.subarray(i + 3, i + 8), b.subarray(i + 3, i + 8));
    const dz = b[i + 2] - a[i + 2];
    assert.ok(Math.abs(dz) <= 0.003 + 1e-6);
    assert.ok(b[i + 2] >= -1 && b[i + 2] <= 1);
    assert.ok(Math.abs(b[i + 1] - heightAt(b[i], b[i + 2])) < 1e-6);
    if (Math.abs(dz) > 1e-6) moved++;
    if (Math.abs(b[i + 1] - a[i + 1]) > 1e-6) changedHeight++;
    displacements.add(dz.toFixed(5));
  }
  assert.ok(
    moved > baseline.count * 0.95,
    "jitter must affect nearly every dot",
  );
  assert.ok(
    changedHeight > baseline.count * 0.8,
    "dots must resample the displaced surface",
  );
  assert.ok(
    displacements.size > 100,
    "jitter must vary per point rather than per row",
  );
});

test("z jitter clamps displaced points to the mountain domain and rejects invalid amplitude", () => {
  const { instances } = createInkDots(DEFAULT_SHAPE, { dotZJitter: 0.2 });
  let boundaryPoints = 0;
  for (let i = 0; i < instances.length; i += 8) {
    const [x, h, z] = instances.subarray(i, i + 3);
    assert.ok(z >= -1 && z <= 1);
    assert.ok(Math.abs(h - heightAt(x, z)) < 1e-6);
    if (Math.abs(z) === 1) {
      boundaryPoints++;
      assert.equal(h, 0);
    }
  }
  assert.ok(boundaryPoints > 0);
  for (const dotZJitter of [-0.01, NaN, Infinity]) {
    assert.throws(
      () => createInkDots(DEFAULT_SHAPE, { dotZJitter }),
      RangeError,
    );
  }
});

test("foot dots scatter through the xz domain and carry the shared unclipped surface height", () => {
  assert.equal(typeof mountain.createFootDots, "function");
  const footSpacing = 0.2;
  const { instances, count } = mountain.createFootDots(DEFAULT_SHAPE, {
    footSpacing,
  });
  assert.equal(count, 100);
  assert.ok(instances instanceof Float32Array);
  assert.equal(instances.length, count * 8);
  let low = 0;
  let high = 0;
  const zs = new Set();
  for (let row = 0; row < 10; row++) {
    for (let column = 0; column < 10; column++) {
      const i = (row * 10 + column) * 8;
      const [x, h, z, size, shade, angle, aspect, seed] = instances.subarray(
        i,
        i + 8,
      );
      assert.ok(
        [x, h, z, size, shade, angle, aspect, seed].every(Number.isFinite),
      );
      assert.ok(
        x >= -1 + column * 0.2 - 1e-6 && x <= -1 + (column + 1) * 0.2 + 1e-6,
      );
      assert.ok(z >= -1 + row * 0.2 - 1e-6 && z <= -1 + (row + 1) * 0.2 + 1e-6);
      assert.ok(Math.abs(h - heightAt(x, z)) < 1e-6);
      assert.ok(size >= 0.6 && size <= 1.4);
      assert.ok(shade >= 0 && shade <= 1 && seed >= 0 && seed <= 1);
      assert.ok(
        angle >= 0 && angle <= Math.PI * 2 && aspect >= 0.7 && aspect <= 1.3,
      );
      if (h < 0.012) low++;
      if (h > 0.1) high++;
      zs.add(z);
    }
  }
  assert.ok(
    low > 0 && high > 0,
    "height clipping belongs to the shader, not sampling",
  );
  assert.equal(zs.size, count, "foot dots must not form fixed-z rows");
});

test("foot dots are seeded and preserve xz placement and ink variation across shape changes", () => {
  assert.equal(typeof mountain.createFootDots, "function");
  const options = { footSpacing: 0.1 };
  const first = mountain.createFootDots(DEFAULT_SHAPE, options);
  assert.deepEqual(
    first,
    mountain.createFootDots({ ...DEFAULT_SHAPE }, options),
  );
  assert.notDeepEqual(
    first,
    mountain.createFootDots({ ...DEFAULT_SHAPE, seed: 78 }, options),
  );
  const taller = mountain.createFootDots(
    { ...DEFAULT_SHAPE, height: 3 },
    options,
  );
  assert.equal(first.count, taller.count);
  for (let i = 0; i < first.instances.length; i++) {
    if (i % 8 !== 1) assert.equal(first.instances[i], taller.instances[i]);
  }
  assert.equal(mountain.createFootDots().count, 40000);
  assert.ok(
    mountain.createFootDots(DEFAULT_SHAPE, { footSpacing: 0.3 }).count <
      first.count,
  );
});

test("foot sampling rejects invalid or excessive density before allocation", () => {
  assert.equal(typeof mountain.createFootDots, "function");
  for (const footSpacing of [0, -0.01, NaN, Infinity]) {
    assert.throws(
      () => mountain.createFootDots(DEFAULT_SHAPE, { footSpacing }),
      RangeError,
    );
  }
  for (const footSpacing of [0.001, Number.MIN_VALUE]) {
    assert.throws(
      () => mountain.createFootDots(DEFAULT_SHAPE, { footSpacing }),
      /200[,.]?000/,
    );
  }
});
