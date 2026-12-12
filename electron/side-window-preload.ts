/**
 * Sandboxed preload for the companion Side Window (official 18.35363.2 `sideWindow.js`).
 *
 * Electron 45 sandbox-safe: imports only `electron` (zero Node built-ins or shims).
 * Verifies the page origin against `--side-window-origin=`, accepts at most one
 * transferred `MessagePort` on `"side-window-port"`, and exposes `window.claudeJobs`.
 */
import { contextBridge, ipcRenderer } from "electron";

const PORT_CHANNEL = "side-window-port";
const ORIGIN_ARG_PREFIX = "--side-window-origin=";
const MAX_QUEUED_MESSAGES = 20;

const expectedOrigin = process.argv
  .find((arg) => arg.startsWith(ORIGIN_ARG_PREFIX))
  ?.slice(ORIGIN_ARG_PREFIX.length);

let port: MessagePort | null = null;
let listener: ((message: string) => void) | null = null;
let pending: string[] = [];
let closed = false;

function closeBridge() {
  if (closed) return;
  closed = true;
  try {
    port?.close();
  } catch {}
  port = null;
  pending = [];
  const notify = listener;
  listener = null;
  try {
    notify?.(JSON.stringify({ door: false }));
  } catch {}
}

function connectIfReady() {
  if (port === null || listener === null) return;
  const activePort = port;
  const notify = listener;
  activePort.addEventListener("close", closeBridge);
  activePort.onmessage = (event) => {
    if (typeof event.data === "string") {
      try {
        notify(event.data);
      } catch {}
    }
  };
  activePort.start?.();
  for (const message of pending) {
    activePort.postMessage(message);
  }
  pending = [];
}

if (expectedOrigin && window.location.origin === expectedOrigin) {
  ipcRenderer.on(PORT_CHANNEL, (event, transferredOrigin: unknown) => {
    const [incoming] = event.ports;
    if (!incoming) return;
    if (closed || window.location.origin !== transferredOrigin) {
      incoming.close();
      return;
    }
    if (port !== null) {
      incoming.close();
      closeBridge();
      return;
    }
    port = incoming;
    connectIfReady();
  });

  contextBridge.exposeInMainWorld("claudeJobs", {
    send: (message: unknown) => {
      if (closed || typeof message !== "string") return;
      if (port !== null && listener !== null) {
        port.postMessage(message);
      } else if (pending.length < MAX_QUEUED_MESSAGES) {
        pending.push(message);
      }
    },
    listen: (callback: unknown) => {
      if (closed || typeof callback !== "function") return;
      if (listener !== null) {
        closeBridge();
        return;
      }
      listener = callback as (message: string) => void;
      connectIfReady();
    },
  });
}
