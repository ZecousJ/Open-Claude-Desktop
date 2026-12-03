import assert from "node:assert/strict";
import test from "node:test";
import { documentTextData } from "../../electron/workspace/document-text";

const corners = [[-2, 1, 0], [4, 0, -1], [0, 5, 2]];
const asciiStl = `solid test
facet normal 0 0 1
 outer loop
${corners.map(p => "  vertex " + p.join(" ")).join("\n")}
 endloop
endfacet
endsolid test`;

test("binary and ASCII STL attachments report the same triangle and XYZ extents", async () => {
  const binary = Buffer.alloc(134);
  binary.write("solid is also a valid binary header");
  binary.writeUInt32LE(1, 80);
  corners.flat().forEach((coord, index) => binary.writeFloatLE(coord, 96 + 4 * index));
  for (const data of [binary, Buffer.from(asciiStl)]) {
    const summary = await documentTextData(data, "part.STL");
    assert.match(summary, /Triangles: 1\b/);
    assert.match(summary, /\[-2, 0, -1\] to \[4, 5, 2\]/);
    assert.match(summary, /Size \(XYZ, file units\): 6, 5, 3/);
    assert.match(summary, /units are unspecified/);
  }
  await assert.rejects(documentTextData(binary.subarray(0, 131), "truncated.stl"), /3D model/);
  await assert.rejects(documentTextData(Buffer.from(asciiStl.replace("endfacet", "")), "unfinished.stl"), /3D model/);
});

test("Wavefront OBJ reports polygon count without treating UVs and normals as positions", async () => {
  const obj = ["v -1 0 0", "v 0 1 0", "v 2 1 0", "v 1 -1 0", "vt 9 9", "vn 0 0 1", "f -4 -3 -2 -1 # quad"].join("\r\n");
  const summary = await documentTextData(Buffer.from(obj), "quad.obj");
  assert.match(summary, /Vertices: 4; polygon faces: 1/);
  assert.match(summary, /Size \(XYZ, file units\): 3, 2, 0/);
});
