import type {
  PluginCatalog,
  PluginDetails,
  PluginEntry,
  PluginMarketplace,
} from "../../shared/collections-api";
import { samePath } from "./plugin-copy";

import { text } from "./plugins-support";

/**
 * The runtime's plugin list as the pages show it, plugins by name. With
 * `personalFile` (the personal marketplace this computer's home folder
 * keeps), its local plugins are marked `personal`: the person's own, which
 * Rename offers.
 */
export function pluginCatalog(
  response: any,
  personalFile?: string,
): PluginCatalog {
  const marketplaces: PluginMarketplace[] = [];
  const plugins: PluginEntry[] = [];
  for (const marketplace of response?.marketplaces ?? []) {
    const name = text(marketplace?.name, 200);
    const path = text(marketplace?.path, 1000) ?? "";
    if (!name) continue;
    const list: any[] = Array.isArray(marketplace.plugins)
      ? marketplace.plugins
      : [];
    const personal = personalFile !== undefined && samePath(path, personalFile);
    marketplaces.push({
      name,
      path,
      plugins: list.length,
      ...(marketplace.sourceType === "manual" ? { source: "manual" } : {}),
      ...(text(marketplace.interface?.displayName, 200)
        ? { title: text(marketplace.interface.displayName, 200) }
        : {}),
    });
    for (const plugin of list) {
      const id = text(plugin?.id, 400);
      const pluginName = text(plugin?.name, 200);
      if (!id || !pluginName) continue;
      const face = plugin.interface ?? {};
      const source = plugin.source?.type;
      plugins.push({
        id,
        name: pluginName,
        title: text(face.displayName, 200) ?? pluginName,
        marketplace: name,
        marketplacePath: path,
        installed: plugin.installed === true,
        enabled: plugin.enabled === true,
        installable:
          plugin.availability !== "DISABLED_BY_ADMIN" &&
          plugin.installPolicy !== "NOT_AVAILABLE",
        source:
          source === "git" ? "git" : source === "local" ? "local" : "other",
        ...(personal && source === "local" ? { personal: true } : {}),
        ...(text(face.shortDescription ?? face.longDescription, 600)
          ? {
              description: text(
                face.shortDescription ?? face.longDescription,
                600,
              ),
            }
          : {}),
        ...(text(face.developerName, 200)
          ? { developer: text(face.developerName, 200) }
          : {}),
        ...(text(face.category, 100)
          ? { category: text(face.category, 100)!.toLowerCase() }
          : {}),
        ...(text(face.websiteUrl, 500)
          ? { website: text(face.websiteUrl, 500) }
          : {}),
        // A remote marketplace advertises `version`; a git or local one
        // only has the manifest's (`localVersion`).
        ...(text(plugin.version ?? plugin.localVersion, 100)
          ? {
              availableVersion: text(
                plugin.version ?? plugin.localVersion,
                100,
              ),
            }
          : {}),
      });
    }
  }
  const loadErrors = (response?.marketplaceLoadErrors ?? [])
    .map((error: any) => text(error?.message, 300))
    .filter((message: string | undefined): message is string => !!message);
  plugins.sort((a, b) =>
    a.title.localeCompare(b.title, undefined, { sensitivity: "base" }),
  );
  return { marketplaces, plugins, loadErrors };
}

/** What `plugin/read` says about one plugin. */
export function pluginDetails(response: any): PluginDetails {
  const plugin = response?.plugin ?? {};
  const named = (list: unknown) =>
    (Array.isArray(list) ? list : [])
      .map((item: any) => ({
        name:
          typeof item === "string"
            ? (text(item, 200) ?? "")
            : (text(item?.name ?? item?.displayName ?? item?.id, 200) ?? ""),
        ...(text(item?.description ?? item?.shortDescription, 400)
          ? {
              description: text(
                item?.description ?? item?.shortDescription,
                400,
              ),
            }
          : {}),
      }))
      .filter((item) => item.name)
      .slice(0, 100);
  return {
    description: text(plugin.description, 4000) ?? "",
    skills: named(plugin.skills),
    apps: named(plugin.apps),
    mcpServers: named(plugin.mcpServers),
    hooks: Array.isArray(plugin.hooks) ? plugin.hooks.length : 0,
  };
}

