import fs from "node:fs";
import path from "node:path";

export const supportBundleAsset = "cd53438bb-hbPKVZJq.js";
export const supportBundleLogMessage = "dKWJvS4l8G";
export const supportBundleLogLabel = "Recent error and warning log lines";

const categoriesPattern =
  /var ([A-Za-z_$][\w$]*)\s*=\s*\["system",\s*"config",\s*"reachability",\s*"logs",\s*"dmp"\];/g;
const logsPattern =
  /defaultMessage:\s*"Recent log lines: errors, warnings, and app events",/g;

function replaceUniqueRegex(source, pattern, replacement, label) {
  const matches = [...source.matchAll(pattern)];
  if (matches.length !== 1) {
    throw Error(`Pinned diagnostic report copy did not match (${matches.length}): ${label}`);
  }
  return source.replace(pattern, replacement);
}

export function isSupportBundleChunk(source) {
  return (
    typeof source === "string" &&
    source.includes('"reachability"') &&
    source.includes(supportBundleLogMessage)
  );
}

export function deriveSupportBundleCopy(source) {
  let next = replaceUniqueRegex(source, categoriesPattern, 'var $1=["system","logs"];', "categories");
  next = replaceUniqueRegex(
    next,
    logsPattern,
    `defaultMessage:${JSON.stringify(supportBundleLogLabel)},`,
    "logs-label",
  );
  return next;
}

export function applySupportBundleCopy(dirOrIndex) {
  if (typeof dirOrIndex === "string") {
    const directory = fs.realpathSync(dirOrIndex);
    const files = fs.readdirSync(directory).filter((name) => name.endsWith(".js"));
    const matched = files.filter((name) =>
      isSupportBundleChunk(fs.readFileSync(path.join(directory, name), "utf8")),
    );
    if (matched.length !== 1) {
      throw Error(`Expected unique support-bundle chunk, found ${matched.length}`);
    }
    const target = path.join(directory, matched[0]);
    const next = deriveSupportBundleCopy(fs.readFileSync(target, "utf8"));
    fs.writeFileSync(target, next);
    return { file: matched[0] };
  }
  const matched = [];
  for (const [name, source] of dirOrIndex.entries()) {
    if (isSupportBundleChunk(source)) matched.push(name);
  }
  if (matched.length !== 1) {
    throw Error(`Expected unique support-bundle chunk, found ${matched.length}`);
  }
  dirOrIndex.set(matched[0], deriveSupportBundleCopy(dirOrIndex.get(matched[0])));
  return { file: matched[0] };
}
