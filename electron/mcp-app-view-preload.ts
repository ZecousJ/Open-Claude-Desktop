/**
 * Sandboxed preload for embedded MCP App views (official 18.35363.2 `mcpAppView.js`).
 *
 * Electron 45 sandbox-safe: imports only `electron` (zero Node built-ins or shims).
 * Only exposes `window.mcpAppBridge` in a top-level `claude-mcp-app:` document.
 */
import { contextBridge, ipcRenderer } from "electron";

const DEFAULT_EIPC_PREFIX =
  "$eipc_message$_c7ffe15e-17f6-65bd-8514-a9166dbe74e3_$_claude.mcpAppView_$_";
const PREFIX_ARG = "--mcp-app-eipc-prefix=";
const MAX_POST_LENGTH = 262_144;

const eipcPrefix =
  process.argv
    .find((arg) => arg.startsWith(PREFIX_ARG))
    ?.slice(PREFIX_ARG.length) || DEFAULT_EIPC_PREFIX;

const postChannel = `${eipcPrefix}McpAppViewBridge_$_post`;
const receiveChannel = `${eipcPrefix}McpAppViewBridge_$_receive`;

function deliverToMainWorld(payload: string) {
  const target = window as unknown as {
    mcpAppBridgeReceive?: (json: string) => void;
  };
  target.mcpAppBridgeReceive?.(payload);
}

if (
  window.self === window.top &&
  window.location.protocol === "claude-mcp-app:"
) {
  contextBridge.exposeInMainWorld("mcpAppBridge", {
    postMessage: (json: unknown) => {
      if (typeof json !== "string" || json.length > MAX_POST_LENGTH) return;
      void ipcRenderer.invoke(postChannel, json).catch(() => undefined);
    },
  });

  ipcRenderer.on(receiveChannel, (_event, payload: unknown) => {
    if (typeof payload !== "string") return;
    void contextBridge
      .executeInMainWorld({
        func: deliverToMainWorld,
        args: [payload],
      })
      .catch(() => undefined);
  });
}
