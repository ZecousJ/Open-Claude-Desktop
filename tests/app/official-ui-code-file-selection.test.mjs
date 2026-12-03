import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import test from "node:test";
import { deriveOfficialCodeImageSelection } from "../../scripts/official-ui-host-code-modes.mjs";

const shim = fs.readFileSync(new URL("../../electron/official-ui/page-shim.cjs", import.meta.url), "utf8");
const captureSource = shim.slice(
  shim.indexOf("// The official preload's getPathForFile"),
  shim.indexOf('if (process.isMainFrame && location.protocol'),
);

function captureFixture(pathname = "/epitaxy/local_session") {
  const listeners = new Map(), selections = [];
  class SelectedFile {
    constructor(name, type = "application/octet-stream", nativePath = "/selected/" + name) {
      Object.assign(this, { name, type, nativePath, size: 8 });
    }
  }
  class Input {
    type = "file";
    constructor(files) { this.files = files; }
  }
  const window = { addEventListener: (name, handler) => listeners.set(name, handler) };
  window.top = window;
  const location = { pathname, search: "" };
  vm.runInNewContext(captureSource, {
    window, location, URLSearchParams, File: SelectedFile, HTMLInputElement: Input,
    require: () => ({
      webUtils: { getPathForFile: (file) => file.nativePath },
      ipcRenderer: { sendSync: (channel, paths) => selections.push({ channel, paths: Array.from(paths) }) },
    }),
  });
  return { listeners, selections, SelectedFile, Input, location };
}

test("Code trusted picker, drop and clipboard selections register binary and extensionless paths", () => {
  for (const pathname of ["/epitaxy", "/epitaxy/local_session"]) {
    const f = captureFixture(pathname);
    const files = [new f.SelectedFile("mesh.stl"), new f.SelectedFile("LICENSE", "")];
    for (const type of ["change", "drop", "paste"]) {
      const event = { type, isTrusted: true, target: new f.Input(files) };
      event[type === "paste" ? "clipboardData" : "dataTransfer"] = { files };
      f.listeners.get(type)(event);
      assert.deepEqual(f.selections.at(-1), {
        channel: "claudex:trusted-file-selection",
        paths: ["/selected/mesh.stl", "/selected/LICENSE"],
      });
    }
    assert.equal(f.selections.length, 3);
  }
});

test("mixed Code folder and file drops grant only the selected files", () => {
  const f = captureFixture();
  const folder = new f.SelectedFile("workspace"), file = new f.SelectedFile("data.bin");
  const item = (file, isDirectory) => ({ kind: "file", getAsFile: () => file, webkitGetAsEntry: () => ({ isDirectory }) });
  f.listeners.get("drop")({
    type: "drop", isTrusted: true,
    dataTransfer: { files: [folder, file], items: [item(folder, true), item(file, false)] },
  });
  assert.deepEqual(f.selections[0].paths, [file.nativePath]);
});

test("clipboard capture retains Code surface and genuine native File provenance", () => {
  const f = captureFixture();
  const file = new f.SelectedFile("mesh.stl");
  const paste = (files, isTrusted = true) => f.listeners.get("paste")({ type: "paste", isTrusted, clipboardData: { files } });
  paste([file], false);
  paste([{ ...file }]);
  paste([new f.SelectedFile("fake.bin", "", "")]);
  for (const pathname of ["/new", "/task/new", "/cowork/local_session", "/settings"]) {
    f.location.pathname = pathname;
    paste([file]);
  }
  assert.equal(f.selections.length, 0);
  f.location.pathname = "/epitaxy/local_session";
  paste([new f.SelectedFile("clipboard.png", "image/png", ""), file]);
  assert.deepEqual(f.selections[0].paths, [file.nativePath]);
});

const assetCandidates = [
  process.env.CLAUDEX_OFFICIAL_UI_ASSETS,
  path.resolve(".restore/archive-extracted/claude-frontend-4.4212.0/dist/assets/v1"),
  "/Applications/Claudex.app/Contents/Resources/official-ui/ui/assets/v1",
].filter(Boolean);
const assets = assetCandidates.find((root) => fs.existsSync(path.join(root, "cc43287c9-BDrqHHqn.js")));
const assetTest = (name, fn) => test(name, { skip: !assets && "Pinned official UI assets are unavailable" }, fn);
const readAsset = (name) => fs.readFileSync(path.join(assets, name), "utf8");
function actualImageTypes() {
  const source = readAsset("shared-l-p-m-w-2-BMCa56Vr.js");
  const images = readAsset("c98ab6e79-RE0_8DvY.js");
  assert.match(images, /XQ as r/);
  assert.match(images, /\bs = r;/);
  assert.match(source, /var hl = new Set\(XQ\)/);
  assert.match(source, /function Mx\(e\) \{\n  return hl\.has\(e\.type\);/);
  return JSON.parse(/\bXQ = (\[[^\]]+\])/.exec(source)[1]);
}
function functionSource(source, start, end) {
  const from = source.indexOf(start), to = source.indexOf(end, from);
  assert.ok(from >= 0 && to > from, "Pinned renderer function is present");
  return source.slice(from, to);
}

