import path, { isAbsolute } from "node:path";
import { parse, postprocess, preprocess } from "micromark";
import { decodeString } from "micromark-util-decode-string";
import { coworkDeliveryPrefix } from "../../../shared/official-workspace-download";
import type { GeneratedFile } from "../../../shared/types";

export function coworkWorkingPath(workspace: string, filename: string) {
  const relative = path.relative(workspace, path.resolve(workspace, filename));
  if (!relative || relative === ".." || relative.startsWith(".." + path.sep) || path.isAbsolute(relative)) return;
  return "/mnt/user-data/working/" + relative.split(path.sep).join("/");
}

export function projectCoworkOutputLinks(
  text: string,
  files: ReadonlyMap<string, GeneratedFile>,
  destination: { organization: string; sessionId: string; turnId: string } | { workspace: string },
) {
  if (!files.size || !text.includes("](")) return;
  const events = postprocess(parse().document().write(preprocess()(text, undefined, true)));
  const owners: ("link" | "image")[] = [];
  let matched = false;
  const deliveries: GeneratedFile[] = [];
  let output = "";
  let end = 0;
  for (const [event, token, context] of events) {
    if (token.type === "link" || token.type === "image") {
      if (event === "enter") owners.push(token.type);
      else owners.pop();
    }
    if (event !== "enter" || token.type !== "resourceDestination" || owners.at(-1) !== "link") continue;
    const raw = context.sliceSerialize(token);
    const target = decodeString(raw.startsWith("<") ? raw.slice(1, -1) : raw);
    let file = files.get(target);
    if (!file) {
      try { file = files.get(decodeURIComponent(target)); } catch { continue; }
    }
    if (!file || !isAbsolute(file.path)) continue;
    matched = true;
    if (file.state !== "ready" || file.operation === "delete") continue;
    let url: string;
    if ("workspace" in destination) {
      const guest = coworkWorkingPath(destination.workspace, file.path);
      if (!guest) continue;
      deliveries.push({ ...file, path: guest });
      url = guest.split("/").map(encodeURIComponent).join("/");
    } else {
      deliveries.push(file);
      url = coworkDeliveryPrefix + [destination.organization, destination.sessionId, destination.turnId, file.id, file.name]
        .map(encodeURIComponent).join("/");
    }
    url = url.replaceAll("(", "%28").replaceAll(")", "%29");
    output += text.slice(end, token.start.offset) + url;
    end = token.end.offset;
  }
  return matched ? { text: output + text.slice(end), deliveries } : undefined;
}
