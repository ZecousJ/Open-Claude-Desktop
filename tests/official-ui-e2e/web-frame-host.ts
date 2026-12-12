import { bindOfficialFrame, type OfficialFrameBindings } from "../../src-web/official/frame-lifecycle";
import { encodeWireValue, decodeWireValue } from "../../shared/web-wire";
import type { AppEvent } from "../../shared/types";
import type { OfficialUiReadResponse } from "../../shared/official-ui-web";

function call(method: "read" | "action"): OfficialFrameBindings["read"] {
  return async (request, transfer) => {
    const response = await fetch("/fixture/" + method, {
      method: "POST",
      body: JSON.stringify(encodeWireValue(request)),
      signal: transfer?.signal,
    });
    if (!response.ok) throw Error("Runner bridge failed for " + request.path);
    return decodeWireValue(await response.json()) as OfficialUiReadResponse;
  };
}

const events = new EventSource("/fixture/events");
const frame = document.createElement("iframe");
const { bindings } = bindOfficialFrame(
  {
    read: call("read"),
    action: call("action"),
    events(listener) {
      const receive = (event: MessageEvent) => listener(decodeWireValue(JSON.parse(event.data)) as AppEvent);
      events.addEventListener("message", receive);
      return () => events.removeEventListener("message", receive);
    },
  },
  () => frame.isConnected,
  () => location.pathname + location.search,
  (route, replace) => history[replace ? "replaceState" : "pushState"](null, "", route),
  () => events.close(),
);

const unexpected = async () => { throw Error("Unexpected account mutation"); };
window.__claudexOfficialFrameBindings = (child) => child === frame.contentWindow ? {
  ...bindings,
  sessionMarker: "verify-session-marker",
  account: {
    activeSessions: async () => [],
    browserAccounts: async () => ({ accounts: [], max_accounts: 1 }),
    endActiveSession: unexpected,
    switchAccount: unexpected,
    addAccount: unexpected,
    signOut: unexpected,
  },
} : undefined;
window.addEventListener("message", (event) => {
  if (event.source === frame.contentWindow && event.data === "claudex:official-frame-load-failed")
    throw Error("Official frame startup failed");
});
frame.src = "/official-frame.html";
document.body.append(frame);
