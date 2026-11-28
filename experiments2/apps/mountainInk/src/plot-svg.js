import {
  createOccluder,
  projectPoint,
  validateProjection,
} from "./projection.js";

const MAX_CIRCLES = 250000;
const DEFAULT_PAPER = {
  width: 148,
  height: 210,
  margin: 10,
  ringSpacing: 0.1,
  strokeWidth: 0.1,
};
const DEFAULT_SETTINGS = {
  heightThreshold: 0.16,
  dotOffset: 0.004,
  dotRadius: 0.0062,
  footBand: 0.026,
  showDots: true,
  showFootDots: true,
};
const number = (value) => String(Number(value.toPrecision(10)));

function validateDots(dots) {
  if (
    !dots ||
    !Number.isInteger(dots.count) ||
    dots.count < 0 ||
    !dots.instances ||
    dots.instances.length !== dots.count * 8
  ) {
    throw new RangeError("Ink dots must contain stride-8 instance data");
  }
}

/**
 * Build physical SVG circles from visible ink centres, with the same mountain
 * and height cutoffs as the GPU scene. Full circles represent each accepted
 * centre; irregular sprite edges/partial edge clipping are intentionally not
 * traced. hiddenDots also includes centres/circles outside the printable inset.
 */
export function buildPlotSvg({
  mesh,
  surfaceDots,
  footDots,
  viewProjection,
  right,
  settings: inputSettings = {},
  paper: inputPaper = {},
}) {
  const paper = { ...DEFAULT_PAPER, ...inputPaper },
    settings = { ...DEFAULT_SETTINGS, ...inputSettings };
  for (const key of ["width", "height", "ringSpacing", "strokeWidth"]) {
    if (!Number.isFinite(paper[key]) || paper[key] <= 0)
      throw new RangeError(`${key} must be finite and positive`);
  }
  if (!Number.isFinite(paper.margin) || paper.margin < 0)
    throw new RangeError("Paper margin must be finite and nonnegative");
  const innerWidth = paper.width - 2 * paper.margin;
  const innerHeight = paper.height - 2 * paper.margin;
  if (innerWidth <= 0 || innerHeight <= 0)
    throw new RangeError("Paper margin must leave a positive drawing area");
  for (const key of ["heightThreshold", "dotOffset", "dotRadius", "footBand"]) {
    if (!Number.isFinite(settings[key]) || settings[key] < 0)
      throw new RangeError(`${key} must be finite and nonnegative`);
  }
  if (settings.dotRadius === 0)
    throw new RangeError("dotRadius must be positive");
  validateProjection(viewProjection);
  validateDots(surfaceDots);
  validateDots(footDots);
  if (
    !right ||
    right.length !== 3 ||
    !Array.from(right).every(Number.isFinite) ||
    Math.hypot(...right) === 0
  )
    throw new RangeError("Camera right must be a finite nonzero vector");
  const rightLength = Math.hypot(...right),
    unitRight = Array.from(right, (value) => value / rightLength);
  const occluder = createOccluder(
    mesh,
    viewProjection,
    settings.heightThreshold,
  );
  const threshold = Math.fround(settings.heightThreshold),
    band = Math.fround(settings.footBand),
    offset = Math.fround(settings.dotOffset);
  const paths = [];
  const stats = { visibleDots: 0, hiddenDots: 0, eligibleDots: 0, circles: 0 };
  const process = (dots, foot) => {
    for (let i = 0; i < dots.instances.length; i += 8) {
      const x = dots.instances[i],
        h = dots.instances[i + 1],
        z = dots.instances[i + 2],
        size = dots.instances[i + 3];
      if (![x, h, z, size].every(Number.isFinite) || size <= 0)
        throw new RangeError(
          "Ink positions and sizes must be finite, with positive size",
        );
      const eligible = foot
        ? h > 0 && band > 0 && Math.abs(Math.fround(h - threshold)) <= band
        : h > threshold;
      if (!eligible) continue;
      stats.eligibleDots++;
      const center = [x, Math.fround((foot ? threshold : h) + offset), z];
      const projected = projectPoint(center, viewProjection);
      if (
        !projected ||
        Math.abs(projected.x) > 1 ||
        Math.abs(projected.y) > 1 ||
        occluder.isOccluded(projected.x, projected.y, projected.z)
      ) {
        stats.hiddenDots++;
        continue;
      }
      // 0.79 is the ink shader's mean irregular rim radius. The plot version
      // uses circular pen paths, retaining the instance's variable size.
      const worldRadius = settings.dotRadius * size * 0.79;
      const edge = projectPoint(
        center.map((value, index) => value + unitRight[index] * worldRadius),
        viewProjection,
      );
      if (!edge) {
        stats.hiddenDots++;
        continue;
      }
      const cx = paper.margin + (projected.x * 0.5 + 0.5) * innerWidth,
        cy = paper.margin + (0.5 - projected.y * 0.5) * innerHeight;
      const radius = Math.hypot(
        (edge.x - projected.x) * innerWidth * 0.5,
        (edge.y - projected.y) * innerHeight * 0.5,
      );
      const outer = radius + paper.strokeWidth * 0.5;
      if (
        !Number.isFinite(radius) ||
        radius <= 0 ||
        cx - outer < paper.margin ||
        cx + outer > paper.width - paper.margin ||
        cy - outer < paper.margin ||
        cy + outer > paper.height - paper.margin
      ) {
        stats.hiddenDots++;
        continue;
      }
      const count = Math.max(1, Math.ceil(radius / paper.ringSpacing));
      if (stats.circles + count > MAX_CIRCLES)
        throw new RangeError(
          "SVG exceeds 250000 circles; increase ring spacing or ink point spacing",
        );
      stats.visibleDots++;
      stats.circles += count;
      for (let ring = count; ring >= 1; ring--)
        paths.push(
          `<circle cx="${number(cx)}" cy="${number(cy)}" r="${number((radius * ring) / count)}"/>`,
        );
    }
  };
  if (settings.showFootDots) process(footDots, true);
  if (settings.showDots) process(surfaceDots, false);
  const { width, height } = paper;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${number(width)}mm" height="${number(height)}mm" viewBox="0 0 ${number(width)} ${number(height)}">\n<g fill="none" stroke="#000000" stroke-width="${number(paper.strokeWidth)}">\n${paths.join("\n")}\n</g>\n</svg>`;
  return { svg, stats, width, height };
}
