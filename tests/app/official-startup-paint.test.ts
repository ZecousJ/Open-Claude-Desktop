import assert from "node:assert/strict";
import test from "node:test";
import { JSDOM } from "jsdom";
import { isStartupPaint, readStartupPaint } from "../../src-web/official/startup-paint";

test("startup sections become visible independently of the composer", () => {
  const dom = new JSDOM('<aside data-testid="sidebar"><a data-nav-item="projects">Projects</a></aside><header role="toolbar" data-testid="chat-header"></header>');
  const { document, HTMLElement } = dom.window;
  HTMLElement.prototype.checkVisibility = function () {
    return !this.hidden && this.style.display !== "none" && this.style.visibility !== "hidden";
  };
  Object.defineProperty(document, "fonts", { value: { check: () => true } });
  assert.deepEqual(readStartupPaint(document, true, false).ready, ["sidebar", "header"]);
  document.body.insertAdjacentHTML("beforeend", '<div data-testid="transcript-list"></div>');
  assert.deepEqual(readStartupPaint(document, true, false).ready, ["sidebar", "header", "content"]);
  document.body.insertAdjacentHTML("beforeend", '<div class="rounded-composer"><div hidden data-testid="chat-input"></div></div>');
  assert.equal(readStartupPaint(document, true, false).ready.includes("composer"), false);
  document.querySelector<HTMLElement>('[data-testid="chat-input"]')!.hidden = false;
  const painted = readStartupPaint(document, true, false);
  assert.deepEqual(painted.ready, ["sidebar", "header", "content", "composer"]);
  assert.ok(isStartupPaint(painted));
  dom.window.close();
});

test("a collapsed sidebar does not hold the mobile startup", () => {
  const dom = new JSDOM('<div data-testid="chat-input"></div>');
  dom.window.HTMLElement.prototype.checkVisibility = () => true;
  Object.defineProperty(dom.window.document, "fonts", { value: { check: () => true } });
  assert.deepEqual(readStartupPaint(dom.window.document, false, true).ready, ["sidebar", "header", "content", "composer"]);
  assert.equal(isStartupPaint({ type: "claudex:official-boot-progress", ready: ["unknown"], sidebarWidth: null, composerTop: null }), false);
  dom.window.close();
});

test("cowork skeleton and transcript containers release the chat boot content slot", () => {
  for (const marker of [
    '<div data-testid="chat-message-skeleton"></div>',
    '<div data-testid="transcript-rows"></div>',
    '<div data-testid="epitaxy-virtual-transcript"></div>',
  ]) {
    const dom = new JSDOM(
      `<aside data-testid="sidebar"><a data-nav-item="projects">Projects</a></aside><header role="toolbar" data-testid="chat-header"></header>${marker}<div class="rounded-composer"><div data-testid="chat-input"></div></div>`,
    );
    dom.window.HTMLElement.prototype.checkVisibility = () => true;
    Object.defineProperty(dom.window.document, "fonts", { value: { check: () => true } });
    assert.deepEqual(
      readStartupPaint(dom.window.document, true, false).ready,
      ["sidebar", "header", "content", "composer"],
      marker,
    );
    dom.window.close();
  }
});

test("official 18 page-header releases the chat header boot skeleton on mobile and desktop", () => {
  const dom = new JSDOM(
    '<header data-testid="page-header"></header><div data-testid="transcript-rows"></div><div class="rounded-composer"><div data-testid="chat-input"></div></div>',
  );
  const { document, HTMLElement } = dom.window;
  HTMLElement.prototype.checkVisibility = () => true;
  Object.defineProperty(document, "fonts", { value: { check: () => true } });
  const header = document.querySelector<HTMLElement>('[data-testid="page-header"]')!;
  header.getBoundingClientRect = () => ({ left: 8, top: 0, right: 385, bottom: 48, width: 377, height: 48, x: 8, y: 0, toJSON() {} });
  const mobile = readStartupPaint(document, true, true);
  assert.deepEqual(mobile.ready, ["sidebar", "header", "content", "composer"]);
  assert.equal(mobile.sidebarWidth, 0);
  const desktop = readStartupPaint(document, true, false);
  assert.deepEqual(desktop.ready, ["header", "content", "composer"]);
  assert.equal(desktop.sidebarWidth, 8);
  dom.window.close();
});

test("code-prompt-input releases composer slot and failed serif font does not stall sidebar", () => {
  const dom = new JSDOM(
    '<aside data-testid="sidebar"><a data-nav-item="projects">Projects</a></aside><div data-testid="code-prompt-input"></div>',
  );
  const { document, HTMLElement } = dom.window;
  HTMLElement.prototype.checkVisibility = () => true;
  Object.defineProperty(document, "fonts", { value: { check: () => false } });
  const waiting = readStartupPaint(document, false, false, true);
  assert.deepEqual(waiting.ready, ["header", "content", "composer"]);
  const fallback = readStartupPaint(document, false, false, false);
  assert.deepEqual(fallback.ready, ["sidebar", "header", "content", "composer"]);
  dom.window.close();
});