/**
 * A marketplace to add: a GitHub `owner/repo` or an https repository
 * address. Local paths, file: and ssh addresses are refused, so a page
 * cannot make the runtime read other folders or use other people's keys.
 */
export function marketplaceSource(value: unknown): string {
  const source = typeof value === "string" ? value.trim() : "";
  if (!source) throw new Error("Enter a GitHub repository or a Git URL.");
  if (ownerRepo.test(source)) return source.replace(/\.git$/, "");
  let url: URL;
  try {
    url = new URL(source);
  } catch {
    throw new Error(
      "Use a GitHub owner/repo or an https:// address of a Git repository.",
    );
  }
  if (
    url.protocol !== "https:" ||
    url.username ||
    url.password ||
    !url.hostname
  )
    throw new Error(
      "Use a GitHub owner/repo or an https:// address of a Git repository.",
    );
  if (source.length > 500) throw new Error("That address is too long.");
  return url.toString();
}

export const ownerRepo =
  /^[A-Za-z0-9](?:[A-Za-z0-9._-]{0,98})\/[A-Za-z0-9._-]{1,100}$/;

const gitHostPattern = /^[A-Za-z0-9](?:[A-Za-z0-9.-]{0,251}[A-Za-z0-9])?$/;
const gitRefPattern = /^[A-Za-z0-9._/-]{1,128}$/;
// eslint-disable-next-line no-control-regex
const gitControlPattern = /[\u0000-\u001f\u007f\s]/;
const scpSshPattern = /^git@([^:/\s]+):(.+)$/;

export interface DirectGitPluginSource {
  transport: "https" | "ssh" | "github-shorthand";
  primarySource: string;
  httpsUrl: string;
  fallbackHttpsUrl?: string;
  host: string;
  repoPath: string;
  repoName: string;
  canonicalKey: string;
  ref?: string;
}

function validateGitRepoSegments(rawPath: string): { repoPath: string; repoName: string } {
  const cleaned = rawPath.replace(/^\/+/, "").replace(/\.git$/i, "");
  const segments = cleaned.split("/");
  if (segments.length < 2 || segments.length > 6)
    throw new Error("Enter a valid Git repository path (owner/repo).");
  for (const segment of segments) {
    if (
      !segment ||
      segment === "." ||
      segment === ".." ||
      segment.startsWith("-") ||
      !/^[A-Za-z0-9._-]{1,100}$/.test(segment)
    )
      throw new Error("The Git repository path contains unsupported characters.");
  }
  const repoPath = segments.join("/");
  return { repoPath, repoName: segments[segments.length - 1]! };
}

function validateGitRef(rawRef: string | undefined): string | undefined {
  if (rawRef === undefined || rawRef === "") return undefined;
  if (
    rawRef.startsWith("-") ||
    rawRef.includes("..") ||
    rawRef.includes("//") ||
    rawRef.endsWith("/") ||
    !gitRefPattern.test(rawRef)
  )
    throw new Error("The Git ref contains unsupported characters.");
  return rawRef;
}

/**
 * Direct Git plugin target for `/plugin install <git-url|owner/repo>`.
 * Accepts `https://`, `git@host:owner/repo`, `ssh://git@host/owner/repo`,
 * and GitHub `owner/repo` shorthand (with optional `#ref`). Refuses local
 * paths, `file:`, `http:`, `ext::`, credentials, traversal, and flag injection.
 */
