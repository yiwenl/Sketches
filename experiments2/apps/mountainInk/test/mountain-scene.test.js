import assert from "node:assert/strict";
import test from "node:test";
import {
  DEFAULT_COMPOSITION,
  MOUNTAIN_LAYOUT,
  createMountainLayout,
  createMountainScene,
} from "../src/mountain-scene.js";
import {
  DEFAULT_SHAPE,
  createMountainMesh,
  createInkDots,
  createFootDots,
  heightAt,
} from "../src/mountain.js";

const sparse = {
  lineSpacingMin: 0.35,
  lineSpacingMax: 0.45,
  pointSpacingMin: 0.3,
  pointSpacingMax: 0.4,
  footSpacing: 0.4,
  dotZJitter: 0.01,
};
const close = (actual, expected, epsilon = 1e-6) =>
  assert.ok(Math.abs(actual - expected) < epsilon, `${actual} ≠ ${expected}`);

test("single mountain retains the original geometry, sampling and shape exactly", () => {
  const settings = { ...sparse, multiMountains: false, height: 1.7, seed: 128 };
  const scene = createMountainScene(settings, { resolution: 8 });
  assert.equal(scene.mountainCount, 1);
  assert.deepEqual(scene.mesh, createMountainMesh(settings, 8));
  assert.deepEqual(scene.surfaceDots, createInkDots(settings, settings));
  assert.deepEqual(scene.footDots, createFootDots(settings, settings));
  assert.deepEqual(scene.layout, [
    {
      x: 0,
      z: 0,
      width: 1,
      depth: 1,
      shape: { ...DEFAULT_SHAPE, height: 1.7, seed: 128 },
    },
  ]);
});

test("the staggered layout has reproducible individual shapes and controllable height variation", () => {
  const layout = createMountainLayout();
  assert.equal(layout.length, DEFAULT_COMPOSITION.mountainCount);
  assert.equal(layout.length, 10);
  assert.equal(new Set(layout.map((mountain) => mountain.shape.seed)).size, 10);
  assert.ok(new Set(layout.map((mountain) => mountain.shape.height)).size >= 4);
  assert.ok(Math.max(...layout.map((mountain) => mountain.z)) > 0);
  assert.ok(Math.min(...layout.map((mountain) => mountain.z)) < 0);
  assert.deepEqual(layout, createMountainLayout());
  const sameHeight = createMountainLayout({ heightVariation: 0, height: 2 });
  assert.ok(sameHeight.every((mountain) => mountain.shape.height === 2));
  const spaced = createMountainLayout({
    mountainSpacing: 1.5,
    mountainCount: 3,
  });
  assert.equal(spaced.length, 3);
  spaced.forEach((mountain, index) => {
    close(mountain.x, layout[index].x * 1.5);
    close(mountain.z, layout[index].z * 1.5);
    assert.equal(mountain.width, layout[index].width);
    assert.equal(mountain.depth, layout[index].depth);
    assert.deepEqual(mountain.shape, layout[index].shape);
  });
  assert.notDeepEqual(createMountainLayout({ seed: 78 }), layout);
});

