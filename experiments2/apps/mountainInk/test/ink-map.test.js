import assert from "node:assert/strict";
import test from "node:test";
import { bakeInkIntoMesh } from "../src/ink-map.js";

const image = {
  width: 2,
  height: 2,
  data: new Uint8ClampedArray([
    0, 10, 20, 255, 64, 10, 20, 255, 128, 10, 20, 255, 255, 10, 20, 255,
  ]),
};
const meshAt = (points) => ({
  vertices: new Float32Array(
    points.flatMap(([u, v]) => [0.2, 1.4, -0.3, u, v, 0.1, 0.9, -0.2]),
  ),
  indices: new Uint32Array([0, 1, 2]),
  vertexCount: points.length,
});
const inkAt = (u, v, source = image) =>
  bakeInkIntoMesh(meshAt([[u, v]]), source).vertices[8];
const near = (actual, expected) =>
  assert.ok(Math.abs(actual - expected) < 1e-7, `${actual} != ${expected}`);

test("ink sampling preserves each image corner and clamps out-of-range UVs", () => {
  near(inkAt(0, 0), 0);
  near(inkAt(1, 0), 64 / 255);
  near(inkAt(0, 1), 128 / 255);
  near(inkAt(1, 1), 1);
  near(inkAt(-2, 3), 128 / 255);
});

test("ink sampling interpolates between four pixels in both dimensions", () => {
  near(inkAt(0.5, 0.5), (0 + 64 + 128 + 255) / (4 * 255));
  near(
    inkAt(0.25, 0.75),
    (0 * 0.75 * 0.25 +
      64 * 0.25 * 0.25 +
      128 * 0.75 * 0.75 +
      255 * 0.25 * 0.75) /
      255,
  );
  near(
    inkAt(0.4, 0.8, {
      width: 1,
      height: 1,
      data: new Uint8Array([100, 0, 0, 255]),
    }),
    100 / 255,
  );
});

test("baking appends ink while preserving geometry, UVs, normals and indices", () => {
  const mesh = meshAt([
    [0, 0],
    [0.5, 0.5],
    [1, 1],
  ]);
  const original = mesh.vertices.slice();
  const result = bakeInkIntoMesh(mesh, image);
  assert.equal(result.vertexCount, mesh.vertexCount);
  assert.equal(result.indices, mesh.indices);
  assert.equal(result.vertices.length, 27);
  for (let i = 0; i < mesh.vertexCount; i++) {
    assert.deepEqual(
      result.vertices.slice(i * 9, i * 9 + 8),
      original.slice(i * 8, i * 8 + 8),
    );
  }
  assert.deepEqual(mesh.vertices, original);
});

test("invalid images and non-finite UVs fail before producing corrupted vertices", () => {
  for (const bad of [
    null,
    { ...image, width: 0 },
    { ...image, height: 1.5 },
    { ...image, data: new Uint8Array(3) },
  ]) {
    assert.throws(() => bakeInkIntoMesh(meshAt([[0, 0]]), bad), RangeError);
  }
  assert.throws(() => bakeInkIntoMesh(meshAt([[NaN, 0]]), image), RangeError);
});
