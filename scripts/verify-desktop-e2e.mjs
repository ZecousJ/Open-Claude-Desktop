#!/usr/bin/env node
/**
 * Real Electron CDP regression suite for Claudex Desktop Official UI.
 * Boots an isolated hidden Electron BrowserWindow (zero cloud login, zero user profile impact),
 * drives real mouse/keyboard interactions via CDP, captures screenshots, and enforces hard DOM gates:
 *   1. Sidebar uniqueness + single hover overlay (no double tooltip on truncated titles)
 *   2. Composer "+" menu items (Upload, Research, Web Search, Skills, Connectors) + no mode switcher
 *   3. Research toggle forwarding + zero leak across new conversations
 *   4. Deterministic streaming lifecycle (single user bubble, running indicator, sole tool caption,
 *      settled search header once reply text starts streaming)
 *   5. Brand hygiene (zero visible Claude/Anthropic text) + zero uncaught page errors
 */
import { selectNewDesktopKnowledge, verifyDesktopSessionConnectors } from "../tests/official-ui-e2e/desktop-session-connectors.mjs";
import { spawn } from "node:child_process";
import { once } from "node:events";
import electronBin from "electron";
import fs from "node:fs";
import assert from "node:assert/strict";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import * as esbuild from "esbuild";
import { historyEntry, verifyUnifiedHistory } from "../tests/official-ui-e2e/unified-history.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function freePort() {
  return await new Promise((resolve, reject) => {
    const s = net.createServer();
    s.once("error", reject);
    s.listen(0, "127.0.0.1", () => {
      const p = s.address().port;
      s.close(() => resolve(p));
    });
  });
}

class CDP {
  constructor(ws) {
    this.ws = ws;
    this.id = 0;
    this.pending = new Map();
    this.consoleErrors = [];
    this.failedRequests = [];
    this.exceptions = [];
    ws.addEventListener("close", () => {
      for (const { reject } of this.pending.values()) reject(new Error("Desktop window closed"));
      this.pending.clear();
    });
    ws.addEventListener("message", (ev) => {
      const msg = JSON.parse(ev.data);
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        msg.error ? reject(new Error(msg.error.message)) : resolve(msg.result);
      } else if (msg.method === "Network.responseReceived") {
        const { url, status } = msg.params.response;
        if (status >= 400) {
          const { pathname, search } = new URL(url);
          if (status >= 500 || pathname === "/api/frame/artifacts")
            this.failedRequests.push({ status, path: pathname + search });
        }
      } else if (msg.method === "Runtime.exceptionThrown") {
        const d = msg.params?.exceptionDetails;
        this.exceptions.push(d?.exception?.description || d?.text || JSON.stringify(d));
      } else if (msg.method === "Runtime.consoleAPICalled" && msg.params?.type === "error") {
        const text = (msg.params.args || []).map((a) => a.value ?? a.description ?? "").join(" ");
        this.consoleErrors.push(text);
      }
    });
  }
  static async connect(port, origin, type = "page", targetId) {
    let target;
    for (let i = 0; i < 120 && !target; i++) {
      try {
        const list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
        target = list.find((t) => t.type === type && t.url.startsWith(origin) && (!targetId || t.id === targetId));
      } catch {}
      if (!target) await sleep(200);
    }
    if (!target) throw new Error(`CDP ${type} not found at ${origin}`);
    const ws = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((resolve, reject) => {
      ws.addEventListener("open", resolve, { once: true });
      ws.addEventListener("error", reject, { once: true });
    });
    const cdp = new CDP(ws);
    await cdp.send("Runtime.enable");
    await cdp.send("Page.enable");
    if (!targetId) await cdp.send("Network.enable");
    return cdp;
  }
  send(method, params = {}) {
    const id = ++this.id;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
  async eval(expression) {
    const res = await this.send("Runtime.evaluate", {
      expression,
      awaitPromise: true,
      returnByValue: true,
    });
    if (res.exceptionDetails) {
      throw new Error(
        `Page eval error: ${res.exceptionDetails.exception?.description || res.exceptionDetails.text}`,
      );
    }
    return res.result?.value;
  }
  async waitFor(fnExpr, timeoutMs = 25000, stepMs = 200) {
    const deadline = Date.now() + timeoutMs;
    let last;
    while (Date.now() < deadline) {
      last = await this.eval(fnExpr);
      if (last) return last;
      await sleep(stepMs);
    }
    throw new Error(`waitFor timed out (${timeoutMs}ms): ${fnExpr.slice(0, 140)} (last=${JSON.stringify(last)})`);
  }
  async mouseMove(x, y) {
    await this.send("Input.dispatchMouseEvent", {
      type: "mouseMoved",
      x: Math.round(x),
      y: Math.round(y),
      pointerType: "mouse",
    });
  }
  async mouseClick(x, y) {
    await this.mouseMove(x, y);
    await this.send("Input.dispatchMouseEvent", {
      type: "mousePressed",
      x: Math.round(x),
      y: Math.round(y),
      button: "left",
      clickCount: 1,
      pointerType: "mouse",
    });
    await this.send("Input.dispatchMouseEvent", {
      type: "mouseReleased",
      x: Math.round(x),
      y: Math.round(y),
      button: "left",
      clickCount: 1,
      pointerType: "mouse",
    });
  }
  async pressKey(key, code = key, windowsVirtualKeyCode) {
    await this.send("Input.dispatchKeyEvent", {
      type: "keyDown",
      key,
      code,
      ...(windowsVirtualKeyCode ? { windowsVirtualKeyCode } : {}),
    });
    await this.send("Input.dispatchKeyEvent", {
      type: "keyUp",
      key,
      code,
      ...(windowsVirtualKeyCode ? { windowsVirtualKeyCode } : {}),
    });
  }
  async insertText(text) {
    await this.send("Input.insertText", { text });
  }
  async screenshot(outPath) {
    const { data } = await this.send("Page.captureScreenshot", { format: "png" });
    fs.writeFileSync(outPath, Buffer.from(data, "base64"));
  }
  close() {
    this.ws.close();
  }
}

const profile = fs.mkdtempSync(path.join(os.tmpdir(), "claudex-desktop-e2e-"));
const shotDir = process.env.CLAUDEX_E2E_SCREENSHOT_DIR || path.join(profile, "screenshots");
fs.mkdirSync(shotDir, { recursive: true });
const runtimeDir = path.join(root, ".runtime");
fs.mkdirSync(runtimeDir, { recursive: true });
const bundlePath = path.join(runtimeDir, `desktop-e2e-fixture-${process.pid}.mjs`);

