import test from "node:test";
import assert from "node:assert/strict";
import {
  CuaDriver,
  mapSecondaryAction,
  parseCuaAppList,
  parseCuaKey,
  pickCuaWindow,
  sanitizeWindowStateText,
} from "../../electron/computer-use/drivers/cua-driver";
import type { DriverMode } from "../../electron/computer-use/driver-host";

interface RecordedCall {
  method: string;
  params: any;
  mode: DriverMode;
}

function makeFakeHost(
  responder: (name: string, args: Record<string, unknown>, mode: DriverMode) => any,
) {
  const calls: RecordedCall[] = [];
  let stops = 0;
  return {
    calls,
    get stops() {
      return stops;
    },
    host: {
      async request(method: string, params: any, mode: DriverMode) {
        calls.push({ method, params, mode });
        return responder(params.name, params.arguments ?? {}, mode);
      },
      async stop() {
        stops++;
      },
    },
  };
}

test("parseCuaAppList normalizes macOS bundle ids and Windows process names", () => {
  const macApps = parseCuaAppList(
    {
      structuredContent: {
        apps: [
          {
            name: "Finder",
            bundle_id: "com.apple.finder",
            pid: 886,
            running: true,
            active: true,
          },
          {
            name: "TextEdit",
            bundle_id: "com.apple.TextEdit",
            running: false,
            active: false,
          },
        ],
      },
    },
    "darwin",
  );
  assert.deepEqual(macApps, [
    { name: "Finder", id: "com.apple.finder", pid: 886, running: true, frontmost: true },
    { name: "TextEdit", id: "com.apple.TextEdit", running: false, frontmost: false },
  ]);

  const winApps = parseCuaAppList(
    {
      structuredContent: {
        apps: [
          {
            name: "Notepad",
            launch_path: "C:\\Windows\\System32\\notepad.exe",
            pid: 4321,
            running: true,
            active: true,
          },
          {
            name: "Calculator",
            bundle_id: "CalculatorApp.exe",
            pid: 9999,
            running: true,
            active: false,
          },
        ],
      },
    },
    "win32",
  );
  assert.deepEqual(winApps, [
    { name: "Notepad", id: "notepad", pid: 4321, running: true, frontmost: true },
    { name: "Calculator", id: "CalculatorApp", pid: 9999, running: true, frontmost: false },
  ]);
});

test("pickCuaWindow prefers on-screen normal-layer sizable frontmost window", () => {
  const picked = pickCuaWindow([
    {
      pid: 100,
      window_id: 1,
      layer: 25,
      is_on_screen: true,
      on_current_space: true,
      z_index: 99,
      bounds: { width: 800, height: 600 },
    },
    {
      pid: 100,
      window_id: 2,
      layer: 0,
      is_on_screen: true,
      on_current_space: true,
      z_index: 50,
      bounds: { width: 1, height: 1 },
    },
    {
      pid: 100,
      window_id: 3,
      layer: 0,
      is_on_screen: false,
      on_current_space: true,
      z_index: null,
      bounds: { width: 1200, height: 900 },
    },
    {
      pid: 100,
      window_id: 4,
      layer: 0,
      is_on_screen: true,
      on_current_space: true,
      z_index: 10,
      bounds: { width: 900, height: 600 },
    },
    {
      pid: 100,
      window_id: 5,
      layer: 0,
      is_on_screen: true,
      on_current_space: true,
      z_index: 15,
      bounds: { width: 800, height: 500 },
    },
  ]);
  assert.equal(picked?.window_id, 5);
});

test("parseCuaKey and mapSecondaryAction convert xdotool keys and AX actions", () => {
  assert.deepEqual(parseCuaKey("Return", "darwin"), { key: "return", modifiers: [] });
  assert.deepEqual(parseCuaKey("super+s", "darwin"), { key: "s", modifiers: ["cmd"] });
  assert.deepEqual(parseCuaKey("super+s", "win32"), { key: "s", modifiers: ["win"] });
  assert.deepEqual(parseCuaKey("ctrl+shift+Page_Down", "darwin"), {
    key: "pagedown",
    modifiers: ["ctrl", "shift"],
  });
  assert.equal(mapSecondaryAction("AXShowMenu"), "show_menu");
  assert.equal(mapSecondaryAction("AXPress"), "press");
  assert.equal(mapSecondaryAction("CustomAction"), "CustomAction");
  assert.equal(
    sanitizeWindowStateText(
      "window_id=1 pid=2 elements=3 snapshot_id=s00000001\nelement_token for row [N] = s00000001:N (row [1] is \"s00000001:1\")\n- [0] AXWindow",
    ),
    "window_id=1 pid=2 elements=3 snapshot_id=s00000001\n- [0] AXWindow",
  );
});