export function parseDirectGitPluginSource(value: unknown): DirectGitPluginSource {
  const raw = typeof value === "string" ? value.trim() : "";
  if (!raw) throw new Error("Enter a GitHub repository or a Git URL.");
  if (raw.length > 500) throw new Error("That address is too long.");
  if (raw.startsWith("-") || gitControlPattern.test(raw))
    throw new Error("Use a GitHub owner/repo, https://, or git@ Git URL.");
  if (
    raw.startsWith("/") ||
    raw.startsWith("./") ||
    raw.startsWith("../") ||
    raw.startsWith("~/") ||
    /^[A-Za-z]:[\\/]/.test(raw) ||
    /^(?:file|http|ftp|javascript|data|ext):/i.test(raw)
  )
    throw new Error("Local paths and non-Git URLs are not allowed.");

  const hashIndex = raw.indexOf("#");
  const target = hashIndex >= 0 ? raw.slice(0, hashIndex) : raw;
  const ref = validateGitRef(hashIndex >= 0 ? raw.slice(hashIndex + 1) : undefined);

  if (ownerRepo.test(target)) {
    const { repoPath, repoName } = validateGitRepoSegments(target);
    const host = "github.com";
    const httpsUrl = `https://${host}/${repoPath}.git`;
    return {
      transport: "github-shorthand",
      primarySource: repoPath,
      httpsUrl,
      host,
      repoPath,
      repoName,
      canonicalKey: `${host}/${repoPath.toLowerCase()}`,
      ...(ref ? { ref } : {}),
    };
  }

  const scp = scpSshPattern.exec(target);
  if (scp) {
    const host = scp[1]!.toLowerCase();
    if (!gitHostPattern.test(host) || host.startsWith("-"))
      throw new Error("The SSH Git host is not valid.");
    const { repoPath, repoName } = validateGitRepoSegments(scp[2]!);
    const sshUrl = `git@${host}:${repoPath}.git`;
    const httpsUrl = `https://${host}/${repoPath}.git`;
    return {
      transport: "ssh",
      primarySource: sshUrl,
      httpsUrl,
      fallbackHttpsUrl: httpsUrl,
      host,
      repoPath,
      repoName,
      canonicalKey: `${host}/${repoPath.toLowerCase()}`,
      ...(ref ? { ref } : {}),
    };
  }

  let url: URL;
  try {
    url = new URL(target);
  } catch {
    throw new Error("Use a GitHub owner/repo, https://, or git@ Git URL.");
  }

  if (url.protocol === "https:") {
    if (url.username || url.password || url.search || !url.hostname)
      throw new Error("Use an https:// Git repository URL without credentials or query parameters.");
    const host = url.hostname.toLowerCase();
    if (!gitHostPattern.test(host))
      throw new Error("The Git host is not valid.");
    const { repoPath, repoName } = validateGitRepoSegments(url.pathname);
    const port = url.port ? `:${url.port}` : "";
    const httpsUrl = `https://${host}${port}/${repoPath}.git`;
    return {
      transport: "https",
      primarySource: httpsUrl,
      httpsUrl,
      host,
      repoPath,
      repoName,
      canonicalKey: `${host}${port}/${repoPath.toLowerCase()}`,
      ...(ref ? { ref } : {}),
    };
  }

  if (url.protocol === "ssh:") {
    if (url.password || url.search || !url.hostname || (url.username && url.username !== "git"))
      throw new Error("Use an ssh://git@host/owner/repo Git URL.");
    const host = url.hostname.toLowerCase();
    if (!gitHostPattern.test(host))
      throw new Error("The SSH Git host is not valid.");
    const { repoPath, repoName } = validateGitRepoSegments(url.pathname);
    const port = url.port && url.port !== "22" ? `:${url.port}` : "";
    const sshUrl = `ssh://git@${host}${port}/${repoPath}.git`;
    const httpsUrl = `https://${host}/${repoPath}.git`;
    return {
      transport: "ssh",
      primarySource: sshUrl,
      httpsUrl,
      ...(port ? {} : { fallbackHttpsUrl: httpsUrl }),
      host,
      repoPath,
      repoName,
      canonicalKey: `${host}/${repoPath.toLowerCase()}`,
      ...(ref ? { ref } : {}),
    };
  }

  throw new Error("Use a GitHub owner/repo, https://, or git@ Git URL.");
}

/** Normalized canonical key (`host/owner/repo`) for duplicate Git source detection. */
export function normalizeGitPluginSourceKey(value: unknown): string | undefined {
  try {
    return parseDirectGitPluginSource(value).canonicalKey;
  } catch {
    return undefined;
  }
}
