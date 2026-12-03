/**
 * Local-edition Code composer against loopback Responses; real Codex file reads.
 * Run with node --import tsx and CLAUDEX_BINARY_E2E_ENTRYPOINT=<local fixture app>.
 * CLAUDEX_BINARY_E2E_DIR optionally retains the isolated profile and evidence.
 */
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";
import JSZip from "jszip";
import {
  MockResponses,
  FAKE_KEY,
  MODEL,
  message,
  toolPlan,
  turnItems,
} from "../spikes/harness.ts";

const entrypoint = process.env.CLAUDEX_BINARY_E2E_ENTRYPOINT;
assert.ok(entrypoint, "Provide an isolated local-edition fixture app.");
const root = path.resolve(import.meta.dirname, "../..");
const directory =
  process.env.CLAUDEX_BINARY_E2E_DIR ??
  (await fs.mkdtemp(path.join(os.tmpdir(), "claudex-code-binary-")));
await fs.mkdir(directory, { recursive: true });
process.env.CLAUDEX_E2E_PROFILE = path.join(directory, "profile");
const { Client, sleep } = await import("./harness.mjs");
const model = await new MockResponses().start();
let bootstrap;
let client;
let page;
let sessionId;
const expected = new Map();
const observations = [];
let modelFailure;
const shellQuote = (value) => "'" + value.replaceAll("'", "'\\''") + "'";
const userText = (body) =>
  (body.input ?? [])
    .filter((item) => item.role === "user")
    .at(-1)
    ?.content?.map((part) => part.text ?? "")
    .join("\n") ?? "";

model.script = (body) => {
  if (body.instructions?.startsWith("Write a short title"))
    return [message("Local file attachments")];
  if (body.instructions?.includes("Classify the coding session:"))
    return [message('{"state":"done","prompt":null}')];
  if (body.instructions?.includes('Return only JSON: {"scope":'))
    return [message('{"scope":"continuation"}')];
  if (body.instructions?.includes('Return only JSON: {"proposedTitle":null}'))
    return [message('{"proposedTitle":null}')];
  const text = userText(body);
  const phase = text.includes("PARITY_FOLLOWUP") ? "FOLLOWUP" : "FIRST";
  const output = turnItems(body)
    .filter((item) => item.type === "function_call_output")
    .at(-1);
  if (output) {
    const line = String(output.output)
      .split("\n")
      .find((line) => line.startsWith("PARITY_BYTES:"));
    assert.ok(line, "The real tool must return file bytes.");
    const actual = JSON.parse(line.slice("PARITY_BYTES:".length));
    const phaseNames =
      phase === "FIRST"
        ? [
            "triangle.stl",
            "NO_EXTENSION",
            "opaque.unlisted",
            "notes.txt",
            "report.docx",
          ]
        : ["dropped.stl", "DROPPED_NO_EXTENSION"];
    assert.deepEqual(Object.keys(actual).sort(), phaseNames.sort());
    for (const name of phaseNames)
      assert.equal(actual[name], expected.get(name));
    observations.push({ phase, names: phaseNames, actualToolBytes: true });
    return [message(`PARITY_${phase}_OK`)];
  }
  const files = [
    ...text.matchAll(
      /User-provided file: ("[^\n]+")\nOriginal file available to your tools: ("[^\n]+")/g,
    ),
  ].map(([, name, file]) => [JSON.parse(name), JSON.parse(file)]);
  assert.ok(files.length, "Original local paths must reach the model.");
  for (const [name, file] of files) {
    assert.ok(expected.has(name));
    assert.ok(path.isAbsolute(file));
    assert.ok(file.startsWith(process.env.CLAUDEX_E2E_PROFILE + path.sep));
  }
  if (phase === "FIRST") {
    assert.match(text, /PLAINTEXT_PARITY_CONTENT/);
    assert.match(text, /DOCX_PARITY_CONTENT/);
    assert.ok(
      (body.input ?? []).some(
        (item) =>
          item.role === "user" &&
          item.content?.some((part) => part.type === "input_image"),
      ),
      "PNG must stay a model image.",
    );
  }
  const python =
    "import pathlib,base64,json; print('PARITY_BYTES:'+json.dumps({name:base64.b64encode(pathlib.Path(file).read_bytes()).decode() for name,file in " +
    JSON.stringify(files) +
    "}))";
  return toolPlan([
    {
      suffix: "exec_command",
      args: {
        cmd: "python3 -c " + shellQuote(python),
        login: false,
        max_output_tokens: 5000,
      },
    },
  ])(body);
};
const reply = model.script;
model.script = (body) => {
  try {
    return reply(body);
  } catch (error) {
    modelFailure = error;
    throw error;
  }
};