await esbuild.build({
  entryPoints: [path.join(root, "tests/official-ui-e2e/desktop-regression-fixture.ts")],
  bundle: true,
  platform: "node",
  format: "esm",
  outfile: bundlePath,
  packages: "external",
  sourcemap: false,
});

const { values } = parseArgs({ options: { assets: { type: "string" } } });
const cdpPort = await freePort();
let logs = "";
const child = spawn(electronBin, [bundlePath], {
  cwd: root,
  env: {
    ...process.env,
    CLAUDEX_E2E_PROFILE: profile,
    CLAUDEX_E2E_CDP_PORT: String(cdpPort),
    CLAUDEX_E2E_ASSETS: values.assets ? path.resolve(values.assets) : path.join(root, "build/official-ui"),
  },
  stdio: ["ignore", "pipe", "pipe"],
});
const closed = once(child, "close");
child.stdout.on("data", (d) => (logs += d.toString()));
child.stderr.on("data", (d) => (logs += d.toString()));

const failures = [];
const checks = [];
function check(name, pass, detail = "") {
  checks.push({ name, pass, detail });
  const tag = pass ? "PASS" : "FAIL";
  console.log(`[${tag}] ${name}${detail ? ` -> ${detail}` : ""}`);
  if (!pass) failures.push({ name, detail });
}

