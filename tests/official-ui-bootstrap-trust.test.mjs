import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { verifiedBootstrapDefaults, verifyPackagedBootstrap } from "../scripts/official-ui-bootstrap-defaults.mjs";
import { resolveOfficial18Root } from "../scripts/official-ui-packaged-resources.mjs";

const official = resolveOfficial18Root();
const defaults = fs.readFileSync("build/official-ui/data/bootstrap-defaults.json");

test("18.35363.2 reads only pinned bootstrap defaults, ignoring private local captures", (t) => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), "claudex-bootstrap-trust-"));
  const variable = "CLAUDEX_OFFICIAL_BOOTSTRAP_DEFAULTS";
  const previous = process.env[variable];
  t.after(() => {
    if (previous === undefined) delete process.env[variable];
    else process.env[variable] = previous;
    fs.rmSync(temp, { recursive: true, force: true });
  });
  const local = path.join(temp, ".local/bootstrap-ui.json");
  const cached = path.join(temp, "build/official-ui/data/bootstrap-defaults.json");
  fs.mkdirSync(path.dirname(local));
  fs.mkdirSync(path.dirname(cached), { recursive: true });
  fs.writeFileSync(local, JSON.stringify({ nested: { access_token: "synthetic-private-marker" } }));
  process.env[variable] = local;
  const read = () => verifiedBootstrapDefaults(official, undefined, temp);
  assert.throws(read, /could not be located/);
  fs.writeFileSync(cached, defaults);
  assert.deepEqual(read(), defaults);
  fs.appendFileSync(cached, " ");
  assert.throws(read, /could not be located/);

  const badArchive = path.join(temp, "wrong-archive.tar.gz");
  fs.writeFileSync(badArchive, "not the pinned archive");
  assert.throws(() => verifiedBootstrapDefaults(official, badArchive, temp), /archive checksum mismatch/);
  const explicit = path.join(temp, "defaults.json");
  fs.writeFileSync(explicit, defaults);
  process.env[variable] = explicit;
  assert.deepEqual(read(), defaults);
});

test("packaged bootstrap bytes must remain exact", (t) => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), "claudex-bootstrap-package-"));
  t.after(() => fs.rmSync(temp, { recursive: true, force: true }));
  fs.mkdirSync(path.join(temp, "data"));
  const file = path.join(temp, "data/bootstrap-defaults.json");
  fs.writeFileSync(file, defaults);
  assert.doesNotThrow(() => verifyPackagedBootstrap(temp));
  fs.appendFileSync(file, " ");
  assert.throws(() => verifyPackagedBootstrap(temp), /checksum mismatch/);
});