async function connectFreshProfile() {
  const log = await fs.open(path.join(directory, "setup.log"), "w");
  bootstrap = spawn(
    path.join(root, "node_modules/.bin/electron"),
    [entrypoint, "--remote-debugging-port=0"],
    {
      cwd: root,
      env: {
        ...process.env,
        CLAUDEX_OFFICIAL_UI: "1",
        CLAUDEX_OFFICIAL_UI_E2E: "0",
        CLAUDEX_DATA_DIR: process.env.CLAUDEX_E2E_PROFILE,
      },
      detached: true,
      stdio: ["ignore", log.fd, log.fd],
    },
  );
  await log.close();
  let port;
  for (let attempt = 0; attempt < 150 && !port; attempt++) {
    port = await fs
      .readFile(
        path.join(process.env.CLAUDEX_E2E_PROFILE, "DevToolsActivePort"),
        "utf8",
      )
      .then((text) => Number(text.split("\n")[0]))
      .catch(() => undefined);
    if (!port) await sleep(200);
  }
  assert.ok(port, "Local provider setup must start.");
  let target;
  for (let attempt = 0; attempt < 150 && !target; attempt++) {
    target = (
      await fetch(`http://127.0.0.1:${port}/json/list`).then((response) =>
        response.json(),
      )
    ).find(
      (target) => target.type === "page" && !target.url.startsWith("devtools:"),
    );
    if (!target) await sleep(200);
  }
  assert.ok(target);
  const socket = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    socket.onopen = resolve;
    socket.onerror = reject;
  });
  let nextId = 0;
  const pending = new Map();
  socket.onmessage = (event) => {
    const response = JSON.parse(event.data);
    const continuation = pending.get(response.id);
    if (continuation) {
      pending.delete(response.id);
      continuation(response);
    }
  };
  const evaluate = (expression) =>
    new Promise((resolve, reject) => {
      const id = ++nextId;
      pending.set(id, (response) =>
        response.error || response.result.exceptionDetails
          ? reject(Error(JSON.stringify(response)))
          : resolve(response.result.result.value),
      );
      socket.send(
        JSON.stringify({
          id,
          method: "Runtime.evaluate",
          params: { expression, awaitPromise: true, returnByValue: true },
        }),
      );
    });
  try {
    let ready;
    for (let attempt = 0; attempt < 100 && !ready; attempt++) {
      ready = await evaluate("!!window.desktop?.setupLocalProvider");
      if (!ready) await sleep(100);
    }
    assert.ok(ready);
    await evaluate(
      `window.desktop.setupLocalProvider(${JSON.stringify({ baseUrl: model.url, apiKey: FAKE_KEY, model: MODEL, protocol: "responses" })})`,
    );
    await sleep(2500);
  } finally {
    socket.close();
    process.kill(-bootstrap.pid, "SIGTERM");
    await new Promise((resolve) => bootstrap.once("exit", resolve));
    bootstrap = undefined;
  }
}

async function fixture(name, bytes) {
  const fixtureDirectory = path.join(
    process.env.CLAUDEX_E2E_PROFILE,
    "fixtures",
  );
  await fs.mkdir(fixtureDirectory, { recursive: true });
  const file = path.join(fixtureDirectory, name);
  await fs.writeFile(file, bytes);
  expected.set(name, bytes.toString("base64"));
  return file;
}

async function send(prompt) {
  await page.eval(`__e2e.type(${JSON.stringify(prompt)})`);
  await page.waitFor(
    '(()=>{document.querySelectorAll("[data-parity-send]").forEach(b=>b.removeAttribute("data-parity-send"));const b=Array.from(document.querySelectorAll("button")).find(b=>__e2e.visible(b)&&/^(Send|发送)/.test(b.getAttribute("aria-label")??"")&&!b.disabled);if(b)b.setAttribute("data-parity-send","");return !!b;})()',
  );
  await page.click("[data-parity-send]");
}

