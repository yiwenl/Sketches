const MIN_W = 1e-9;
const DEPTH_EPSILON = 1e-7;
const GRID_SIZE = 48;
const TRIANGLE_STRIDE = 16;

export function validateProjection(matrix) {
  if (
    !matrix ||
    matrix.length !== 16 ||
    !Array.from(matrix).every(Number.isFinite)
  ) {
    throw new RangeError(
      "View projection must contain 16 finite column-major values",
    );
  }
}

function transform([x, y, z], matrix, height = y) {
  return [
    matrix[0] * x + matrix[4] * y + matrix[8] * z + matrix[12],
    matrix[1] * x + matrix[5] * y + matrix[9] * z + matrix[13],
    matrix[2] * x + matrix[6] * y + matrix[10] * z + matrix[14],
    matrix[3] * x + matrix[7] * y + matrix[11] * z + matrix[15],
    height,
  ];
}

/** WebGPU NDC: x/y in [-1,1], z in [0,1]. XY is not clipped, for radius projection. */
export function projectPoint(point, matrix) {
  const [x, y, z, w] = transform(point, matrix);
  if (![x, y, z, w].every(Number.isFinite) || w <= MIN_W || z < 0 || z > w)
    return null;
  return { x: x / w, y: y / w, z: z / w, w };
}

// Clip in homogeneous space before division. Attributes remain linear along
// each original edge; raw height is perspective-corrected at the query below.
const planes = [
  (vertex) => vertex[3] - MIN_W,
  (vertex) => vertex[2],
  (vertex) => vertex[3] - vertex[2],
  (vertex) => vertex[0] + vertex[3],
  (vertex) => vertex[3] - vertex[0],
  (vertex) => vertex[1] + vertex[3],
  (vertex) => vertex[3] - vertex[1],
];
function clipTriangle(vertices) {
  let polygon = vertices;
  for (const distance of planes) {
    let inside = 0;
    for (const vertex of polygon) if (distance(vertex) >= 0) inside++;
    if (inside === 0) return [];
    if (inside === polygon.length) continue;
    const result = [];
    let previous = polygon[polygon.length - 1],
      previousDistance = distance(previous);
    for (const current of polygon) {
      const currentDistance = distance(current);
      if (previousDistance >= 0 !== currentDistance >= 0) {
        const t = previousDistance / (previousDistance - currentDistance);
        result.push(
          previous.map((value, index) => value + (current[index] - value) * t),
        );
      }
      if (currentDistance >= 0) result.push(current);
      previous = current;
      previousDistance = currentDistance;
    }
    polygon = result;
  }
  return polygon;
}

const bin = (coordinate) =>
  Math.max(
    0,
    Math.min(GRID_SIZE - 1, Math.floor((coordinate + 1) * 0.5 * GRID_SIZE)),
  );

/** Exact triangle queries accelerated by a screen-space grid, not a raster depth map. */
export function createOccluder(mesh, matrix, heightThreshold = 0) {
  validateProjection(matrix);
  if (!Number.isFinite(heightThreshold))
    throw new RangeError("Height threshold must be finite");
  if (
    !mesh ||
    !Number.isInteger(mesh.vertexCount) ||
    mesh.vertexCount < 0 ||
    !mesh.vertices ||
    mesh.vertices.length !== mesh.vertexCount * 8 ||
    !mesh.indices ||
    mesh.indices.length % 3 !== 0
  ) {
    throw new RangeError(
      "Occlusion mesh must contain stride-8 vertices and triangle indices",
    );
  }
  const cutoff = Math.fround(heightThreshold);
  const vertices = new Array(mesh.vertexCount);
  for (let i = 0; i < mesh.vertexCount; i++) {
    const offset = i * 8,
      point = Array.from(
        mesh.vertices.subarray
          ? mesh.vertices.subarray(offset, offset + 3)
          : mesh.vertices.slice(offset, offset + 3),
      );
    if (!point.every(Number.isFinite))
      throw new RangeError("Mesh positions must be finite");
    const vertex = transform(point, matrix);
    if (!vertex.every(Number.isFinite))
      throw new RangeError("Projected mesh positions must be finite");
    vertices[i] = vertex;
  }
  const bins = Array.from({ length: GRID_SIZE * GRID_SIZE }, () => []);
  const triangleData = [];
  const addTriangle = (a, b, c) => {
    const projected = [a, b, c].map((v) => [
      v[0] / v[3],
      v[1] / v[3],
      v[2] / v[3],
      1 / v[3],
      v[4] / v[3],
    ]);
    const [pa, pb, pc] = projected;
    const denominator =
      (pb[1] - pc[1]) * (pa[0] - pc[0]) + (pc[0] - pb[0]) * (pa[1] - pc[1]);
    if (Math.abs(denominator) < 1e-18) return;
    const offset = triangleData.length;
    triangleData.push(...pa, ...pb, ...pc, 1 / denominator);
    const x0 = bin(Math.min(pa[0], pb[0], pc[0])),
      x1 = bin(Math.max(pa[0], pb[0], pc[0]));
    const y0 = bin(Math.min(pa[1], pb[1], pc[1])),
      y1 = bin(Math.max(pa[1], pb[1], pc[1]));
    for (let y = y0; y <= y1; y++)
      for (let x = x0; x <= x1; x++) bins[y * GRID_SIZE + x].push(offset);
  };
  for (let i = 0; i < mesh.indices.length; i += 3) {
    const indices = [mesh.indices[i], mesh.indices[i + 1], mesh.indices[i + 2]];
    if (
      !indices.every(
        (index) =>
          Number.isInteger(index) && index >= 0 && index < vertices.length,
      )
    ) {
      throw new RangeError("Mesh triangle index is out of range");
    }
    const triangle = indices.map((index) => vertices[index]);
    if (triangle.every((vertex) => vertex[4] <= cutoff)) continue;
    const polygon = clipTriangle(triangle);
    for (let k = 1; k < polygon.length - 1; k++)
      addTriangle(polygon[0], polygon[k], polygon[k + 1]);
  }
  const triangles = new Float64Array(triangleData);
  return {
    triangleCount: triangles.length / TRIANGLE_STRIDE,
    isOccluded(x, y, depth) {
      if (
        ![x, y, depth].every(Number.isFinite) ||
        x < -1 ||
        x > 1 ||
        y < -1 ||
        y > 1 ||
        depth < 0 ||
        depth > 1
      )
        return false;
      for (const t of bins[bin(y) * GRID_SIZE + bin(x)]) {
        const ax = triangles[t],
          ay = triangles[t + 1],
          bx = triangles[t + 5],
          by = triangles[t + 6],
          cx = triangles[t + 10],
          cy = triangles[t + 11];
        const a =
          ((by - cy) * (x - cx) + (cx - bx) * (y - cy)) * triangles[t + 15];
        const b =
          ((cy - ay) * (x - cx) + (ax - cx) * (y - cy)) * triangles[t + 15];
        const c = 1 - a - b;
        if (a < -1e-10 || b < -1e-10 || c < -1e-10) continue;
        // GPU depth is already z/w, so interpolate it linearly on screen.
        const surfaceDepth =
          a * triangles[t + 2] + b * triangles[t + 7] + c * triangles[t + 12];
        if (depth <= surfaceDepth + DEPTH_EPSILON) continue;
        const inverseW =
          a * triangles[t + 3] + b * triangles[t + 8] + c * triangles[t + 13];
        const height =
          (a * triangles[t + 4] +
            b * triangles[t + 9] +
            c * triangles[t + 14]) /
          inverseW;
        if (height > cutoff) return true;
      }
      return false;
    },
  };
}
