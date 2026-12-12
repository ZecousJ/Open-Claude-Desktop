import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { bootstrapCatalog, compactBootstrap } from "../../shared/official-bootstrap-catalog";

export function packagedBootstrapCatalogs(root: string) {
  const file = path.join(root, "data", "bootstrap-defaults.json");
  const base = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")).gated_messages?.messages : undefined;
  const chinese = path.join(root, "data", "gated-messages-zh-Hans.json");
  const localized = fs.existsSync(chinese) ? JSON.parse(fs.readFileSync(chinese, "utf8")) : undefined;
  return Object.entries({ "en-US": base, "zh-Hans": localized }).flatMap(([locale, messages]) => {
    if (!messages) return [];
    const parsed = bootstrapCatalog.safeParse({
      revision: createHash("sha256").update(JSON.stringify(messages)).digest("hex"), messages,
    });
    return parsed.success ? [{ locale, ...parsed.data }] : [];
  });
}

export function bootstrapCompactor(root: string) {
  const catalogs = packagedBootstrapCatalogs(root);
  return (body: Uint8Array, revision: string) => {
    const catalog = catalogs.find(item => item.revision === revision);
    if (!catalog) return body;
    return Buffer.from(JSON.stringify(compactBootstrap(JSON.parse(Buffer.from(body).toString("utf8")), catalog)));
  };
}
