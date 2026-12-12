import { createRoot } from "react-dom/client";
import BillingView from "./BillingView";
import {
  checkoutWindowMethods,
  type CheckoutDesktopBridge,
} from "../../shared/checkout-window";

const root = "/api/__claudex/billing-panel";

async function billingRequest<T>(suffix = "", body?: unknown): Promise<T> {
  const response = await fetch(root + suffix, body === undefined ? undefined : {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await response.json();
  if (!response.ok) throw Error(data.error?.message ?? "Unable to load billing.");
  return data;
}

export async function mountInlineBilling(container: HTMLElement) {
  const reactRoot = createRoot(container);
  const parentRoot = window.parent.document.documentElement;
  const system = matchMedia("(prefers-color-scheme: dark)");
  const syncTheme = () => {
    const theme = parentRoot.dataset.mode ?? parentRoot.dataset.theme;
    const dark = theme === "dark" ||
      (theme !== "light" && (parentRoot.classList.contains("dark") || system.matches));
    document.documentElement.dataset.theme = dark ? "dark" : "light";
  };
  syncTheme();
  const mode = new MutationObserver(syncTheme);
  mode.observe(parentRoot, { attributes: true, attributeFilter: ["class", "data-theme", "data-mode"] });
  system.addEventListener("change", syncTheme);
  const size = new ResizeObserver(() => {
    const height = container.offsetHeight;
    if (height > 0)
      window.parent.postMessage({ type: "claudex-billing-size", height }, location.origin);
  });
  size.observe(container);
  window.addEventListener("pagehide", () => {
    mode.disconnect();
    size.disconnect();
    system.removeEventListener("change", syncTheme);
  }, { once: true });

  const bridge = Object.fromEntries(checkoutWindowMethods.map((method) => [
    method, (...args: unknown[]) => billingRequest("/call", { method, args }),
  ])) as Omit<CheckoutDesktopBridge, "onEvent">;
  const desktop: CheckoutDesktopBridge = {
    ...bridge,
    onEvent(callback) {
      const events = new EventSource(root + "/events");
      events.onmessage = (event) => callback(JSON.parse(event.data));
      return () => events.close();
    },
  };
  Object.assign(window, {
    desktop: {
      ...desktop,
      saveArtifact: (name: string, csv: string) =>
        billingRequest("/call", { method: "saveInvoiceCsv", args: [name, csv] }),
    },
  });
  try {
    const info = await billingRequest<{ email: string }>();
    reactRoot.render(<BillingView email={info.email} inline />);
  } catch (error) {
    reactRoot.render(<p className="checkout-window-message" role="alert">
      {error instanceof Error ? error.message : "Unable to load billing."}
    </p>);
  }
}