test("CuaDriver maps get_app_state, element actions, pixel actions, keys, scroll, drag, and delivery_mode", async () => {
  const fake = makeFakeHost((name, args) => {
    if (name === "list_windows") {
      return {
        content: [{ type: "text", text: "ok" }],
        structuredContent: {
          windows: [
            {
              pid: 4242,
              window_id: 777,
              layer: 0,
              is_on_screen: true,
              on_current_space: true,
              z_index: 5,
              bounds: { width: 800, height: 600 },
            },
          ],
        },
      };
    }
    if (name === "get_window_state") {
      return {
        content: [
          { type: "image", data: "iVBORw0KGgo=", mimeType: "image/png" },
          {
            type: "text",
            text: "window_id=777 pid=4242 snapshot_id=s0000000a\nelement_token for row [N] = s0000000a:N\n- [1] AXButton \"Save\"",
          },
        ],
        structuredContent: args.include_accessibility_tree
          ? { snapshot_id: "s0000000a" }
          : {},
      };
    }
    return { content: [{ type: "text", text: `ok:${name}` }] };
  });

  const driver = new CuaDriver(fake.host, undefined, "darwin");

  // 1. Screenshot-only (max_tree_nodes=1, max_tree_depth=1) disables AX walk.
  await driver.call(
    "get_app_state",
    { app: "com.apple.TextEdit", max_tree_nodes: 1, max_tree_depth: 1 },
    "background",
  );
  assert.equal(fake.calls[0].params.name, "list_windows");
  assert.deepEqual(fake.calls[0].params.arguments, { app: "com.apple.TextEdit" });
  assert.equal(fake.calls[1].params.name, "get_window_state");
  assert.deepEqual(fake.calls[1].params.arguments, {
    pid: 4242,
    window_id: 777,
    include_screenshot: true,
    include_accessibility_tree: false,
  });

  // 2. Clicking by element before any AX snapshot returns a helpful error.
  const noSnap = await driver.call(
    "click",
    { app: "com.apple.TextEdit", element_index: "1", mouse_button: "left", click_count: 1 },
    "background",
  );
  assert.equal(noSnap.isError, true);
  assert.match(noSnap.content[0].type === "text" ? noSnap.content[0].text : "", /get_app_state/);

  // 3. Full get_app_state caches snapshot_id and strips raw element_token hint line.
  const state = await driver.call(
    "get_app_state",
    { app: "com.apple.TextEdit", max_tree_nodes: 200, max_tree_depth: 12 },
    "background",
  );
  const stateText = state.content.find((c) => c.type === "text");
  assert.ok(stateText && stateText.type === "text");
  assert.doesNotMatch(stateText.text, /element_token for row/);
  assert.match(stateText.text, /- \[1\] AXButton "Save"/);

  // 4. Left click, double click, right click, and pixel click.
  await driver.call(
    "click",
    { app: "com.apple.TextEdit", element_index: "1", mouse_button: "left", click_count: 1 },
    "background",
  );
  assert.equal(fake.calls.at(-1)?.params.name, "click");
  assert.deepEqual(fake.calls.at(-1)?.params.arguments, {
    element_token: "s0000000a:1",
    button: "left",
    delivery_mode: "background",
  });

  await driver.call(
    "click",
    { app: "com.apple.TextEdit", element_index: "1", mouse_button: "left", click_count: 2 },
    "background",
  );
  assert.equal(fake.calls.at(-1)?.params.name, "double_click");
  assert.deepEqual(fake.calls.at(-1)?.params.arguments, {
    element_token: "s0000000a:1",
    delivery_mode: "background",
  });

  await driver.call(
    "click",
    { app: "com.apple.TextEdit", x: 120, y: 80, mouse_button: "right", click_count: 1 },
    "background",
  );
  assert.equal(fake.calls.at(-1)?.params.name, "right_click");
  assert.deepEqual(fake.calls.at(-1)?.params.arguments, {
    pid: 4242,
    window_id: 777,
    x: 120,
    y: 80,
    delivery_mode: "background",
  });

  // 5. Secondary action, set_value, scroll (pages and fractional).
  await driver.call(
    "perform_secondary_action",
    { app: "com.apple.TextEdit", element_index: "1", action: "AXShowMenu" },
    "background",
  );
  assert.equal(fake.calls.at(-1)?.params.name, "click");
  assert.deepEqual(fake.calls.at(-1)?.params.arguments, {
    element_token: "s0000000a:1",
    action: "show_menu",
    delivery_mode: "background",
  });

  await driver.call(
    "set_value",
    { app: "com.apple.TextEdit", element_index: "1", value: "hello" },
    "background",
  );
  assert.equal(fake.calls.at(-1)?.params.name, "set_value");
  assert.deepEqual(fake.calls.at(-1)?.params.arguments, {
    element_token: "s0000000a:1",
    value: "hello",
  });

  await driver.call(
    "scroll",
    { app: "com.apple.TextEdit", element_index: "1", direction: "down", pages: 2 },
    "background",
  );
  assert.equal(fake.calls.at(-1)?.params.name, "scroll");
  assert.deepEqual(fake.calls.at(-1)?.params.arguments, {
    element_token: "s0000000a:1",
    direction: "down",
    by: "page",
    amount: 2,
    delivery_mode: "background",
  });

  await driver.call(
    "scroll",
    { app: "com.apple.TextEdit", element_index: "1", direction: "up", pages: 0.4 },
    "background",
  );
  assert.deepEqual(fake.calls.at(-1)?.params.arguments, {
    element_token: "s0000000a:1",
    direction: "up",
    by: "line",
    amount: 4,
    delivery_mode: "background",
  });

  // 6. type_text, press_key (single vs combo), drag — plus fullControl -> foreground.
  await driver.call("type_text", { app: "com.apple.TextEdit", text: "<div>" }, "fullControl");
  assert.equal(fake.calls.at(-1)?.params.name, "type_text");
  assert.deepEqual(fake.calls.at(-1)?.params.arguments, {
    pid: 4242,
    window_id: 777,
    text: "<div>",
    literal: true,
    delivery_mode: "foreground",
  });

  await driver.call("press_key", { app: "com.apple.TextEdit", key: "Return" }, "fullControl");
  assert.equal(fake.calls.at(-1)?.params.name, "press_key");
  assert.deepEqual(fake.calls.at(-1)?.params.arguments, {
    pid: 4242,
    window_id: 777,
    key: "return",
    delivery_mode: "foreground",
  });

  await driver.call("press_key", { app: "com.apple.TextEdit", key: "super+s" }, "fullControl");
  assert.equal(fake.calls.at(-1)?.params.name, "hotkey");
  assert.deepEqual(fake.calls.at(-1)?.params.arguments, {
    pid: 4242,
    window_id: 777,
    keys: ["cmd", "s"],
    delivery_mode: "foreground",
  });

  await driver.call(
    "drag",
    { app: "com.apple.TextEdit", from_x: 10, from_y: 20, to_x: 100, to_y: 200 },
    "fullControl",
  );
  assert.equal(fake.calls.at(-1)?.params.name, "drag");
  assert.deepEqual(fake.calls.at(-1)?.params.arguments, {
    pid: 4242,
    window_id: 777,
    from_x: 10,
    from_y: 20,
    to_x: 100,
    to_y: 200,
    delivery_mode: "foreground",
  });

  // 7. Mode switch (background -> fullControl above) invalidated the old snapshot.
  const staleAfterModeSwitch = await driver.call(
    "click",
    { app: "com.apple.TextEdit", element_index: "1", mouse_button: "left", click_count: 1 },
    "fullControl",
  );
  assert.equal(staleAfterModeSwitch.isError, true);
});

test("CuaDriver queries Windows targets by numeric PID and handles Accessibility denial", async () => {
  let denied = 0;
  const fake = makeFakeHost((name) => {
    if (name === "list_windows") {
      return {
        content: [{ type: "text", text: "ok" }],
        structuredContent: {
          windows: [{ pid: 9001, window_id: 88, layer: 0, is_on_screen: true }],
        },
      };
    }
    return {
      isError: true,
      content: [{ type: "text", text: "Accessibility permission is required to inspect this window." }],
      structuredContent: { code: "ax_not_trusted" },
    };
  });

  const driver = new CuaDriver(
    fake.host,
    () => {
      denied++;
    },
    "darwin",
  );
  const res = await driver.call("get_app_state", { app: "9001" }, "background");
  assert.deepEqual(fake.calls[0].params.arguments, { pid: 9001 });
  assert.equal(res.isError, true);
  assert.equal(denied, 1);
  assert.equal(fake.stops, 1);
  assert.match(res.content[0].type === "text" ? res.content[0].text : "", /Settings → System → Computer use/);
});