assetTest("official local Code picker accepts all types and dispatches unsupported image formats as files", () => {
  const composer = readAsset("cc43287c9-BDrqHHqn.js");
  const menu = readAsset("c1958b152-CFWu6jfy.js");
  const imageTypes = actualImageTypes();
  const dispatch = vm.runInNewContext(functionSource(composer, "function uQ({ files:", "\nfunction dQ(") + ";uQ", { hO: imageTypes });
  const support = /let mb = ([^,;]+)[,;]/.exec(composer)?.[1];
  const accept = /ke = ([^,\n]+),/.exec(menu)?.[1];
  assert.ok(support && accept);
  assert.equal(vm.runInNewContext(support, { tp: true, Cp: false, Hh: false }), true);
  assert.equal(vm.runInNewContext(accept, { n: true, bu: imageTypes.join(",") }), undefined);
  const images = [], documents = [], directories = [];
  const files = [
    { name: "mesh.stl", type: "application/octet-stream" }, { name: "LICENSE", type: "" },
    { name: "photo.heic", type: "image/heic" }, { name: "photo.heif", type: "image/heif" },
    { name: "drawing.svg", type: "image/svg+xml" }, { name: "photo.bmp", type: "image/bmp" },
    { name: "photo.webp", type: "image/webp" },
  ];
  const folder = { name: "workspace" };
  assert.equal(dispatch({ files, folders: [folder] }, { images: (f) => images.push(...f), otherFiles: (f) => documents.push(...f), folders: (f) => directories.push(...f) }), true);
  assert.deepEqual(images, [files.at(-1)]);
  assert.deepEqual(documents, files.slice(0, -1));
  assert.deepEqual(directories, [folder]);
});

assetTest("Code image selection canonicalizes supported aliases and filename fallbacks without changing bytes", async () => {
  const source = deriveOfficialCodeImageSelection(readAsset("cc43287c9-BDrqHHqn.js"));
  const imageTypes = actualImageTypes();
  const dispatch = vm.runInNewContext(functionSource(source, "function uQ({ files:", "\nfunction dQ(") + ";uQ", { hO: imageTypes, File });
  const bytes = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const examples = [
    ["no-extension", "image/x-png", "image/png"],
    ["no-extension", "image/jpg", "image/jpeg"],
    ["no-extension", "image/png", "image/png"],
    ["photo.PNG", "", "image/png"],
    ["photo.jpeg", "application/octet-stream", "image/jpeg"],
    ["photo.gif", "", "image/gif"],
    ["photo.webp", "", "image/webp"],
    ["photo.png", "image/heic", null],
    ["photo.svg", "image/svg+xml", null],
    ["photo.avif", "image/avif", null],
    ["photo.bmp", "image/bmp", null],
    ["photo.heic", "", null],
    ["mesh.stl", "application/octet-stream", null],
    ["LICENSE", "", null],
    ["png", "", null],
  ];
  for (const [name, type, expected] of examples) {
    const file = new File([bytes], name, { type, lastModified: 1234 });
    const images = [], documents = [];
    dispatch({ files: [file], folders: [] }, { images: (f) => images.push(...f), otherFiles: (f) => documents.push(...f) });
    assert.equal(images.length, expected ? 1 : 0, `${name}: ${type}`);
    const selected = [...images, ...documents][0];
    assert.equal(selected.name, name);
    assert.equal(selected.type, expected ?? type);
    assert.equal(selected.lastModified, 1234);
    assert.deepEqual(Buffer.from(await selected.arrayBuffer()), bytes);
  }
});

assetTest("official Code file serialization preserves arbitrary binary bytes and names", async () => {
  const source = readAsset("shared-m-4-CbJwwS_m.js");
  const fileReaderSource = readAsset("shared-l-p-m-w-2-BMCa56Vr.js");
  class FileReader {
    async readAsDataURL(file) {
      this.result = `data:${file.type};base64,${Buffer.from(await file.arrayBuffer()).toString("base64")}`;
      this.onload();
    }
  }
  const serialize = vm.runInNewContext(
    functionSource(fileReaderSource, "function R9(", "\nfunction vQ(") +
    "\nconst Zk = Vu, rU = 30000;\n" +
    functionSource(source, "async function Gy(", "\nfunction Q7(") + ";gR",
    { FileReader, setTimeout, clearTimeout },
  );
  const bytes = Buffer.from([0, 255, 128, 3, 13, 10]);
  const files = ["mesh.stl", "LICENSE", "photo.heic"].map((name) => ({ name, file: new Blob([bytes]) }));
  const payload = await serialize(files);
  assert.deepEqual(Array.from(payload, ({ name, base64 }) => ({ name, bytes: Buffer.from(base64, "base64") })), files.map(({ name }) => ({ name, bytes })));
});
