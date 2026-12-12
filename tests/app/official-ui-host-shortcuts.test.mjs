import assert from "node:assert/strict";
import { test } from "node:test";
import {
  applyOfficialUiHostShortcuts,
  deriveOfficialUiHostShortcutsModule,
} from "../../scripts/official-ui-host-shortcuts.mjs";

const SAMPLE_MINIFIED =
  'open_code_session_pr:{description:zO.description,group:"session",icon:U("GitFork"),shortcut:{bindings:[{key:"g",code:"KeyG",matchBy:"char",modifiers:["cmd","alt"],platform:"mac"},{key:"g",code:"KeyG",matchBy:"char",modifiers:["ctrl","alt"],platform:"non-mac"}]},hiddenFromCommandPalette:!0},archive_code_session_chord:{description:hO.description,group:"session",shortcut:{bindings:[{key:"a",code:"KeyA",matchBy:"char",modifiers:["cmd","alt"],platform:"mac"},{key:"a",code:"KeyA",matchBy:"char",modifiers:["ctrl","alt"],platform:"non-mac"}]},hiddenFromCommandPalette:!0},toggle_sidebar:{description:ED.description,group:"general",icon:$E}';

const SAMPLE_PRETTY = `
  archive_code_session_chord: {
    description: Jg.description,
    group: "session",
    shortcut: {
      bindings: [
        { key: "a", code: "KeyA", matchBy: "char", modifiers: ["cmd", "alt"], platform: "mac" },
        { key: "a", code: "KeyA", matchBy: "char", modifiers: ["ctrl", "alt"], platform: "non-mac" },
      ],
    },
    hiddenFromCommandPalette: !0,
  },
`;

test("unbinds ctrl+alt+a and cmd+alt+a from archive_code_session_chord while keeping adjacent shortcuts", () => {
  const out = deriveOfficialUiHostShortcutsModule("shared-19-Cl57LTk8.js", SAMPLE_MINIFIED);
  assert.ok(out.includes('archive_code_session_chord:{description:hO.description,group:"session",shortcut:{bindings:[]},hiddenFromCommandPalette:!0}'));
  assert.ok(!out.includes('code:"KeyA"'));
  assert.ok(out.includes('open_code_session_pr:{description:zO.description,group:"session",icon:U("GitFork"),shortcut:{bindings:[{key:"g",code:"KeyG"'));
  assert.ok(out.includes('toggle_sidebar:{description:ED.description'));
});

test("supports pretty-printed shortcut registry bundles", () => {
  const out = deriveOfficialUiHostShortcutsModule("shared-1-B16QIYNI.js", SAMPLE_PRETTY);
  assert.match(out, /archive_code_session_chord:\s*\{[\s\S]*bindings:\s*\[\]/);
  assert.ok(!out.includes('"KeyA"'));
});

test("applyOfficialUiHostShortcuts mutates only the shortcut registry chunk and fails closed if missing", () => {
  const map = new Map([
    ["other.js", "export const x = 1;"],
    ["shared-19-Cl57LTk8.js", SAMPLE_MINIFIED],
  ]);
  const res = applyOfficialUiHostShortcuts(map);
  assert.equal(res.file, "shared-19-Cl57LTk8.js");
  assert.equal(map.get("other.js"), "export const x = 1;");
  assert.ok(!map.get("shared-19-Cl57LTk8.js").includes('code:"KeyA"'));

  assert.throws(
    () => applyOfficialUiHostShortcuts(new Map([["other.js", "export const x = 1;"]])),
    /Expected exactly 1 shortcut registry chunk/,
  );
  assert.throws(
    () => deriveOfficialUiHostShortcutsModule("shared.js", "archive_code_session_chord:{shortcut:{bindings:[]}}"),
    /Expected exactly 1 archive_code_session_chord/,
  );
});
