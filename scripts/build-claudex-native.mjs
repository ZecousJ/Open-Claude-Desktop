import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const workspaceDir = path.join(root, "native", "claudex-native");

function resolveCargo() {
  const candidates = [
    process.env.CARGO,
    "cargo",
    path.join(process.env.HOME ?? "", ".cargo", "bin", "cargo"),
    path.join(
      process.env.HOME ?? "",
      ".rustup",
      "toolchains",
      "stable-aarch64-apple-darwin",
      "bin",
      "cargo",
    ),
    path.join(
      process.env.HOME ?? "",
      ".rustup",
      "toolchains",
      "stable-x86_64-apple-darwin",
      "bin",
      "cargo",
    ),
  ].filter(Boolean);
  for (const bin of candidates) {
    try {
      execFileSync(bin, ["--version"], { stdio: "ignore" });
      return bin;
    } catch {}
  }
  return null;
}

export function buildClaudexNative({ optional = false } = {}) {
  const cargo = resolveCargo();
  if (!cargo) {
    if (optional) return false;
    throw new Error("cargo not found; install Rust 1.85+ via rustup to build claudex-native.");
  }
  const cargoDir = path.dirname(cargo);
  const env = {
    ...process.env,
    PATH: cargoDir && cargoDir !== "." ? `${cargoDir}${path.delimiter}${process.env.PATH ?? ""}` : process.env.PATH,
  };
  execFileSync(cargo, ["build", "--release", "--workspace"], {
    cwd: workspaceDir,
    env,
    stdio: "inherit",
  });
  const libName =
    process.platform === "darwin"
      ? "libclaudex_napi.dylib"
      : process.platform === "win32"
        ? "claudex_napi.dll"
        : "libclaudex_napi.so";
  const builtLib = path.join(workspaceDir, "target", "release", libName);
  if (!fs.existsSync(builtLib)) {
    throw new Error(`Expected native addon at ${builtLib}`);
  }
  const outDir = path.join(root, "dist-electron");
  fs.mkdirSync(outDir, { recursive: true });
  const addonDest = path.join(outDir, "claudex-native.node");
  fs.copyFileSync(builtLib, addonDest);
  return { addonDest, builtLib };
}

if (
  process.argv[1] &&
  fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url))
) {
  const optional = process.argv.includes("--optional");
  const result = buildClaudexNative({ optional });
  if (result) {
    console.log(`Built Rust native addon: ${result.addonDest}`);
  } else {
    console.log("Skipped claudex-native build (cargo not available).");
  }
}
