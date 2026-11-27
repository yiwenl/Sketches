/** Bake the grayscale River ink image into vertices for Belfast's uniform-only draw path. */
export function bakeInkIntoMesh(mesh, image) {
  if (
    !image ||
    !Number.isInteger(image.width) ||
    image.width < 1 ||
    !Number.isInteger(image.height) ||
    image.height < 1 ||
    !(
      image.data instanceof Uint8Array ||
      image.data instanceof Uint8ClampedArray
    ) ||
    image.data.length !== image.width * image.height * 4
  ) {
    throw new RangeError("Ink image must contain a complete RGBA byte buffer");
  }
  if (
    !(mesh.vertices instanceof Float32Array) ||
    !Number.isInteger(mesh.vertexCount) ||
    mesh.vertexCount < 0 ||
    mesh.vertices.length !== mesh.vertexCount * 8
  ) {
    throw new RangeError(
      "Mountain vertices must have eight components per vertex",
    );
  }
  const { width, height, data } = image;
  const vertices = new Float32Array(mesh.vertexCount * 9);
  const pixel = (x, y) => data[(y * width + x) * 4] / 255;
  for (let i = 0; i < mesh.vertexCount; i++) {
    const source = i * 8;
    const target = i * 9;
    const u = mesh.vertices[source + 3];
    const v = mesh.vertices[source + 4];
    if (!Number.isFinite(u) || !Number.isFinite(v))
      throw new RangeError("Ink UVs must be finite");
    const x = Math.min(1, Math.max(0, u)) * (width - 1);
    const y = Math.min(1, Math.max(0, v)) * (height - 1);
    const x0 = Math.floor(x),
      y0 = Math.floor(y);
    const x1 = Math.min(x0 + 1, width - 1),
      y1 = Math.min(y0 + 1, height - 1);
    const tx = x - x0,
      ty = y - y0;
    const top = pixel(x0, y0) * (1 - tx) + pixel(x1, y0) * tx;
    const bottom = pixel(x0, y1) * (1 - tx) + pixel(x1, y1) * tx;
    vertices.set(mesh.vertices.subarray(source, source + 8), target);
    vertices[target + 8] = top * (1 - ty) + bottom * ty;
  }
  return { ...mesh, vertices };
}