test("merged meshes transform positions and normals while preserving UVs and triangle ownership", () => {
  const scene = createMountainScene(
    { ...sparse, mountainCount: 3 },
    { resolution: 4 },
  );
  const verticesPerMountain = 25;
  const indicesPerMountain = 96;
  assert.equal(scene.mesh.vertexCount, verticesPerMountain * 3);
  assert.equal(scene.mesh.indices.length, indicesPerMountain * 3);
  scene.layout.forEach((mountain, mountainIndex) => {
    const source = createMountainMesh(mountain.shape, 4);
    for (let vertex = 0; vertex < verticesPerMountain; vertex++) {
      const a = source.vertices.subarray(vertex * 8, vertex * 8 + 8);
      const start = (mountainIndex * verticesPerMountain + vertex) * 8;
      const b = scene.mesh.vertices.subarray(start, start + 8);
      close(b[0], a[0] * mountain.width + mountain.x);
      assert.equal(b[1], a[1]);
      close(b[2], a[2] * mountain.depth + mountain.z);
      assert.deepEqual(
        Array.from(b.subarray(3, 5)),
        Array.from(a.subarray(3, 5)),
      );
      const normal = [a[5] / mountain.width, a[6], a[7] / mountain.depth];
      const length = Math.hypot(...normal);
      normal.forEach((component, axis) =>
        close(b[5 + axis], component / length),
      );
      close(Math.hypot(...b.subarray(5, 8)), 1);
    }
    source.indices.forEach((index, i) => {
      assert.equal(
        scene.mesh.indices[mountainIndex * indicesPerMountain + i],
        index + mountainIndex * verticesPerMountain,
      );
    });
  });
});

test("surface and foot dots share transformed xz coordinates and retain raw height and ink variation", () => {
  const scene = createMountainScene(
    { ...sparse, mountainCount: 2 },
    { resolution: 4 },
  );
  for (const [key, generate] of [
    ["surfaceDots", createInkDots],
    ["footDots", createFootDots],
  ]) {
    let offset = 0;
    for (const mountain of scene.layout) {
      const source = generate(mountain.shape, sparse);
      for (let i = 0; i < source.instances.length; i += 8) {
        const a = source.instances.subarray(i, i + 8);
        const b = scene[key].instances.subarray(offset + i, offset + i + 8);
        close(b[0], a[0] * mountain.width + mountain.x);
        assert.equal(b[1], a[1]);
        close(b[2], a[2] * mountain.depth + mountain.z);
        assert.deepEqual(Array.from(b.subarray(3)), Array.from(a.subarray(3)));
        close(b[1], heightAt(a[0], a[2], mountain.shape));
      }
      offset += source.instances.length;
    }
    assert.equal(scene[key].count * 8, offset);
  }
});

test("optional mesh and foot rebuilds leave surface data and layout deterministic", () => {
  const settings = { ...sparse, mountainCount: 3 };
  const all = createMountainScene(settings, { resolution: 4 });
  const dotsOnly = createMountainScene(settings, {
    includeMesh: false,
    includeFoot: false,
  });
  assert.equal(dotsOnly.mesh, null);
  assert.equal(dotsOnly.footDots, null);
  assert.deepEqual(dotsOnly.surfaceDots, all.surfaceDots);
  assert.deepEqual(dotsOnly.layout, all.layout);
  assert.deepEqual(createMountainScene(settings, { resolution: 4 }), all);
  assert.equal(MOUNTAIN_LAYOUT.length, 10);
});

test("invalid scene controls are rejected before generating geometry", () => {
  for (const mountainCount of [0, 11, 1.5, NaN, Infinity]) {
    assert.throws(() => createMountainLayout({ mountainCount }), /count/i);
  }
  for (const mountainSpacing of [0, -1, NaN, Infinity]) {
    assert.throws(() => createMountainLayout({ mountainSpacing }), /spacing/i);
  }
  for (const heightVariation of [-0.1, 1.51, NaN, Infinity]) {
    assert.throws(
      () => createMountainLayout({ heightVariation }),
      /variation/i,
    );
  }
});

test("combined layers reject excessive density even when each mountain is under its own limit", () => {
  assert.throws(
    () =>
      createMountainScene(
        {
          ...sparse,
          lineSpacingMin: 0.008,
          lineSpacingMax: 0.008,
          pointSpacingMin: 0.008,
          pointSpacingMax: 0.008,
        },
        { includeMesh: false, includeFoot: false },
      ),
    /500000/,
  );
  assert.throws(
    () =>
      createMountainScene(
        {
          ...sparse,
          footSpacing: 0.007,
        },
        { includeMesh: false },
      ),
    /500000/,
  );
});
