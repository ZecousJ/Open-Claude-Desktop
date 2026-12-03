/** Geometric facts in the file's coordinate system; neither format defines a unit. */
export function meshSummary(data: Buffer, extension: "stl" | "obj"): string {
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  let vertices = 0;
  let faces = 0;

  function vertex(x: number, y: number, z: number) {
    const point = [x, y, z];
    for (let axis = 0; axis < 3; axis++) {
      const value = point[axis];
      if (!Number.isFinite(value)) throw Error("Invalid mesh coordinate.");
      min[axis] = Math.min(min[axis], value);
      max[axis] = Math.max(max[axis], value);
    }
    vertices++;
  }

  const triangles = data.length >= 84 ? data.readUInt32LE(80) : 0;
  let format: string;
  if (extension === "stl" && data.length === 84 + triangles * 50) {
    format = "Binary STL";
    faces = triangles;
    for (let face = 0; face < triangles; face++) {
      const start = 84 + face * 50 + 12;
      for (let offset = start; offset < start + 36; offset += 12)
        vertex(data.readFloatLE(offset), data.readFloatLE(offset + 4), data.readFloatLE(offset + 8));
    }
  } else {
    format = extension === "stl" ? "ASCII STL" : "Wavefront OBJ";
    const text = data.toString("utf8");
    if (text.includes("\0")) throw Error("Invalid text mesh.");
    let faceVertices = -1;
    for (const line of text.matchAll(/[^\r\n]+/g)) {
      const fields = line[0].split("#", 1)[0].trim().split(/\s+/);
      const tag = fields[0];
      if (extension === "stl" && tag === "facet") {
        if (faceVertices !== -1) throw Error("Incomplete STL facet.");
        faceVertices = 0;
      } else if (tag === (extension === "stl" ? "vertex" : "v")) {
        if (extension === "stl" && faceVertices < 0) throw Error("Vertex outside STL facet.");
        vertex(Number(fields[1]), Number(fields[2]), Number(fields[3]));
        if (extension === "stl") faceVertices++;
      } else if (extension === "stl" && tag === "endfacet") {
        if (faceVertices !== 3) throw Error("STL facet requires three vertices.");
        faces++;
        faceVertices = -1;
      } else if (extension === "obj" && tag === "f" && fields.length >= 4) {
        faces++;
      }
    }
    if (faceVertices !== -1) throw Error("Incomplete STL facet.");
  }
  if (!vertices || (extension === "stl" && !faces)) throw Error("Empty mesh.");
  const xyz = (values: number[]) => values.map(value => Number(value.toPrecision(9))).join(", ");
  return [
    `3D model: ${format}`,
    extension === "stl" ? `Triangles: ${faces}` : `Vertices: ${vertices}; polygon faces: ${faces}`,
    `Axis-aligned bounds (XYZ): [${xyz(min)}] to [${xyz(max)}]`,
    `Size (XYZ, file units): ${xyz(max.map((v, i) => v - min[i]))}`,
    "Physical units are unspecified.",
  ].join("\n");
}