async function drop(files) {
  const log = await fs.readFile(client.logFile, "utf8");
  const port = /DevTools listening on ws:\/\/127\.0\.0\.1:(\d+)/.exec(log)[1];
  const targets = await fetch(`http://127.0.0.1:${port}/json/list`).then(
    (response) => response.json(),
  );
  const target = targets.find(
    (target) => target.type === "page" && target.url.startsWith(client.origin),
  );
  assert.ok(target);
  const socket = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    socket.onopen = resolve;
    socket.onerror = reject;
  });
  let nextId = 0;
  const pending = new Map();
  socket.onmessage = (event) => {
    const response = JSON.parse(event.data);
    const continuation = pending.get(response.id);
    if (continuation) {
      pending.delete(response.id);
      continuation(response);
    }
  };
  const call = (params) =>
    new Promise((resolve, reject) => {
      const id = ++nextId;
      pending.set(id, (response) =>
        response.error
          ? reject(Error(JSON.stringify(response.error)))
          : resolve(response.result),
      );
      socket.send(
        JSON.stringify({ id, method: "Input.dispatchDragEvent", params }),
      );
    });
  try {
    const point = await page.eval(
      '(()=>{const r=document.querySelector("[contenteditable=true]").getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2};})()',
    );
    for (const type of ["dragEnter", "dragOver", "drop"])
      await call({
        type,
        ...point,
        data: { items: [], files, dragOperationsMask: 1 },
      });
  } finally {
    socket.close();
  }
}

async function waitForTurn(phase) {
  const until = Date.now() + 90000;
  while (Date.now() < until) {
    if (modelFailure) throw modelFailure;
    const session = await page.eval(
      `window["claude.web"].LocalSessions.getSession(${JSON.stringify(sessionId)})`,
    );
    const permission = session.pendingToolPermissions?.[0];
    if (permission) {
      assert.match(permission.input?.command ?? "", /PARITY_BYTES/);
      await page.eval(
        '(()=>{const b=__e2e.all("button").find(b=>__e2e.visible(b)&&/^(Allow once|允许一次)/.test(b.innerText.trim()));if(!b)throw Error("Read approval absent");b.setAttribute("data-parity-allow","");})()',
      );
      await page.click("[data-parity-allow]");
    }
    if (
      !session.turnRunning &&
      observations.some((item) => item.phase === phase)
    )
      return;
    await sleep(250);
  }
  throw Error("Code did not finish " + phase);
}

async function assertSingleAttachmentCards() {
  const expectedCards = {
    FIRST: [
      "triangle.stl",
      "NO_EXTENSION",
      "opaque.unlisted",
      "notes.txt",
      "report.docx",
    ],
    FOLLOWUP: ["dropped.stl", "DROPPED_NO_EXTENSION"],
  };
  const cards =
    await page.eval(`Object.entries(${JSON.stringify(expectedCards)}).map(([phase,names])=>{
    const rows=Array.from(document.querySelectorAll('[data-cds="UserMessage"]')).filter(row=>__e2e.visible(row)&&row.innerText.includes('PARITY_'+phase+':'));
    const files=rows.flatMap(row=>Array.from(row.querySelectorAll('[data-cds="MessageAttachmentsFile"]')).filter(__e2e.visible));
    return {phase,messages:rows.length,total:files.length,counts:Object.fromEntries(names.map(name=>[name,files.filter(file=>Array.from(file.querySelectorAll('[title]')).some(title=>title.getAttribute('title')===name)).length]))};
  })`);
  for (const card of cards) {
    assert.equal(
      card.messages,
      1,
      card.phase + " user message must appear once.",
    );
    assert.equal(
      card.total,
      expectedCards[card.phase].length,
      card.phase + " attachment card count.",
    );
    for (const [name, count] of Object.entries(card.counts))
      assert.equal(
        count,
        1,
        name + " must have one visible card in its user message.",
      );
  }
  return cards;
}

