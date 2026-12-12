import { z } from "zod";
import type http from "node:http";
import {
  checkoutPaymentMethods,
  checkoutWindowMethods,
} from "../../../shared/checkout-window";
import type { BillingCheckout, BillingInfo } from "../../../shared/billing-api";
import { reply, type AdapterContext } from "./context";

import { readBoundedJson } from "./request-body";

const invoiceExport = z.tuple([z.string().regex(/^invoice-\d+\.csv$/), z.string()]);

export async function billingPanelRoute(
  req: http.IncomingMessage,
  res: http.ServerResponse,
  pathname: string,
  ctx: AdapterContext,
): Promise<boolean> {
  const root = "/api/__claudex/billing-panel";
  if (![root, root + "/balance", root + "/events", root + "/call"].includes(pathname)) return false;
  const fail = (status: number, message: string) => reply(res, { error: { message } }, status);
  const account = ctx.account();
  if (!account || ctx.isCurrent?.() === false) return fail(401, "Sign in to continue.");
  if (ctx.readOnly || !ctx.openCheckout) return fail(404, "Billing is unavailable.");

  if (pathname === root && req.method === "GET")
    return reply(res, { email: account.email });
  if (pathname === root + "/events" && req.method === "GET") {
    res.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-store" });
    res.flushHeaders();
    const stop = ctx.onEvent((event) => {
      if (event.type === "billing-order" && ctx.isCurrent?.() !== false)
        res.write(`data: ${JSON.stringify(event)}\n\n`);
    });
    const stopRetirement = ctx.onAccountDeactivating?.(() => res.end());
    res.once("close", () => {
      stop();
      stopRetirement?.();
    });
    return true;
  }
  try {
    if (pathname === root + "/balance" && req.method === "GET") {
      const info = (await ctx.call("billingInfo")) as BillingInfo | null;
      if (ctx.isCurrent?.() === false) return fail(409, "The account changed. Reload billing.");
      if (!info) return fail(503, "Billing is unavailable.");
      return reply(res, { balance: info.balance });
    }
    if (pathname !== root + "/call" || req.method !== "POST")
      return fail(405, "Unsupported billing operation.");
    const parsed = z.object({ method: z.string(), args: z.array(z.unknown()) })
      .safeParse(await readBoundedJson(req, 128 * 1024));
    if (!parsed.success) return fail(400, "Invalid billing operation.");
    const body = parsed.data;
    if (ctx.isCurrent?.() === false) return fail(409, "The account changed. Reload billing.");
    if (body.method === "saveInvoiceCsv") {
      const args = invoiceExport.safeParse(body.args);
      if (!args.success) return fail(400, "Invalid invoice download.");
      await ctx.call("saveArtifact", ...args.data);
      if (ctx.isCurrent?.() === false) return fail(409, "The account changed. Reload billing.");
      return reply(res, null);
    }
    if (!checkoutWindowMethods.some((method) => method === body?.method) || !Array.isArray(body.args))
      return fail(400, "Invalid billing operation.");
    const value = await ctx.call(body.method, ...body.args);
    if (ctx.isCurrent?.() === false) return fail(409, "The account changed. Reload billing.");
    if (body.method === "billingCheckout" && value) {
      const checkout = value as BillingCheckout;
      return reply(res, {
        ...checkout,
        methods: checkout.methods.filter((method) => checkoutPaymentMethods.includes(method.id)),
      });
    }
    return reply(res, value ?? null);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Billing is unavailable.";
    ctx.log?.("[official-ui] billing-panel error", pathname, message);
    return fail(400, message);
  }
}