let cdp;
try {
  // Wait for fixture ready.json
  const readyFile = path.join(profile, "ready.json");
  for (let i = 0; i < 120 && !fs.existsSync(readyFile); i++) {
    if (child.exitCode !== null) {
      throw new Error(`Fixture exited early (${child.exitCode}):\n${logs.slice(-3000)}`);
    }
    await sleep(250);
  }
  if (!fs.existsSync(readyFile)) {
    throw new Error(`Fixture did not write ready.json:\n${logs.slice(-3000)}`);
  }
  const ready = JSON.parse(fs.readFileSync(readyFile, "utf8"));
  cdp = await CDP.connect(cdpPort, ready.origin);
  const zoom = await cdp.eval(`(async () => {
    const bridge = window["claude.web"].WindowState;
    const before = await bridge.getZoomFactor();
    await bridge.resetZoom();
    return { before, after: await bridge.getZoomFactor() };
  })()`);
  check("window.reset-zoom", zoom.before > 1 && zoom.after === 1, JSON.stringify(zoom));

  // Wait for app shell to render, dismiss any first-run modal, and switch to unified Chat tab if on Code (/epitaxy)
  await cdp.waitFor(
    `(() => !!document.querySelector('[contenteditable="true"], textarea'))()`,
    20000,
    300,
  );
  await sleep(1000);
  // Dismiss any first-run modal or auto-approval notice ("知道了" / "我已知悉" / "Dismiss")
  for (let attempt = 0; attempt < 2; attempt++) {
    const dismissBtn = await cdp.eval(`(() => {
      const b = [...document.querySelectorAll("button")].find(x => {
        const r = x.getBoundingClientRect();
        return r.width > 0 && r.height > 0 && /^(知道了|我已知悉|Got it|Dismiss)$/i.test((x.innerText || "").trim());
      });
      if (!b) return null;
      const r = b.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    })()`);
    if (dismissBtn) {
      await cdp.mouseClick(dismissBtn.x, dismissBtn.y);
      await sleep(350);
    }
  }
  // If landed on /epitaxy (Code tab), click the Chat tab in the top-left tab switcher
  const chatTab = await cdp.eval(`(() => {
    if (!location.pathname.startsWith("/epitaxy")) return null;
    const candidates = [...document.querySelectorAll('a, button, label, [role="tab"], [role="radio"]')].filter(x => {
      const r = x.getBoundingClientRect();
      return r.width > 12 && r.height > 12 && r.top >= 0 && r.top < 50 && r.left > 160 && r.left < 360;
    });
    const el = candidates.find(x => {
      const href = x.getAttribute("href") || "";
      const aria = (x.getAttribute("aria-label") || "").toLowerCase();
      return href === "/new" || href.startsWith("/cowork") || aria.includes("chat") || aria.includes("cowork") || aria.includes("对话") || aria.includes("聊天") || aria.includes("协作");
    }) || candidates[0];
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2, tag: el.tagName, role: el.getAttribute("role"), aria: el.getAttribute("aria-label") };
  })()`);
  if (chatTab) {
    await cdp.mouseClick(chatTab.x, chatTab.y);
    await sleep(1000);
  }
  // Dismiss auto-approval banner inside unified Chat tab ("我已知悉") if present
  const ackBtn = await cdp.eval(`(() => {
    const b = [...document.querySelectorAll("button")].find(x => {
      const r = x.getBoundingClientRect();
      return r.width > 0 && r.height > 0 && /^(知道了|我已知悉|Got it|Dismiss)$/i.test((x.innerText || "").trim());
    });
    if (!b) return null;
    const r = b.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  })()`);
  if (ackBtn) {
    await cdp.mouseClick(ackBtn.x, ackBtn.y);
    await sleep(350);
  }
  try {
    await cdp.waitFor(
      `(() => {
        const hasInput = !!document.querySelector('[contenteditable="true"], textarea');
        const rows = [...document.querySelectorAll('[data-row-main-button]')].filter(el => {
          const r = el.getBoundingClientRect();
          const t = (el.innerText || "").trim();
          return r.width > 0 && r.height > 0 && (t.includes("幻尔科技业务一览导出") || t.includes("当着我的面构建一个 Skill") || t.includes("哈哈大笑"));
        });
        return hasInput && rows.length >= 3;
      })()`,
      15000,
      300,
    );
  } catch (e) {
    const diag = await cdp.eval(`(() => ({
      url: location.href,
      title: document.title,
      chatTab: ${JSON.stringify(chatTab)},
      text: (document.body.innerText || "").slice(0, 1200),
      rowMains: [...document.querySelectorAll("[data-row-main-button]")].map(a => ({ text: (a.innerText||"").trim().slice(0, 50), w: Math.round(a.getBoundingClientRect().width), h: Math.round(a.getBoundingClientRect().height) })),
    }))()`);
    await cdp.screenshot(path.join(shotDir, "00-boot-diag.png"));
    console.error("BOOT_DIAG:", JSON.stringify(diag, null, 2));
    throw e;
  }
  await sleep(800);
  await cdp.screenshot(path.join(shotDir, "00-unified-home.png"));
  const historyButton = await historyEntry(cdp);
  check("sidebar.first-visit-locale", historyButton.locale === "zh-Hans" && historyButton.label === "查看全部", historyButton.label);

  // 1. SIDEBAR UNIQUENESS & REAL MOUSE HOVER (SINGLE OVERLAY CHECK)
  const sidebarRows = await cdp.eval(`(() => {
    const visible = (el) => {
      if (!el) return false;
      const s = getComputedStyle(el);
      const r = el.getBoundingClientRect();
      return s.display !== "none" && s.visibility !== "hidden" && Number(s.opacity) > 0 && r.width > 0 && r.height > 0;
    };
    const navRe = /^(新建|搜索|项目|作品|定时任务|API|服务状态|设计|自定义|更多|New|Search|Projects|Artifacts|Scheduled|Design|Customize|More)(\\s|$)/i;
    return [...document.querySelectorAll('[data-row-main-button]')]
      .filter(visible)
      .map(el => {
        const clean = (el.innerText || "").replace(/[\\uE000-\\uF8FF]/g, "").trim();
        return { el, clean };
      })
      .filter(({ clean }) => clean.length > 0 && !navRe.test(clean))
      .map(({ el, clean }) => {
        const r = el.getBoundingClientRect();
        const taskRow = el.closest("[data-task-row]");
        return {
          key: taskRow?.getAttribute("data-task-row") || el.getAttribute("href") || clean.slice(0, 40),
          text: clean,
          x: r.left + Math.min(50, r.width / 2),
          y: r.top + r.height / 2,
          w: r.width,
          h: r.height,
        };
      });
  })()`);

  const rowKeys = sidebarRows.map((r) => r.key);
  const uniqueKeys = new Set(rowKeys);
  check(
    "sidebar.no-duplicate-rows",
    rowKeys.length === uniqueKeys.size && rowKeys.length >= 3,
    `rows=${rowKeys.length} unique=${uniqueKeys.size} keys=${JSON.stringify(rowKeys)}`,
  );

  // Hover each sidebar row with REAL CDP mouse events and inspect floating overlays!
  for (const row of sidebarRows.slice(0, 4)) {
    await cdp.mouseMove(750, 450);
    await sleep(500);
    await cdp.mouseMove(row.x, row.y);
    await sleep(1200);
    const overlays = await cdp.eval(`(() => {
      const visible = (el) => {
        if (!el) return false;
        const s = getComputedStyle(el);
        const r = el.getBoundingClientRect();
        return s.display !== "none" && s.visibility !== "hidden" && Number(s.opacity) > 0.05 && r.width > 8 && r.height > 8;
      };
      const selectors = [
        '[role="tooltip"]',
        '[data-cds="PreviewCard"]',
        '[data-cds="Tooltip"]',
        '[data-base-ui-portal] [data-open]',
      ];
      const found = [];
      for (const el of document.querySelectorAll(selectors.join(","))) {
        if (!visible(el)) continue;
        if (found.some(f => f.el.contains(el) || el.contains(f.el))) continue;
        const r = el.getBoundingClientRect();
        found.push({
          el,
          role: el.getAttribute("role") || "",
          cds: el.getAttribute("data-cds") || "",
          text: (el.innerText || "").trim().replace(/\\s+/g, " ").slice(0, 120),
          rect: { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) },
        });
      }
      return found.map(({ el, ...rest }) => rest);
    })()`);
    const isLongLocal = row.text.includes("当着我的面构建一个 Skill");
    const isFileLocal = row.text.includes("幻尔科技业务一览导出");
    const isLongChat = row.text.includes("哈哈大笑");
    if (isLongLocal) {
      await cdp.screenshot(path.join(shotDir, "01-hover-truncated-local.png"));
    }
    if (isFileLocal) {
      await cdp.screenshot(path.join(shotDir, "02-hover-file-local.png"));
    }
    if (isLongChat) {
      await cdp.screenshot(path.join(shotDir, "02b-hover-truncated-chat.png"));
    }
    check(
      `sidebar.hover.single-overlay(${row.text.slice(0, 18)})`,
      overlays.length === 1,
      `overlays=${overlays.length} detail=${JSON.stringify(overlays)}`,
    );
    if (isFileLocal) {
      const hasFileName = overlays.some((o) => o.text.includes("幻尔科技业务一览"));
      check(
        "sidebar.hover.shows-output-file",
        hasFileName,
        `overlayText=${JSON.stringify(overlays.map((o) => o.text))}`,
      );
    }
  }
  await cdp.mouseMove(750, 450);
  await sleep(300);

  // 2. COMPOSER "+" MENU & UNIFIED SURFACE CHECK
  const switcherCheck = await cdp.eval(`(() => {
    const btns = [...document.querySelectorAll('button, [role="tab"], [role="radio"]')];
    const coworkTabs = btns.filter(b => {
      const r = b.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) return false;
      const t = (b.innerText || "").trim();
      return /^Cowork$/i.test(t);
    });
    return coworkTabs.map(b => b.innerText.trim());
  })()`);
  check(
    "composer.no-chat-cowork-switcher",
    switcherCheck.length === 0,
    `found=${JSON.stringify(switcherCheck)}`,
  );

  const plusBtn = await cdp.eval(`(() => {
    const visible = (el) => {
      const s = getComputedStyle(el);
      const r = el.getBoundingClientRect();
      return s.display !== "none" && s.visibility !== "hidden" && r.width > 0 && r.height > 0;
    };
    const inp = [...document.querySelectorAll('[data-testid="chat-input"], [contenteditable="true"], textarea')]
      .filter(visible)
      .sort((a, b) => b.getBoundingClientRect().width - a.getBoundingClientRect().width)[0];
    const btns = [...document.querySelectorAll("button")].filter(visible).filter(b => b.getBoundingClientRect().left > 320);
    const b = btns.find(b => {
      const tid = (b.getAttribute("data-testid") || "").toLowerCase();
      const aria = (b.getAttribute("aria-label") || "").toLowerCase();
      return tid.includes("input-menu") || tid.includes("plus") || aria === "添加" || aria === "add" || aria.includes("toggle menu") || aria.includes("切换菜单") || aria.includes("打开菜单");
    }) || (inp ? (() => {
      const ir = inp.getBoundingClientRect();
      return btns.find(b => {
        const r = b.getBoundingClientRect();
        return r.left >= ir.left - 30 && r.left <= ir.left + 80 && r.top >= ir.top && r.top <= ir.bottom + 80 && r.width <= 44 && r.height <= 44;
      });
    })() : null);
    if (!b) return { missing: true, btns: btns.map(x => ({ tid: x.getAttribute("data-testid"), aria: x.getAttribute("aria-label"), txt: (x.innerText||"").replace(/[\\uE000-\\uF8FF]/g,"").trim().slice(0,20), x: Math.round(x.getBoundingClientRect().x), y: Math.round(x.getBoundingClientRect().y) })) };
    const r = b.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2, tid: b.getAttribute("data-testid"), aria: b.getAttribute("aria-label") };
  })()`);
  check("composer.plus-button-found", !!plusBtn && !plusBtn.missing, JSON.stringify(plusBtn));

  const searchSelector = '[data-testid="add-menu-web-search"]';
  async function clickVisible(selector) {
    const point = await cdp.waitFor(`(() => {
      const el = [...document.querySelectorAll(${JSON.stringify(selector)})].find(el => el.getBoundingClientRect().width > 0);
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return [r.x + r.width / 2, r.y + r.height / 2];
    })()`);
    await cdp.mouseClick(...point);
  }

  async function toggleSearchAndReopen() {
    const selected = () => cdp.eval(`document.querySelector('${searchSelector}')?.getAttribute('aria-checked')`);
    const before = await selected();
    await clickVisible(searchSelector);
    await cdp.waitFor(`!document.querySelector('${searchSelector}')`);
    await clickVisible('[data-testid="chat-input-attach"]');
    await cdp.waitFor(`document.querySelector('${searchSelector}') !== null`);
    return { before, after: await selected() };
  }

  let plusItems = [];
  if (plusBtn && !plusBtn.missing) {
    await cdp.mouseClick(plusBtn.x, plusBtn.y);
    await sleep(600);
    await cdp.screenshot(path.join(shotDir, "03-composer-plus-menu.png"));
    plusItems = await cdp.eval(`(() => {
      const visible = (el) => {
        const s = getComputedStyle(el);
        const r = el.getBoundingClientRect();
        return s.display !== "none" && s.visibility !== "hidden" && r.width > 0 && r.height > 0;
      };
      return [...document.querySelectorAll('[role="menuitem"], [role="menuitemcheckbox"], [role="menuitemradio"], [data-testid^="add-menu"]')]
        .filter(visible)
        .map(el => {
          const r = el.getBoundingClientRect();
          return {
            testid: el.getAttribute("data-testid") || "",
            role: el.getAttribute("role") || "",
            text: (el.innerText || "").trim().replace(/\\s+/g, " "),
            disabled: el.getAttribute("aria-disabled") === "true" || !!el.disabled,
            x: r.left + r.width / 2,
            y: r.top + r.height / 2,
          };
        });
    })()`);
    const texts = plusItems.map((i) => `${i.testid}:${i.text}`);
    const hasResearch = plusItems.some(
      (i) => i.testid === "add-menu-research" || /研究|Research/i.test(i.text),
    );
    const hasWebSearch = plusItems.some(
      (i) => i.testid.includes("web-search") || /网络搜索|网页搜索|Web search/i.test(i.text),
    );
    const hasUpload = plusItems.some((i) => /上传|添加文件|Upload|Add files/i.test(i.text));
    check("composer.plus-menu.has-upload", hasUpload, JSON.stringify(texts));
    check("composer.plus-menu.has-research", hasResearch, JSON.stringify(texts));
    check("composer.plus-menu.has-web-search", hasWebSearch, JSON.stringify(texts));

    const draftSearch = await toggleSearchAndReopen();
    check(
      "web-search.new-conversation-turns-on",
      draftSearch.before === "false" && draftSearch.after === "true",
      JSON.stringify(draftSearch),
    );

    // Toggle Research ON for our Research leak check!
    const researchItem = plusItems.find(
      (i) => i.testid === "add-menu-research" || /研究|Research/i.test(i.text),
    );
    if (researchItem && !researchItem.disabled) {
      await clickVisible('[data-testid="add-menu-research"]');
      await sleep(300);
    } else {
      await cdp.pressKey("Escape", "Escape", 27);
      await sleep(200);
    }
  }

  // 3. RESEARCH SEND + NO-LEAK ON NEXT NEW CHAT + FULL STREAMING LIFECYCLE
  async function focusAndSend(text) {
    const box = await cdp.eval(`(() => {
      const visible = (el) => {
        const s = getComputedStyle(el);
        const r = el.getBoundingClientRect();
        return s.display !== "none" && s.visibility !== "hidden" && r.width > 100 && r.height > 10;
      };
      const el = [...document.querySelectorAll('[data-testid="chat-input"], [contenteditable="true"], textarea')].filter(visible)[0];
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { x: r.left + 20, y: r.top + Math.min(20, r.height / 2) };
    })()`);
    if (!box) throw new Error("Chat input not found");
    await cdp.mouseClick(box.x, box.y);
    await sleep(150);
    await cdp.insertText(text);
    await sleep(250);
    const sendBtn = await cdp.eval(`(() => {
      const visible = (el) => {
        const s = getComputedStyle(el);
        const r = el.getBoundingClientRect();
        return s.display !== "none" && s.visibility !== "hidden" && r.width > 0 && r.height > 0;
      };
      const b = [...document.querySelectorAll("button")].filter(visible).find(b => !b.disabled && (/Send|发送|Start task|开始任务|提交/i.test(b.getAttribute("aria-label") || "") || b.getAttribute("data-testid") === "send-message-button"));
      if (!b) return null;
      const r = b.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2, aria: b.getAttribute("aria-label") };
    })()`);
    if (sendBtn) {
      await cdp.mouseClick(sendBtn.x, sendBtn.y);
    } else {
      await cdp.pressKey("Enter", "Enter", 13);
    }
  }

  await selectNewDesktopKnowledge(cdp);
  const prompt1 = "tell me something about CAA and FIB";
  await focusAndSend(prompt1);
  let firstSend;
  try {
    firstSend = await cdp.waitFor(
      `(async () => {
        const r = await fetch("/api/__e2e/sends").then(x => x.json());
        return r.sends.length >= 1 ? r.sends[0] : null;
      })()`,
      12000,
      250,
    );
  } catch (err) {
    const sendDiag = await cdp.eval(`(() => ({
      url: location.href,
      inputText: document.querySelector('[contenteditable="true"], textarea')?.innerText,
      toasts: [...document.querySelectorAll('[role="alert"], [role="status"]')].map(x => x.innerText),
      btns: [...document.querySelectorAll("button")].filter(b => b.getBoundingClientRect().width > 0 && b.getBoundingClientRect().left > 320).map(b => ({ aria: b.getAttribute("aria-label"), disabled: b.disabled, tid: b.getAttribute("data-testid") })),
    }))()`);
    console.error("SEND_DIAG:", JSON.stringify(sendDiag, null, 2));
    console.error("HOST_LOGS:", logs.slice(-2000));
    console.error("EXCEPTIONS:", cdp.exceptions);
    throw err;
  }
  check(
    "research.forwarded-on-start",
    firstSend.payload.research === true && firstSend.payload.webSearch === true,
    JSON.stringify({ research: firstSend.payload.research, webSearch: firstSend.payload.webSearch }),
  );

  check("knowledge.forwarded-on-start", firstSend.payload.connectorOverrides?.knowledge_huaner_tech === true);

  // Stage 1: provisional pending-... turn — check NO duplicate user bubble!
  await sleep(600);
  const countUserBubbles = async (needle) =>
    await cdp.eval(`(() => {
      const explicit = [...document.querySelectorAll('[data-testid="user-message"]')].filter(el => {
        const r = el.getBoundingClientRect();
        return r.width > 0 && r.height > 0 && (el.innerText || "").includes(${JSON.stringify(needle)});
      });
      if (explicit.length > 0) return explicit.length;
      const main = document.querySelector("main") || document.body;
      const leaves = [...main.querySelectorAll("p, div, span")].filter(el => {
        if (el.closest("header, nav, aside")) return false;
        const s = getComputedStyle(el);
        const r = el.getBoundingClientRect();
        if (s.display === "none" || s.visibility === "hidden" || r.width < 10 || r.height < 10) return false;
        if (el.classList.contains("sr-only") || (r.width <= 2 && r.height <= 2)) return false;
        const txt = (el.innerText || "").trim();
        if (txt !== ${JSON.stringify(needle)}) return false;
        return ![...el.children].some(ch => (ch.innerText || "").trim() === ${JSON.stringify(needle)});
      });
      return leaves.length;
    })()`);
  const bubblesStage1 = await countUserBubbles(prompt1);
  check(
    "streaming.stage1.single-user-bubble",
    bubblesStage1 === 1,
    `count=${bubblesStage1}`,
  );

  const stepStage = async (conversationId, stage) => {
    await cdp.eval(
      `fetch("/api/__e2e/step", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(${JSON.stringify({ conversationId, stage })}) }).then(r => r.json())`,
    );
  };

  // Stage 2: committed turn + stopped narration text while inProgress
  await stepStage(firstSend.conversationId, "commit-narration");
  await sleep(1000);
  await cdp.screenshot(path.join(shotDir, "03b-stage2-narration.png"));
  const stage2Bubbles = await countUserBubbles(prompt1);
  const stage2State = await cdp.eval(`(() => {
    const main = document.querySelector("main") || document.body;
    const text = main.innerText || "";
    const hasNarration = text.includes("我先核对一下 CAA 和 FIB");
    const hasRunningIndicator = /正在处理|运行中|Working|Thinking/i.test(text);
    const hasStopBtn = [...document.querySelectorAll("button")].some(b => {
      const r = b.getBoundingClientRect();
      return r.width > 0 && r.height > 0 && /Stop|停止/i.test(b.getAttribute("aria-label") || "");
    });
    return { hasNarration, hasRunningIndicator, hasStopBtn, snippet: text.slice(-300) };
  })()`);
  check(
    "streaming.stage2.single-user-bubble-and-running-indicator",
    stage2Bubbles === 1 && stage2State.hasNarration && stage2State.hasRunningIndicator && stage2State.hasStopBtn,
    JSON.stringify({ bubbles: stage2Bubbles, ...stage2State }),
  );

  // Stage 3: webSearch inProgress -> should show specific WebSearch caption (NOT generic "已使用工具")!
  await stepStage(firstSend.conversationId, "web-search-started");
  await sleep(400);
  await stepStage(firstSend.conversationId, "web-search-running");
  await sleep(800);
  await cdp.screenshot(path.join(shotDir, "04-streaming-web-search.png"));
  const stage3State = await cdp.eval(`(() => {
    const main = document.querySelector("main") || document.body;
    const text = main.innerText || "";
    const hasSearchLabel = /正在搜索网页|搜索网页|Searching the web|Searched the web/i.test(text);
    const hasGenericUsedTools = /已使用工具|Used tools/i.test(text);
    return { hasSearchLabel, hasGenericUsedTools, snippet: text.slice(-400) };
  })()`);
  check(
    "streaming.stage3.sole-tool-web-search-caption",
    stage3State.hasSearchLabel && !stage3State.hasGenericUsedTools,
    JSON.stringify(stage3State),
  );

  // Stage 4: final reply streaming while turn still inProgress -> search header MUST settle (NOT "正在搜索网页")!
  await stepStage(firstSend.conversationId, "reply-prefix");
  const prefix = await cdp.waitFor(`(() => {
    const text = (document.querySelector("main") || document.body).innerText;
    return text.includes("在互联网基础设施中，CAA") && !text.includes("FIB 是路由器转发信息库");
  })()`, 5000);
  check("streaming.first-text-before-next-delta", prefix === true);
  await stepStage(firstSend.conversationId, "reply-streaming");
  await sleep(900);
  await cdp.screenshot(path.join(shotDir, "05-streaming-reply-settled-search.png"));
  const stage4State = await cdp.eval(`(() => {
    const main = document.querySelector("main") || document.body;
    const text = main.innerText || "";
    const hasReply = text.includes("CAA 是 DNS 证书颁发机构授权记录");
    const stillSpinningSearch = /正在搜索网页|Searching the web/i.test(text);
    return { hasReply, stillSpinningSearch, snippet: text.slice(-500) };
  })()`);
  check(
    "streaming.stage4.search-settled-while-reply-streams",
    stage4State.hasReply && !stage4State.stillSpinningSearch,
    JSON.stringify(stage4State),
  );

  await stepStage(firstSend.conversationId, "search-sources");
  const searchGroup = '[data-testid="TurnStatus"] [data-cds-row]:not([data-cds-row-title]) button[aria-expanded="false"]';
  await clickVisible(searchGroup);
  const emptySearch = '[data-step-key$=":activity:empty-search:0"]';
  const emptySummary = await cdp.waitFor(`(() => {
    const row = document.querySelector('${emptySearch}');
    return row?.innerText.includes('已搜索网页') && !row.querySelector('button,[aria-expanded]');
  })()`);
  check("web-search.empty-is-a-summary", emptySummary);
  const completedSearch = '[data-cds-row][data-cds-row-title="CAA DNS records · FIB forwarding"]';
  await clickVisible(completedSearch + ' button[aria-expanded="false"]');
  const shownSources = await cdp.waitFor(`(() => {
    const links = [...document.querySelectorAll('main a[href]')].filter(el => el.getBoundingClientRect().width > 0);
    return links.some(el => el.href === 'https://www.rfc-editor.org/rfc/rfc8659' && el.innerText.includes('rfc8659')) &&
      links.some(el => el.href.includes('www.cisco.com') && el.innerText.includes('Forwarding Information Base'));
  })()`);
  check("web-search.expanded-row-shows-both-sources", shownSources);

  // Stage 5: turn complete
  await stepStage(firstSend.conversationId, "complete");
  await sleep(600);
  const stage5Bubbles = await countUserBubbles(prompt1);
  check("streaming.stage5.final-single-user-bubble", stage5Bubbles === 1, `count=${stage5Bubbles}`);

  // 4. NEW CHAT RESEARCH NO-LEAK CHECK
  const newChatBtn = await cdp.eval(`(() => {
    const visible = (el) => {
      const s = getComputedStyle(el);
      const r = el.getBoundingClientRect();
      return s.display !== "none" && s.visibility !== "hidden" && r.width > 0 && r.height > 0;
    };
    const el = [...document.querySelectorAll('[data-row-main-button], a, button')].filter(visible).find(x => {
      const href = x.getAttribute("href") || "";
      const txt = (x.innerText || "").replace(/[\\uE000-\\uF8FF]/g, "").trim();
      return href === "/new" || /^(新建|新对话|New chat)(\\s|$)/i.test(txt);
    });
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2, text: el.innerText.trim() };
  })()`);
  if (newChatBtn) {
    await cdp.mouseClick(newChatBtn.x, newChatBtn.y);
    await sleep(900);
    await focusAndSend("普通对话不应泄漏研究模式");
    const secondSend = await cdp.waitFor(
      `(async () => {
        const r = await fetch("/api/__e2e/sends").then(x => x.json());
        return r.sends.length >= 2 ? r.sends[1] : null;
      })()`,
      15000,
      200,
    );
    check("knowledge.new-chat-default", secondSend.payload.connectorOverrides?.knowledge_huaner_tech !== true);
    check(
      "research.no-leak-to-next-new-chat",
      !secondSend.payload.research,
      JSON.stringify({ research: secondSend.payload.research }),
    );
    await stepStage(secondSend.conversationId, "complete");
    await clickVisible('[data-testid="chat-input-attach"]');
    await cdp.waitFor(`document.querySelector('${searchSelector}') !== null`);
    const replySearch = await toggleSearchAndReopen();
    check(
      "web-search.existing-conversation-turns-off",
      replySearch.before === "true" && replySearch.after === "false",
      JSON.stringify(replySearch),
    );
    await cdp.pressKey("Escape", "Escape", 27);
    await focusAndSend("按当前选择回复");
    const followup = await cdp.waitFor(`fetch("/api/__e2e/sends").then(r => r.json()).then(r => r.sends[2])`);
    check(
      "web-search.followup-honors-off",
      followup.conversationId === secondSend.conversationId && followup.payload.webSearch === false,
      JSON.stringify({ webSearch: followup.payload.webSearch }),
    );
  } else {
    check("research.no-leak-to-next-new-chat", false, "New chat button not found");
  }

  await clickVisible('[data-row]:has([aria-label="幻尔科技业务一览导出 的更多选项"]) [data-row-main-button]');
  await cdp.waitFor(`location.pathname.endsWith(${JSON.stringify(ready.localFileId)})`);
  const researchSelector = '[data-testid="add-menu-research"]';
  for (const enabled of [true, false]) {
    const prompt = enabled ? "请研究这个问题" : "按普通模式继续";
    await clickVisible('[data-testid="chat-input-attach"]');
    await clickVisible(researchSelector);
    await cdp.waitFor(`!document.querySelector('${researchSelector}')`);
    await clickVisible('[data-testid="chat-input-attach"]');
    await cdp.waitFor(`!!document.querySelector('${researchSelector}')`);
    const checked = await cdp.eval(`document.querySelector('${researchSelector}').getAttribute("aria-checked")`);
    check(`research.existing-checkbox-${enabled}`, checked === String(enabled), checked);
    await cdp.pressKey("Escape", "Escape", 27);
    await focusAndSend(prompt);
    const sent = await cdp.waitFor(`fetch("/api/__e2e/sends").then(r => r.json()).then(r => r.sends.find(s => s.payload.text === ${JSON.stringify(prompt)}))`);
    check(
      `research.existing-send-${enabled}`,
      sent.conversationId === ready.localFileId && Boolean(sent.payload.research) === enabled,
      JSON.stringify({ conversationId: sent.conversationId, research: sent.payload.research }),
    );
    await stepStage(sent.conversationId, "complete");
  }

  // 4b. WORKSPACE TRUST NATIVE BRIDGE CHECK (prevents permanently disabled "Trust workspace" button)
  const damagedTrustStore = await cdp.eval(`(async () => {
    const fn = window['claude.web']?.LocalSessions?.getDamagedTrustStoreName;
    if (typeof fn !== 'function') return { ok: false, error: 'missing-fn' };
    try {
      const value = await fn();
      return { ok: value === null, value };
    } catch (err) {
      return { ok: false, error: String(err) };
    }
  })()`);
  check(
    "trust.damaged-store-ipc-resolves-null",
    Boolean(damagedTrustStore?.ok),
    JSON.stringify(damagedTrustStore),
  );

  await verifyUnifiedHistory(cdp);
  check("sidebar.view-all-opens-chat-and-cowork-history", true);

  await verifyWordOutputLinks();
  await verifyTextOutput();

  async function verifyTextOutput() {
    await cdp.mouseClick(newChatBtn.x, newChatBtn.y);
    await cdp.waitFor(`location.pathname === "/new" && !!document.querySelector('[data-testid="chat-input-send"]')`);
    await focusAndSend("请生成一份会议纪要 TXT 文件");
    const id = await cdp.waitFor(`fetch('/api/__e2e/sends').then(r => r.json()).then(({sends}) =>
      sends.find(send => send.payload.text === '请生成一份会议纪要 TXT 文件')?.conversationId)`);
    await stepStage(id, "text-delivery");
    const card = `[...document.querySelectorAll('main [data-testid="file-card-open"]')].filter(el =>
      el.getBoundingClientRect().width > 0 && el.innerText.includes('会议纪要草稿')).length === 1 &&
      document.querySelector('main').innerText.includes('会议纪要已整理好。') &&
      !document.querySelector('main [data-perf-reply-text] a') &&
      ![...document.querySelectorAll('main [data-testid="TurnStatus"]')].some(el => /共享文件|Shared files/.test(el.innerText))`;
    await cdp.waitFor(card, 9000);
    check("cowork.text-output.live-single-card", true);
    const row = id => `[data-task-row="cowork:local_${id}"] [data-row-main-button]`;
    await clickVisible(row(ready.localLongId));
    await cdp.waitFor(`location.pathname.endsWith("${ready.localLongId}")`);
    await clickVisible(row(id));
    await cdp.waitFor(card);
    check("cowork.text-output.reopened-single-card", true);
    await clickVisible('main [data-testid="file-card-open"]');
    await cdp.waitFor(`document.body.innerText.includes('会议纪要正文开始') &&
      document.body.innerText.includes('会议纪要正文结束')`, 12000);
    check("cowork.text-output.file-card-preview", true);
  }

  async function verifyWordOutputLinks() {
    async function checkAffordance(target, label) {
      const state = `(() => {
        const el = ${target};
        if (!el) return null;
        const r = el.getBoundingClientRect();
        const face = el.querySelector('[data-cds-part="paint"]') || el;
        const s = getComputedStyle(face);
        return { x: r.x + r.width / 2, y: r.y + r.height / 2, hover: el.matches(":hover"),
          paint: [s.color, s.textDecorationColor, s.backgroundColor, s.backgroundImage, s.boxShadow].join("|") };
      })()`;
      await cdp.mouseMove(2, 2);
      const idle = await cdp.waitFor(`(() => { const s = ${state}; return s && !s.hover && s; })()`);
      await cdp.mouseMove(idle.x, idle.y);
      await cdp.waitFor(`(() => { const s = ${state}; return s?.hover && s.paint !== ${JSON.stringify(idle.paint)}; })()`, 3000, 50);
      await cdp.mouseMove(2, 2);
      await cdp.pressKey("Tab", "Tab", 9);
      await cdp.eval(`(${target}).focus()`);
      await cdp.waitFor(`(() => {
        const el = ${target};
        const styles = [getComputedStyle(el), getComputedStyle(el.querySelector('[data-cds-part="paint"]') || el)];
        return el.matches(":focus-visible") && styles.some(s => s.boxShadow !== "none" || (s.outlineStyle !== "none" && s.outlineColor !== "rgba(0, 0, 0, 0)"));
      })()`, 3000, 50);
      check(`cowork.word-output.${label}-hover-and-keyboard-focus`, true);
    }
    const prompt = "把阿禾的故事写成 Word 文档";
    await cdp.mouseClick(newChatBtn.x, newChatBtn.y);
    await cdp.waitFor(`location.pathname === "/new" && !!document.querySelector('[data-testid="chat-input-send"]')`);
    await focusAndSend(prompt);
    const conversationId = await cdp.waitFor(`fetch('/api/__e2e/sends').then(r => r.json()).then(({sends}) =>
      sends.find(send => send.payload.text === ${JSON.stringify(prompt)})?.conversationId)`);
    await stepStage(conversationId, "story-reply");
    const hasReply = `[...document.querySelectorAll('[data-perf-reply-text]')].some(el =>
      el.innerText.includes('下载《阿禾的故事》Word 文档'))`;
    await cdp.waitFor(hasReply);
    await stepStage(conversationId, "story-output");
    const downloads = path.join(profile, "Downloads");
    const original = fs.readFileSync(ready.storyPath);
    const name = path.basename(ready.storyPath);
    const existingPath = path.join(downloads, name);
    const existingContents = Buffer.from("保留已下载的版本");
    fs.writeFileSync(existingPath, existingContents, { flag: "wx" });
    const previewVisible = `[...document.querySelectorAll('[data-testid="file-pane-expand"], iframe')].some(el => {
      if (!el.matches('button') && !el.src?.startsWith('https://www.claudeusercontent.com/')) return false;
      const r = el.getBoundingClientRect();
      return Math.min(r.right, innerWidth) - Math.max(r.left, 0) > 1 &&
        Math.min(r.bottom, innerHeight) - Math.max(r.top, 0) > 1;
    })`;
    for (const entry of ["live-download", "reopened-download"]) {
      if (entry === "reopened-download") {
        const row = (id) => `[data-task-row="cowork:local_${id}"] [data-row-main-button]`;
        await clickVisible(row(ready.localLongId));
        await cdp.waitFor(`location.pathname.endsWith("${ready.localLongId}")`);
        await clickVisible(row(conversationId));
        await cdp.waitFor(hasReply);
      }
      await cdp.waitFor(`!!document.querySelector('[data-perf-reply-text] a') &&
        !!document.querySelector('[data-testid="file-card-open"]')`);
      if (await cdp.eval(previewVisible)) {
        await clickVisible('[role="toolbar"][aria-label*="DOCX"] [data-testid="panel-header-close"]');
      }
      await cdp.waitFor(`!(${previewVisible})`);
      const previous = new Set(fs.readdirSync(downloads));
      if (entry === "live-download") {
        await checkAffordance("document.querySelector('[data-perf-reply-text] a')", "link");
      }
      await clickVisible('[data-perf-reply-text] a');
      let downloaded;
      const deadline = Date.now() + 15000;
      while (Date.now() < deadline) {
        assert.equal(await cdp.eval(previewVisible), false, `${entry} opened a preview`);
        const added = fs.readdirSync(downloads).filter(file => !previous.has(file) && file.endsWith(".docx"));
        if (added.length) {
          assert.equal(added.length, 1, "Each click must produce one Word document");
          const file = path.join(downloads, added[0]);
          if (fs.statSync(file).size >= original.length) {
            assert.deepEqual(fs.readFileSync(file), original, "Downloaded bytes differ from the source DOCX");
            downloaded = added[0];
            break;
          }
        }
        await sleep(100);
      }
      assert.ok(downloaded, `${entry} did not write a DOCX to Downloads`);
      assert.deepEqual(fs.readFileSync(existingPath), existingContents, "Existing download was overwritten");
      await cdp.waitFor(`document.body.innerText.includes(${JSON.stringify(downloaded)})`);
      assert.equal(await cdp.eval(previewVisible), false, `${entry} opened a preview after saving`);
      check(`cowork.word-output.${entry}`, true, `${downloaded}, ${original.length} bytes`);
      if (entry === "live-download") {
        const reveal = `[...document.querySelectorAll('button')].find(b => /^(在文件夹中显示|Show in Folder)$/i.test(b.innerText.trim()))`;
        await checkAffordance(reveal, "reveal");
        const [x, y] = await cdp.eval(`(() => { const r = (${reveal}).getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })()`);
        await cdp.mouseClick(x, y);
        const receipt = path.join(profile, "revealed-download.json");
        const until = Date.now() + 3000;
        while (!fs.existsSync(receipt) && Date.now() < until) await sleep(50);
        assert.equal(JSON.parse(fs.readFileSync(receipt, "utf8")), path.join(downloads, downloaded));
        check("cowork.word-output.reveal-saved-file", true);
      }
    }

    assert.equal(await cdp.eval(`[...document.querySelectorAll('main [data-testid="file-card-open"]')]
      .filter(el => el.getBoundingClientRect().width > 0 && el.textContent.trim() === ${JSON.stringify(path.parse(name).name)}).length`),
      1, "Expected one Word file card");
    await clickVisible('[data-testid="file-card-open"]');
    const visibleFrame = `[...document.querySelectorAll('iframe')].find(frame =>
      frame.title === ${JSON.stringify(name)} && frame.src.startsWith('https://www.claudeusercontent.com/') &&
      frame.getBoundingClientRect().width > 1)`;
    const src = await cdp.waitFor(`(${visibleFrame})?.src`);
    const { result } = await cdp.send("Runtime.evaluate", { expression: visibleFrame });
    const { node } = await cdp.send("DOM.describeNode", { objectId: result.objectId });
    assert.ok(node.frameId, "The visible Word viewer must have a frame");
    const preview = await CDP.connect(cdpPort, src, "iframe", node.frameId);
    try {
      const painted = await preview.waitFor(`(() => {
        if (!/(?:Page\\s*)?1\\s*\\/\\s*1/.test(document.body.innerText)) return;
        const canvas = document.querySelector('canvas');
        if (!canvas?.width || !canvas.height) return;
        const pixels = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
        let ink = 0;
        for (let i = 0; i < pixels.length; i += 4) {
          if (pixels[i + 3] && Math.max(pixels[i], pixels[i + 1], pixels[i + 2]) < 150) ink++;
        }
        return ink > 100 && { width: canvas.width, height: canvas.height, ink };
      })()`, 120000);
      check("cowork.word-output.file-card-preview", true, JSON.stringify(painted));
      await cdp.screenshot(path.join(shotDir, "06-word-output-preview.png"));
    } catch (error) {
      console.error("Word viewer:", await preview.eval("document.body.innerText.slice(0, 400)"));
      throw error;
    } finally {
      preview.close();
    }
    await clickVisible('[role="toolbar"][aria-label*="DOCX"] [data-testid="panel-header-close"]');
    await cdp.waitFor(`![...document.querySelectorAll('iframe')].some(frame =>
      frame.src.startsWith('https://www.claudeusercontent.com/') && frame.getBoundingClientRect().width > 1)`);
  }

  await cdp.send("Page.navigate", { url: ready.origin + "/artifacts" });
  await cdp.waitFor(`location.pathname === "/artifacts" && document.querySelector("main")?.innerText.includes("galleryExample")`);
  check("artifacts.shows-saved-chat-snippet", true);

  await verifyDesktopSessionConnectors(cdp, ready.origin, profile);
  check("connectors.persist-after-remount", true);

  const codeId = "44444444-4444-4444-8444-444444444444";
  const mathReady = String.raw`(() => {
    const fractions = [...document.querySelectorAll(".katex-display .mfrac")];
    const formulas = [...document.querySelectorAll(".katex-display annotation")].map(el => el.textContent);
    return fractions.length === 3 && fractions.every(el => el.getBoundingClientRect().height > 0) &&
      formulas.some(text => text.includes("u-c_x")) && formulas.some(text => text.includes("15\\times300"));
  })()`;
  await stepStage(codeId, "math-start");
  await cdp.waitFor('document.body.innerText.includes("根据针孔相机反投影公式")');
  await stepStage(codeId, "math-stream");
  await cdp.waitFor(mathReady);
  check("code.math.streaming-fractions", true);
  await stepStage(codeId, "math-end");
  const literal = '[...document.querySelectorAll("pre")].some(el => el.innerText.includes("x^2") && !el.querySelector(".katex"))';
  await cdp.waitFor(literal);
  await cdp.waitFor(mathReady);
  check("code.math.literal-code", true);
  await cdp.send("Page.reload");
  await cdp.waitFor(mathReady);
  await cdp.waitFor(literal);
  check("code.math.reopened-fractions", true);

  // 5. BRAND HYGIENE & PAGE ERRORS
  const brandScan = await cdp.eval(`(() => {
    const text = document.body.innerText || "";
    const hits = [];
    for (const pat of [/\\bClaude\\b/g, /\\bAnthropic\\b/gi]) {
      const idx = text.search(pat);
      if (idx >= 0) hits.push(text.slice(Math.max(0, idx - 30), idx + 50));
    }
    return hits;
  })()`);
  check("brand.zero-vendor-strings", brandScan.length === 0, JSON.stringify(brandScan));
  check("runtime.no-failed-requests", !cdp.failedRequests.length, JSON.stringify(cdp.failedRequests.slice(0, 8)));
  check(
    "runtime.zero-uncaught-page-errors",
    cdp.exceptions.length === 0,
    JSON.stringify(cdp.exceptions.slice(0, 5)),
  );

  console.log(`\nScreenshots saved to: ${shotDir}`);
  console.log(`Summary: ${checks.filter((c) => c.pass).length}/${checks.length} passed, ${failures.length} failed.`);
  if (failures.length > 0) {
    process.exitCode = 1;
  }
} finally {
  if (cdp) {
    await cdp.eval('void fetch("/__debug/quit", {method: "POST"})').catch(() => {});
    cdp.close();
  } else child.kill("SIGTERM");
  const timeout = setTimeout(() => child.kill("SIGKILL"), 20_000);
  await closed;
  clearTimeout(timeout);
  fs.rmSync(bundlePath, { force: true });
  if (!process.env.CLAUDEX_E2E_KEEP_TMP && failures.length === 0) {
    fs.rmSync(profile, { recursive: true, force: true });
  }
}
