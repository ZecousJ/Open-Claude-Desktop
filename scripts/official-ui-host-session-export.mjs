import fs from "node:fs";
import path from "node:path";
import { pruneOfficialUiPreloadEipcMethods } from "./official-ui-host-ipc-manifest.mjs";

export const hostSessionExportTarget = "c432d56b4-Cl8aggXw.js";
export const desktopSessionExportAsset = "ion-dist/assets/v1/c432d56b4-Cl8aggXw.js";
export const hostSessionExportRevision = "native-session-export-v4-18";

const allowedLocalhostMethods = [
  "pickLocalZips",
  "peekLocalZips",
  "pickSessionSourceFolder",
  "registerDesktop3pBundle",
  "previewSessionExport",
  "previewExportKinds",
  "runSessionExport",
  "cancelSessionExport",
  "showExportInFolder",
  "onOnSessionExportProgress",
  "confirmImportedSessionResume",
];

export function deriveOfficialUiSessionTransferPreload(source) {
  // Match both minified 18.35363.2 (`Ge=e=>{xe()&&(e["claude.settings"]=e["claude.settings"]||{},e["claude.settings"].ClaudeAiImport=We)}`)
  // and formatted preload layouts cleanly.
  const minifiedPattern =
    /([A-Za-z_$][\w$]*)=([A-Za-z_$][\w$]*)=>\{([A-Za-z_$][\w$]*)\(\)&&\(\2\["claude\.settings"\]=\2\["claude\.settings"\]\|\|\{\},\2\["claude\.settings"\]\.ClaudeAiImport=([A-Za-z_$][\w$]*)\)\}/g;
  const minifiedMatches = [...source.matchAll(minifiedPattern)];
  if (minifiedMatches.length === 1) {
    const [, assignFn, param, appOriginFn, importBridge] = minifiedMatches[0];
    // Locate the companion top-frame helper right before `function <appOriginFn>()`
    const topFrameRegex = new RegExp(
      `function ([A-Za-z_$][\\w$]*)\\(\\)\\{let [A-Za-z_$][\\w$]*;try\\{[A-Za-z_$][\\w$]*=new URL\\(window\\.location\\.href\\)\\}catch\\{return!1\\}return!!\\(\\("frameToken"in [\\s\\S]{0,800}?hostname==="localhost"[\\s\\S]{0,200}?\\}function ${appOriginFn}\\(\\)`,
      "g",
    );
    const topFrameMatches = [...source.matchAll(topFrameRegex)];
    if (topFrameMatches.length !== 1) {
      throw Error("Session transfer preload top-frame helper anchor mismatch.");
    }
    const topFrameFn = topFrameMatches[0][1];
    const picked = allowedLocalhostMethods.join(",");
    const replacement = `${assignFn}=${param}=>{if(${appOriginFn}()){(${param}["claude.settings"]??={}).ClaudeAiImport=${importBridge}}else if(${topFrameFn}()&&window.location.hostname==="localhost"){const{${picked}}=${importBridge};(${param}["claude.settings"]??={}).ClaudeAiImport={${picked}}}}`;
    let patched = source.replace(minifiedPattern, replacement);
    const designPattern = new RegExp(
      `([A-Za-z_$][\\w$]*)=([A-Za-z_$][\\w$]*)=>\\{${appOriginFn}\\(\\)&&\\(\\2\\["claude\\.settings"\\]=\\2\\["claude\\.settings"\\]\\|\\|\\{\\},\\2\\["claude\\.settings"\\]\\.DesignSystems=([A-Za-z_$][\\w$]*)\\)\\}`,
      "g",
    );
    const designMatches = [...patched.matchAll(designPattern)];
    if (designMatches.length !== 1) {
      throw Error("Session transfer preload DesignSystems anchor mismatch.");
    }
    const [, dsAssignFn, dsParam, dsBridge] = designMatches[0];
    patched = patched.replace(
      designPattern,
      `${dsAssignFn}=${dsParam}=>{if(${appOriginFn}()||(${topFrameFn}()&&window.location.hostname==="localhost")){(${dsParam}["claude.settings"]??={}).DesignSystems=${dsBridge}}}`,
    );
    return pruneOfficialUiPreloadEipcMethods(patched);
  }
  const legacyAnchor = `      (Se = (e) => {
        d() &&
          ((e["claude.settings"] = e["claude.settings"] || {}),
          (e["claude.settings"].ClaudeAiImport = xe));
      }),`;
  if (source.split(legacyAnchor).length === 2) {
    const picked = allowedLocalhostMethods.filter((name) => name !== "previewExportKinds").join(", ");
    return source.replace(
      legacyAnchor,
      `      (Se = (e) => {
        if (d()) {
          (e["claude.settings"] ??= {}).ClaudeAiImport = xe;
        } else if (u() && window.location.hostname === "localhost") {
          const { ${picked} } = xe;
          (e["claude.settings"] ??= {}).ClaudeAiImport = { ${picked} };
        }
      }),`,
    );
  }
  throw Error("Session transfer preload anchor mismatch.");
}

export function isHostSessionExportChunk(source) {
  return (
    typeof source === "string" &&
    source.includes("runSessionExport") &&
    source.includes("import-zip-choose-file")
  );
}

/**
 * In 18.35363.2/ion-dist, `c432d56b4-Cl8aggXw.js` is already the native desktop
 * build containing both `runSessionExport` and `import-zip-choose-file`, so no
 * cross-bundle dialog transplant is required.
 */
export function deriveOfficialUiHostSessionExportModule(file, cloud) {
  if (!isHostSessionExportChunk(cloud)) return cloud;
  return cloud;
}

export function applyOfficialUiHostSessionExport(dirOrIndex) {
  if (typeof dirOrIndex === "string") {
    const directory = fs.realpathSync(dirOrIndex);
    const files = fs.readdirSync(directory).filter((name) => name.endsWith(".js"));
    const matched = files.filter((name) =>
      isHostSessionExportChunk(fs.readFileSync(path.join(directory, name), "utf8")),
    );
    if (matched.length !== 1) {
      throw Error(`Expected unique native session-export chunk, found ${matched.length}`);
    }
    return { revision: hostSessionExportRevision, nativeIn18: true, file: matched[0] };
  }
  const matched = [];
  for (const [name, source] of dirOrIndex.entries()) {
    if (isHostSessionExportChunk(source)) matched.push(name);
  }
  if (matched.length !== 1) {
    throw Error(`Expected unique native session-export chunk, found ${matched.length}`);
  }
  return { revision: hostSessionExportRevision, nativeIn18: true, file: matched[0] };
}
