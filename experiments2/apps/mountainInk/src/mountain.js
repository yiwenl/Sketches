export const DEFAULT_SHAPE = {
  seed: 77,
  height: 1.45,
  power: 2.4,
  noiseAmplitude: 0.55,
  noiseFrequency: 2.4,
};

const MAX_DOTS = 200000;
const TAU = Math.PI * 2;
const DIAGONAL = Math.SQRT1_2;

function hash(x, z, seed) {
  let value = seed ^ Math.imul(x, 0x1f123bb5) ^ Math.imul(z, 0x5f356495);
  value = Math.imul(value ^ (value >>> 16), 0x7feb352d);
  value = Math.imul(value ^ (value >>> 15), 0x846ca68b);
  return (value ^ (value >>> 16)) >>> 0;
}

function randomGenerator(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let value = Math.imul(state ^ (state >>> 15), state | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

function gradient(hashValue, x, z) {
  switch (hashValue & 7) {
    case 0:
      return x;
    case 1:
      return -x;
    case 2:
      return z;
    case 3:
      return -z;
    case 4:
      return (x + z) * DIAGONAL;
    case 5:
      return (x - z) * DIAGONAL;
    case 6:
      return (-x + z) * DIAGONAL;
    default:
      return (-x - z) * DIAGONAL;
  }
}

function smoothNoise(x, z, seed) {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  // Quintic interpolation keeps the gradient continuous at lattice boundaries.
  const u = fx * fx * fx * (fx * (fx * 6 - 15) + 10);
  const v = fz * fz * fz * (fz * (fz * 6 - 15) + 10);
  const a = gradient(hash(ix, iz, seed), fx, fz);
  const b = gradient(hash(ix + 1, iz, seed), fx - 1, fz);
  const c = gradient(hash(ix, iz + 1, seed), fx, fz - 1);
  const d = gradient(hash(ix + 1, iz + 1, seed), fx - 1, fz - 1);
  const near = a + (b - a) * u;
  const far = c + (d - c) * u;
  return (near + (far - near) * v) * 1.6;
}

function resolveShape(shape) {
  const result = { ...DEFAULT_SHAPE, ...shape };
  for (const key of Object.keys(DEFAULT_SHAPE)) {
    if (!Number.isFinite(result[key]))
      throw new RangeError(`${key} must be finite`);
  }
  if (
    result.height < 0 ||
    result.noiseAmplitude < 0 ||
    result.power <= 0 ||
    result.noiseFrequency <= 0
  ) {
    throw new RangeError(
      "Height and noise amplitude must be nonnegative; power and frequency must be positive",
    );
  }
  return result;
}

function surfaceHeight(x, z, shape) {
  if (x <= -1 || x >= 1 || z <= -1 || z >= 1) return 0;
  const hx = Math.sin((x + 1) * Math.PI * 0.5);
  const hz = Math.sin((z + 1) * Math.PI * 0.5);
  const envelope = Math.pow(hx * hz, shape.power);
  const nx = x * shape.noiseFrequency + 13.7;
  const nz = z * shape.noiseFrequency + 9.2;
  const seed = shape.seed | 0;
  const noise =
    smoothNoise(nx, nz, seed) * 0.75 +
    smoothNoise(nx * 2.03 + 5.1, nz * 2.03 - 7.3, seed ^ 0x9e3779b9) * 0.25;
  // As in River, the envelope gates the noise as well as the mountain height.
  return Math.max(0, envelope * (shape.height + noise * shape.noiseAmplitude));
}

/** Shared unoffset height; clipping and dot lift belong to the shaders. */
export function heightAt(x, z, shape = DEFAULT_SHAPE) {
  if (!Number.isFinite(x) || !Number.isFinite(z))
    throw new RangeError("Coordinates must be finite");
  return surfaceHeight(x, z, resolveShape(shape));
}

/** Interleaved vertices: x, h, z, u, v, nx, ny, nz. */
export function createMountainMesh(shape = DEFAULT_SHAPE, resolution = 200) {
  if (!Number.isInteger(resolution) || resolution < 1 || resolution > 1024) {
    throw new RangeError("Mesh resolution must be an integer from 1 to 1024");
  }
  const resolved = resolveShape(shape);
  const side = resolution + 1;
  const vertexCount = side * side;
  const vertices = new Float32Array(vertexCount * 8);
  const indices = new Uint32Array(resolution * resolution * 6);
  const epsilon = 0.001;
  for (let row = 0; row < side; row++) {
    const v = row / resolution;
    const z = v * 2 - 1;
    for (let column = 0; column < side; column++) {
      const u = column / resolution;
      const x = u * 2 - 1;
      const nx =
        surfaceHeight(x - epsilon, z, resolved) -
        surfaceHeight(x + epsilon, z, resolved);
      const ny = 2 * epsilon;
      const nz =
        surfaceHeight(x, z - epsilon, resolved) -
        surfaceHeight(x, z + epsilon, resolved);
      const length = Math.hypot(nx, ny, nz);
      const offset = (row * side + column) * 8;
      vertices.set(
        [
          x,
          surfaceHeight(x, z, resolved),
          z,
          u,
          v,
          nx / length,
          ny / length,
          nz / length,
        ],
        offset,
      );
    }
  }
  let offset = 0;
  for (let row = 0; row < resolution; row++) {
    for (let column = 0; column < resolution; column++) {
      const a = row * side + column;
      const b = a + 1;
      const c = a + side;
      const d = c + 1;
      indices.set([a, c, b, b, c, d], offset);
      offset += 6;
    }
  }
  return { vertices, indices, vertexCount };
}

function spacingRange(minimum, maximum, label) {
  if (
    !Number.isFinite(minimum) ||
    !Number.isFinite(maximum) ||
    minimum <= 0 ||
    maximum <= 0
  ) {
    throw new RangeError(`${label} spacing must be finite and positive`);
  }
  return [Math.min(minimum, maximum), Math.max(minimum, maximum)];
}

function densityError() {
  return new RangeError(
    "Ink sampling exceeds the 200000 point limit; increase spacing",
  );
}

/** Instances: x, h, z, sizeFactor, shade, angle, aspect, randomSeed. */
export function createInkDots(
  shape = DEFAULT_SHAPE,
  {
    lineSpacingMin = 0.022,
    lineSpacingMax = 0.052,
    pointSpacingMin = 0.009,
    pointSpacingMax = 0.022,
    dotZJitter = 0,
  } = {},
) {
  const resolved = resolveShape(shape);
  if (!Number.isFinite(dotZJitter) || dotZJitter < 0) {
    throw new RangeError("Dot z jitter must be finite and nonnegative");
  }
  const [lineMin, lineMax] = spacingRange(
    lineSpacingMin,
    lineSpacingMax,
    "Line",
  );
  const [pointMin, pointMax] = spacingRange(
    pointSpacingMin,
    pointSpacingMax,
    "Point",
  );
  // Reject guaranteed oversize requests before allocating. The loop cap below
  // also covers unusually dense random draws and subnormal floating-point gaps.
  const minimumRows = Math.floor(2 / lineMax);
  const minimumColumns = Math.floor(2 / pointMax);
  if (minimumRows > MAX_DOTS || minimumRows * minimumColumns > MAX_DOTS)
    throw densityError();

  const lineRandom = randomGenerator(hash(0, 0, resolved.seed ^ 0x14327));
  const lineGap = () => lineMin + (lineMax - lineMin) * lineRandom();
  const data = [];
  let row = 0;
  let count = 0;
  let z = -1 + lineGap() * 0.5;
  while (z < 1) {
    if (++row > MAX_DOTS) throw densityError();
    // Separate streams keep row placement independent of point density and
    // keep all randomness stable when only mountain-shape controls change.
    const pointRandom = randomGenerator(hash(row, 0, resolved.seed ^ 0xb753));
    const inkRandom = randomGenerator(hash(row, 0, resolved.seed ^ 0x5b1f9));
    const jitterRandom = randomGenerator(hash(row, 0, resolved.seed ^ 0x6473d));
    const pointGap = () => pointMin + (pointMax - pointMin) * pointRandom();
    let x = -1 + pointGap() * 0.5;
    while (x < 1) {
      if (++count > MAX_DOTS) throw densityError();
      const jitteredZ = Math.max(
        -1,
        Math.min(1, z + (jitterRandom() * 2 - 1) * dotZJitter),
      );
      data.push(
        x,
        surfaceHeight(x, jitteredZ, resolved),
        jitteredZ,
        0.6 + inkRandom() * 0.8,
        inkRandom(),
        inkRandom() * TAU,
        0.7 + inkRandom() * 0.6,
        inkRandom(),
      );
      const nextX = x + pointGap();
      if (nextX <= x) throw densityError();
      x = nextX;
    }
    const nextZ = z + lineGap();
    if (nextZ <= z) throw densityError();
    z = nextZ;
  }
  return { instances: new Float32Array(data), count };
}

/**
 * Stratified xz-plane samples carrying raw surface height for shader clipping.
 * Instance layout matches createInkDots; the foot shader places y on the plane.
 */
export function createFootDots(
  shape = DEFAULT_SHAPE,
  { footSpacing = 0.01 } = {},
) {
  const resolved = resolveShape(shape);
  if (!Number.isFinite(footSpacing) || footSpacing <= 0) {
    throw new RangeError("Foot spacing must be finite and positive");
  }
  const side = Math.ceil(2 / footSpacing);
  const count = side * side;
  if (count > MAX_DOTS) throw densityError();
  const instances = new Float32Array(count * 8);
  const step = 2 / side;
  const positionRandom = randomGenerator(hash(0, 0, resolved.seed ^ 0x2718d));
  const inkRandom = randomGenerator(hash(0, 0, resolved.seed ^ 0x9253b));
  for (let row = 0; row < side; row++) {
    for (let column = 0; column < side; column++) {
      const x = -1 + (column + positionRandom()) * step;
      const z = -1 + (row + positionRandom()) * step;
      instances.set(
        [
          x,
          surfaceHeight(x, z, resolved),
          z,
          0.6 + inkRandom() * 0.8,
          inkRandom(),
          inkRandom() * TAU,
          0.7 + inkRandom() * 0.6,
          inkRandom(),
        ],
        (row * side + column) * 8,
      );
    }
  }
  return { instances, count };
}
