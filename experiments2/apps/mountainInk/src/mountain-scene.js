import {
  DEFAULT_SHAPE,
  createMountainMesh,
  createInkDots,
  createFootDots,
} from "./mountain.js";

export const DEFAULT_COMPOSITION = {
  multiMountains: true,
  mountainCount: 10,
  mountainSpacing: 1,
  heightVariation: 1,
};

// Back to front: stagger the banks and leave a winding opening between them.
export const MOUNTAIN_LAYOUT = [
  { x: -1.5, z: -3.1, width: 0.8, depth: 0.75, heightFactor: 1.3 },
  { x: -0.75, z: -2.75, width: 0.8, depth: 0.75, heightFactor: 0.85 },
  { x: 0.55, z: -3.35, width: 1.1, depth: 1, heightFactor: 1.55 },
  { x: 2.1, z: -2.9, width: 1.1, depth: 1, heightFactor: 1.25 },
  { x: -2.05, z: -0.95, width: 1.25, depth: 1.05, heightFactor: 1.35 },
  { x: 0, z: -0.85, width: 1.18, depth: 1.05, heightFactor: 1.2 },
  { x: 1.2, z: -1.15, width: 1, depth: 0.9, heightFactor: 1.05 },
  { x: -1.9, z: 0.35, width: 1.25, depth: 1.1, heightFactor: 1.4 },
  { x: -0.85, z: 0.75, width: 0.9, depth: 0.82, heightFactor: 0.9 },
  { x: -1.95, z: 1.25, width: 1.5, depth: 1.2, heightFactor: 1.5 },
];

const MAX_SCENE_DOTS = 500000;

/** Independent local shapes, with only xz placement/scale applied afterward. */
export function createMountainLayout(settings = {}) {
  const composition = { ...DEFAULT_COMPOSITION, ...settings };
  const { multiMountains, mountainCount, mountainSpacing, heightVariation } =
    composition;
  if (typeof multiMountains !== "boolean") {
    throw new RangeError("Multi-mountain mode must be a boolean");
  }
  if (
    !Number.isInteger(mountainCount) ||
    mountainCount < 1 ||
    mountainCount > MOUNTAIN_LAYOUT.length
  ) {
    throw new RangeError("Mountain count must be an integer from 1 to 10");
  }
  if (!Number.isFinite(mountainSpacing) || mountainSpacing <= 0) {
    throw new RangeError("Mountain spacing must be finite and positive");
  }
  if (
    !Number.isFinite(heightVariation) ||
    heightVariation < 0 ||
    heightVariation > 1.5
  ) {
    throw new RangeError(
      "Height variation must be finite and between 0 and 1.5",
    );
  }
  const shape = Object.fromEntries(
    Object.entries(DEFAULT_SHAPE).map(([key, fallback]) => [
      key,
      Object.hasOwn(settings, key) ? settings[key] : fallback,
    ]),
  );
  if (!multiMountains) return [{ x: 0, z: 0, width: 1, depth: 1, shape }];
  return MOUNTAIN_LAYOUT.slice(0, mountainCount).map((mountain, index) => ({
    x: mountain.x * mountainSpacing,
    z: mountain.z * mountainSpacing,
    width: mountain.width,
    depth: mountain.depth,
    shape: {
      ...shape,
      height:
        shape.height * (1 + (mountain.heightFactor - 1) * heightVariation),
      seed: shape.seed + index * 1013,
    },
  }));
}

function transformDots(dots, mountain) {
  const data = dots.instances;
  for (let i = 0; i < data.length; i += 8) {
    data[i] = data[i] * mountain.width + mountain.x;
    data[i + 2] = data[i + 2] * mountain.depth + mountain.z;
  }
  return dots;
}

function transformMesh(mesh, mountain) {
  const data = mesh.vertices;
  for (let i = 0; i < data.length; i += 8) {
    data[i] = data[i] * mountain.width + mountain.x;
    data[i + 2] = data[i + 2] * mountain.depth + mountain.z;
    // Inverse-transpose for non-uniform horizontal scaling. Height is already
    // part of the generated shape, so its coordinate and normal scale are 1.
    const nx = data[i + 5] / mountain.width;
    const ny = data[i + 6];
    const nz = data[i + 7] / mountain.depth;
    const length = Math.hypot(nx, ny, nz);
    data[i + 5] = nx / length;
    data[i + 6] = ny / length;
    data[i + 7] = nz / length;
  }
  return mesh;
}

function mergeDots(parts, count) {
  const instances = new Float32Array(count * 8);
  let offset = 0;
  for (const part of parts) {
    instances.set(part.instances, offset);
    offset += part.instances.length;
  }
  return { instances, count };
}

function mergeMeshes(parts) {
  const vertexCount = parts.reduce(
    (total, part) => total + part.vertexCount,
    0,
  );
  const vertices = new Float32Array(vertexCount * 8);
  const indices = new Uint32Array(
    parts.reduce((total, part) => total + part.indices.length, 0),
  );
  let vertexOffset = 0;
  let indexOffset = 0;
  for (const part of parts) {
    vertices.set(part.vertices, vertexOffset * 8);
    for (let i = 0; i < part.indices.length; i++) {
      indices[indexOffset + i] = part.indices[i] + vertexOffset;
    }
    vertexOffset += part.vertexCount;
    indexOffset += part.indices.length;
  }
  return { vertices, indices, vertexCount };
}

/** Preserve the shared stride-8 format for both WebGPU and SVG occlusion. */
export function createMountainScene(
  settings = {},
  { includeMesh = true, includeFoot = true, resolution } = {},
) {
  const layout = createMountainLayout(settings);
  const multi = settings.multiMountains ?? DEFAULT_COMPOSITION.multiMountains;
  const meshResolution = resolution ?? (multi ? 144 : 240);
  if (!multi) {
    const { shape } = layout[0];
    return {
      mesh: includeMesh ? createMountainMesh(shape, meshResolution) : null,
      surfaceDots: createInkDots(shape, settings),
      footDots: includeFoot ? createFootDots(shape, settings) : null,
      layout,
      mountainCount: 1,
    };
  }
  const meshes = [],
    surfaces = [],
    feet = [];
  let surfaceCount = 0;
  let footCount = 0;
  for (const mountain of layout) {
    const surface = createInkDots(mountain.shape, settings);
    surfaceCount += surface.count;
    const foot = includeFoot ? createFootDots(mountain.shape, settings) : null;
    footCount += foot?.count ?? 0;
    if (surfaceCount > MAX_SCENE_DOTS || footCount > MAX_SCENE_DOTS) {
      throw new RangeError(
        "Scene ink sampling exceeds 500000 points per layer; increase spacing or reduce mountain count",
      );
    }
    surfaces.push(transformDots(surface, mountain));
    if (foot) feet.push(transformDots(foot, mountain));
    if (includeMesh)
      meshes.push(
        transformMesh(
          createMountainMesh(mountain.shape, meshResolution),
          mountain,
        ),
      );
  }
  return {
    mesh: includeMesh ? mergeMeshes(meshes) : null,
    surfaceDots: mergeDots(surfaces, surfaceCount),
    footDots: includeFoot ? mergeDots(feet, footCount) : null,
    layout,
    mountainCount: layout.length,
  };
}