try {
  await connectFreshProfile();
  const triangle = Buffer.alloc(134);
  triangle.write("BINARY_STL_PARITY");
  triangle.writeUInt32LE(1, 80);
  triangle.writeFloatLE(1, 92);
  triangle.writeFloatLE(1, 108);
  triangle.writeFloatLE(1, 124);
  const docx = new JSZip();
  docx.file(
    "[Content_Types].xml",
    '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>',
  );
  docx.file(
    "_rels/.rels",
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>',
  );
  docx.file(
    "word/document.xml",
    '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>DOCX_PARITY_CONTENT</w:t></w:r></w:p></w:body></w:document>',
  );
  client = await Client.launch({ entrypoint, logDir: directory });
  page = client.page(0);
  await page.goto("/epitaxy");
  await page.waitFor(
    '!!document.querySelector("[contenteditable=true]")',
    30000,
  );
  const image = await page.eval(
    '(async()=>{const b=await __e2e.pngOf("#ff0000",80,60);return btoa(String.fromCharCode(...new Uint8Array(await b.arrayBuffer())));})()',
  );
  const first = await Promise.all([
    fixture("triangle.stl", triangle),
    fixture("NO_EXTENSION", Buffer.from([0, 255, 128, 13, 10, 42])),
    fixture("opaque.unlisted", Buffer.from([250, 0, 1, 200, 127, 16, 255])),
    fixture("notes.txt", Buffer.from("PLAINTEXT_PARITY_CONTENT\n")),
    fixture("report.docx", await docx.generateAsync({ type: "nodebuffer" })),
    fixture("pixel.png", Buffer.from(image, "base64")),
  ]);
  const selected = await fetch(client.origin + "/__debug/file-input", {
    method: "POST",
    headers: { Cookie: client.cookie },
    body: JSON.stringify({ files: first }),
  });
  assert.ok(selected.ok, await selected.text());
  await page.waitFor(
    'document.body.innerText.includes("opaque.unlisted")&&document.body.innerText.includes("NO_EXTENSION")',
  );
  await send(
    "PARITY_FIRST: Read every attached original file using your command tool.",
  );
  sessionId = await page.waitFor(
    "(/^\\/epitaxy\\/(local_[^/]+)$/.exec(location.pathname)||[])[1]",
    30000,
  );
  await waitForTurn("FIRST");
  const followup = await Promise.all([
    fixture("dropped.stl", triangle.subarray(0)),
    fixture("DROPPED_NO_EXTENSION", Buffer.from([255, 0, 9, 20, 128])),
  ]);
  await drop(followup);
  await page.waitFor(
    'document.body.innerText.includes("DROPPED_NO_EXTENSION")',
  );
  await send(
    "PARITY_FOLLOWUP: Read both newly attached original files with your command tool.",
  );
  await waitForTurn("FOLLOWUP");
  await page.goto("/epitaxy/" + sessionId);
  await page.waitFor(
    'document.body.innerText.includes("PARITY_FOLLOWUP_OK")&&document.body.innerText.includes("triangle.stl")&&document.body.innerText.includes("DROPPED_NO_EXTENSION")',
  );
  const cardsAfterReload = await assertSingleAttachmentCards();
  const capture = await fetch(client.origin + "/__debug/capture", {
    headers: { Cookie: client.cookie },
  });
  assert.ok(capture.ok);
  await fs.writeFile(
    path.join(directory, "code-attachments.png"),
    Buffer.from(await capture.arrayBuffer()),
  );
  await client.quit();
  await fs.mkdir(path.join(directory, "restart"), { recursive: true });
  client = await Client.launch({
    entrypoint,
    logDir: path.join(directory, "restart"),
  });
  page = client.page(0);
  await page.goto("/epitaxy/" + sessionId);
  await page.waitFor(
    'document.body.innerText.includes("PARITY_FIRST_OK")&&document.body.innerText.includes("PARITY_FOLLOWUP_OK")&&document.body.innerText.includes("opaque.unlisted")',
  );
  const cardsAfterRestart = await assertSingleAttachmentCards();
  if (modelFailure) throw modelFailure;
  assert.equal(observations.length, 2);
  const result = {
    result: "passed",
    sessionId,
    observations,
    cardsAfterReload,
    cardsAfterRestart,
    scope:
      "local Code landing picker; binary STL, extensionless, unknown binary, TXT, DOCX, PNG; follow-up native CDP file drag/drop; real Codex exec_command bytes; scripted loopback model; history reload and normal restart",
  };
  await fs.writeFile(
    path.join(directory, "result.json"),
    JSON.stringify(result, null, 2),
  );
  console.log(JSON.stringify(result));
} catch (error) {
  if (page)
    console.error(
      await page
        .eval("document.body.innerText.slice(-10000)")
        .catch(() => "Page unavailable"),
    );
  throw error;
} finally {
  await fs.writeFile(
    path.join(directory, "model-requests.json"),
    JSON.stringify(model.requests, null, 2),
  );
  await client?.stop();
  if (bootstrap?.pid) process.kill(-bootstrap.pid, "SIGTERM");
  await model.close();
}
