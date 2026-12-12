import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { Readable, Writable } from "node:stream";
import type http from "node:http";
import {
  artifactOutputInstructions,
  frameArtifactOutputKinds,
  isFrameArtifactOutputKind,
} from "../../shared/artifact-output";
import {
  blankArtifactEffectiveKind,
  blankArtifactInitialContent,
  frameBlankArtifactFiles,
} from "../../shared/blank-artifacts";
import {
  isOwnedDesign,
  isOwnedFrameArtifact,
  officialDesignArtifactKind,
  officialDesignType,
  officialDesignWorkspacePath,
  officialFrame0299Capabilities,
  officialFrameContract,
  officialFrameContractVersion,
  officialFrameCreatableTypes,
  officialFrameTypeBySlug,
  officialSlidesType,
  officialStandaloneDesignDestination,
  officialWhiteboardType,
} from "../../shared/official-design-artifacts";
import type { Conversation } from "../../shared/types";
import { organizationUuid } from "../../electron/official-ui/api/context";
import {
  createFrameRuntimeHandler,
  handleFrameRuntimeRequest,
  type FrameRuntimeContext,
} from "../../electron/official-ui/api/frame-runtime";
import {
  registerDesignSystemsNative,
  type DesignSystemAddResult,
  type DesignSystemsSnapshot,
} from "../../electron/official-ui/native/design-systems";
import type { NativeHandler, NativeHost } from "../../electron/official-ui/native/host";
import { createRunnerOfficialAdapter } from "../../runner/src/official-ui-adapter";

const tmpRoot = (t: test.TestContext) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "claudex-frame-0299-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
};

const owner = "frame-user-1";
const org = organizationUuid(owner);
const designId = "10000000-0000-4000-8000-000000000001";
const slidesId = "10000000-0000-4000-8000-000000000002";
const whiteboardId = "10000000-0000-4000-8000-000000000003";

function makeConversation(params: {
  id: string;
  artifactId: string;
  title: string;
  kind: "design" | "slides";
  frameType?: "design" | "slides" | "whiteboard";
  frameTypeSlug?: string;
  updatedAt: number;
}): Conversation {
  return {
    id: params.id,
    title: params.title,
    mode: "chat",
    providerId: "p1",
    model: "claude-test",
    pinned: false,
    archived: false,
    createdAt: params.updatedAt - 1000,
    updatedAt: params.updatedAt,
    turns: [],
    blankArtifact: {
      id: params.artifactId,
      kind: params.kind,
      name: params.title,
      file: params.kind === "slides" ? "presentation.html" : "design.svg",
      createdAt: params.updatedAt - 1000,
      ...(params.frameType ? { frameType: params.frameType } : {}),
      ...(params.frameTypeSlug ? { frameTypeSlug: params.frameTypeSlug } : {}),
      contractVersion: officialFrameContractVersion,
    },
  };
}

async function invokeRoute(
  handler: typeof handleFrameRuntimeRequest,
  ctx: FrameRuntimeContext,
  method: string,
  targetPath: string,
  body?: unknown,
  options?: Parameters<typeof handleFrameRuntimeRequest>[4],
) {
  const chunks: Buffer[] = [];
  let statusCode = 200;
  const headers: Record<string, string> = {};
  const reqBody =
    body === undefined ? undefined : Buffer.from(JSON.stringify(body), "utf8");
  const req = Readable.from(reqBody ? [reqBody] : []) as http.IncomingMessage;
  req.method = method;
  req.url = targetPath;
  req.headers =
    body === undefined ? {} : { "content-type": "application/json" };

  const res = new Writable({
    write(chunk, _encoding, cb) {
      chunks.push(Buffer.from(chunk));
      cb();
    },
  }) as unknown as http.ServerResponse;
  res.writeHead = ((code: number, hdrs?: Record<string, string>) => {
    statusCode = code;
    if (hdrs) Object.assign(headers, hdrs);
    return res;
  }) as unknown as http.ServerResponse["writeHead"];
  res.setHeader = ((name: string, value: string) => {
    headers[name] = value;
    return res;
  }) as unknown as http.ServerResponse["setHeader"];

  const url = new URL(targetPath, "http://localhost");
  const handled = await handler(req, res, url, ctx, options);
  const raw = Buffer.concat(chunks).toString("utf8");
  return {
    handled,
    status: statusCode,
    headers,
    json: raw ? JSON.parse(raw) : undefined,
  };
}

test("Frame 0.2.99 contract descriptor and Whiteboard / Slides / Design type metadata match official 18.35363.2", () => {
  assert.equal(officialFrameContractVersion, "0.2.99");
  assert.equal(officialFrame0299Capabilities.length, 27);
  assert.ok(officialFrame0299Capabilities.includes("desktop"));
  assert.ok(officialFrame0299Capabilities.includes("call"));

  const c0299 = officialFrameContract("0.2.99");
  assert.ok(c0299);
  assert.equal(c0299.capabilities.length, 27);
  assert.ok(c0299.changes.includes("desktop"));
  assert.ok(c0299.changes.includes("call"));
  assert.ok(c0299.changes.includes("artifact-file-limit"));
  assert.ok(c0299.changes.includes("downloads-save-on-press"));
  assert.ok(c0299.changes.includes("user-profile-access"));

  // Earlier milestones do not advertise later capabilities/changes
  const c0247 = officialFrameContract("0.2.47")!;
  assert.equal(c0247.capabilities.includes("desktop"), false);
  assert.equal(c0247.capabilities.includes("call"), false);
  const c0290 = officialFrameContract("0.2.90")!;
  assert.equal(c0290.capabilities.includes("desktop"), true);
  assert.equal(c0290.capabilities.includes("call"), false);
  const c0297 = officialFrameContract("0.2.97")!;
  assert.equal(c0297.capabilities.includes("call"), true);
  assert.equal(c0297.changes.includes("downloads-save-on-press"), false);
  assert.equal(officialFrameContract("9.9.9"), undefined);

  // Whiteboard output & blank content helpers
  assert.ok(frameArtifactOutputKinds.includes("whiteboard"));
  assert.equal(isFrameArtifactOutputKind("whiteboard"), true);
  assert.equal(frameBlankArtifactFiles.whiteboard, "whiteboard.svg");
  assert.match(artifactOutputInstructions("whiteboard")!, /whiteboard canvas/i);
  assert.match(
    blankArtifactInitialContent("whiteboard"),
    /data-claudex-whiteboard/,
  );

  // Type UUIDs match official 18.35363.2 shared-frame registry
  assert.equal(officialDesignType.slug, "bcd2878f-a88d-4094-a616-8e39d8a5fd8a");
  assert.equal(officialSlidesType.slug, "3e9dc3d6-8a10-4143-ac0b-5af4f2b03a61");
  assert.equal(
    officialWhiteboardType.slug,
    "b4ef24ed-f310-48cd-8ab3-011fe096f376",
  );
  assert.equal(officialFrameCreatableTypes.length, 3);
  const wb = officialFrameTypeBySlug(officialWhiteboardType.slug);
  assert.equal(wb?.beta, true);
  assert.equal(wb?.opensFullPage, true);

  // Route & workspace helpers
  assert.equal(
    officialDesignArtifactKind(
      "POST",
      `/api/frame/types/${officialWhiteboardType.slug}/create?org=${org}`,
    ),
    "create",
  );
  assert.equal(
    officialDesignArtifactKind(
      "POST",
      `/api/frame/types/${officialSlidesType.slug}/create?org=${org}`,
    ),
    "create",
  );
  assert.equal(
    officialDesignArtifactKind(
      "POST",
      `/api/frame/types/8d95edfc-0ec2-4d54-8950-75ed2380c648/create?org=${org}`,
    ),
    undefined,
  );
  assert.equal(officialDesignWorkspacePath("/whiteboard"), "/artifacts/whiteboard");
  assert.equal(
    officialDesignWorkspacePath(`/whiteboard/p/${whiteboardId}`),
    "/artifacts/whiteboard",
  );
  assert.equal(
    officialStandaloneDesignDestination(
      new URL("http://127.0.0.1:43210/whiteboard?noredir=1"),
      "http://127.0.0.1:43210",
      "https://service.example",
    ),
    "https://service.example/whiteboard?noredir=1",
  );

  // Ownership narrowing separates Design-only from Frame (Design + Slides + Whiteboard)
  const designConv = makeConversation({
    id: "c1",
    artifactId: designId,
    title: "Landing",
    kind: "design",
    updatedAt: 1000,
  });
  const wbConv = makeConversation({
    id: "c2",
    artifactId: whiteboardId,
    title: "Architecture Map",
    kind: "design",
    frameType: "whiteboard",
    frameTypeSlug: officialWhiteboardType.slug,
    updatedAt: 2000,
  });
  assert.equal(blankArtifactEffectiveKind(wbConv.blankArtifact!), "whiteboard");
  assert.equal(isOwnedDesign(designConv, owner, org), true);
  assert.equal(isOwnedDesign(wbConv, owner, org), false);
  assert.equal(isOwnedFrameArtifact(wbConv, owner, org), true);
  assert.equal(isOwnedFrameArtifact(designConv, owner, org), true);
});

test("handleFrameRuntimeRequest serves 0.2.99 contract, Whiteboard/Slides/Design types & artifacts, nonces, permissions, retitle, and sync", async () => {
  let clock = 1_700_000_000_000;
  let currentAccount = owner;
  let sessionIdentity = { seq: 1 };
  const conversations: Conversation[] = [
    makeConversation({
      id: "conv-design",
      artifactId: designId,
      title: "Design Mock",
      kind: "design",
      updatedAt: 10_000,
    }),
    makeConversation({
      id: "conv-slides",
      artifactId: slidesId,
      title: "Q4 Deck",
      kind: "slides",
      frameType: "slides",
      frameTypeSlug: officialSlidesType.slug,
      updatedAt: 20_000,
    }),
    makeConversation({
      id: "conv-wb",
      artifactId: whiteboardId,
      title: "Untitled whiteboard",
      kind: "design",
      frameType: "whiteboard",
      frameTypeSlug: officialWhiteboardType.slug,
      updatedAt: 30_000,
    }),
  ];
  const createdCalls: unknown[] = [];

  const ctx: FrameRuntimeContext = {
    account: () => ({ id: currentAccount }) as never,
    sessionIdentity: () => sessionIdentity,
    isCurrent: () => true,
    listConversations: async () => conversations,
    async call(method, id, patch) {
      assert.equal(method, "updateConversation");
      return Object.assign(conversations.find(c => c.id === id)!, patch, { updatedAt: clock });
    },
    log: () => {},
  };
  const runtime = createFrameRuntimeHandler({
    now: () => clock,
    createFrame: async (input) => {
      createdCalls.push(input);
      return { slug: whiteboardId };
    },
  });

  // 1. Contract 0.2.99 endpoint
  const contractRes = await invokeRoute(
    runtime,
    ctx,
    "GET",
    "/api/frame/runtime/contracts/0.2.99",
  );
  assert.equal(contractRes.handled, true);
  assert.equal(contractRes.status, 200);
  assert.equal(contractRes.json.version, "0.2.99");
  assert.ok(contractRes.json.capabilities.includes("desktop"));
  assert.ok(contractRes.json.capabilities.includes("call"));
  assert.ok(contractRes.json.changes.includes("downloads-save-on-press"));
  assert.ok(contractRes.json.changes.includes("user-profile-access"));

  // 2. Types list includes Design, Slides, and Whiteboard
  const typesRes = await invokeRoute(
    runtime,
    ctx,
    "GET",
    `/api/frame/types?org=${org}`,
  );
  assert.equal(typesRes.status, 200);
  assert.deepEqual(
    typesRes.json.types.map((t: { title: string }) => t.title),
    ["Design", "Slides", "Whiteboard"],
  );
  assert.equal(typesRes.json.types[2].beta, true);
  assert.equal(typesRes.json.types[2].opens_full_page, true);

  // 3. Create Whiteboard via POST /api/frame/types/<whiteboard-slug>/create
  const createWb = await invokeRoute(
    runtime,
    ctx,
    "POST",
    `/api/frame/types/${officialWhiteboardType.slug}/create?org=${org}`,
    { title: "System Diagram", target_type_version: null },
  );
  assert.equal(createWb.status, 200);
  assert.deepEqual(createWb.json, { slug: whiteboardId });
  assert.equal((createdCalls[0] as { kind: string }).kind, "whiteboard");

  // 4. GET /api/frame/artifacts strictly filters by ids and type
  const byIdRes = await invokeRoute(
    runtime,
    ctx,
    "GET",
    `/api/frame/artifacts?ids=${whiteboardId}&rel=all&org=${org}`,
  );
  assert.equal(byIdRes.status, 200);
  assert.equal(byIdRes.json.artifacts.length, 1);
  assert.equal(byIdRes.json.artifacts[0].slug, whiteboardId);
  assert.equal(byIdRes.json.artifacts[0].type_slug, officialWhiteboardType.slug);

  const bySlidesType = await invokeRoute(
    runtime,
    ctx,
    "GET",
    `/api/frame/frames?org=${org}&limit=50&type=${officialSlidesType.slug}`,
  );
  assert.equal(bySlidesType.status, 200);
  assert.equal(bySlidesType.json.frames.length, 1);
  assert.equal(bySlidesType.json.frames[0].slug, slidesId);

  // 5. Nonce prepare -> commit -> replay rejected (409)
  const nonce = "nonce-desktop-install-001";
  const prep = await invokeRoute(
    runtime,
    ctx,
    "POST",
    `/api/frame/nonce/prepare?org=${org}`,
    { nonce, kind: "desktop_install", artifact_id: whiteboardId },
  );
  assert.equal(prep.status, 200);
  assert.equal(prep.json.ok, true);

  const commit = await invokeRoute(
    runtime,
    ctx,
    "POST",
    `/api/frame/nonce/commit?org=${org}`,
    { nonce, kind: "desktop_install" },
  );
  assert.equal(commit.status, 200);
  assert.equal(commit.json.status, "committed");

  const replay = await invokeRoute(
    runtime,
    ctx,
    "POST",
    `/api/frame/nonce/commit?org=${org}`,
    { nonce, kind: "desktop_install" },
  );
  assert.equal(replay.status, 409);

  // 6. Permissions, compartment-claim, read-token, retitle, share-key rotate, sync, track
  const permRes = await invokeRoute(
    runtime,
    ctx,
    "GET",
    `/api/frame/perm/${whiteboardId}?org=${org}`,
  );
  assert.equal(permRes.status, 200);
  assert.equal(permRes.json.audience, "owner");
  assert.equal(permRes.json.read_mode, "private");

  const claimRes = await invokeRoute(
    runtime,
    ctx,
    "POST",
    `/api/frame/compartment-claim/${whiteboardId}?org=${org}`,
    {},
  );
  assert.equal(claimRes.status, 200);
  assert.equal(claimRes.json.claimed, true);

  const tokenRes = await invokeRoute(
    runtime,
    ctx,
    "GET",
    `/api/frame/read-token/${whiteboardId}?org=${org}`,
  );
  assert.equal(tokenRes.status, 200);
  assert.ok(typeof tokenRes.json.token === "string" && tokenRes.json.token.length >= 16);

  const retitleRes = await invokeRoute(
    runtime,
    ctx,
    "POST",
    `/api/frame/retitle/${whiteboardId}?org=${org}`,
    { title: "Architecture Board", if_unnamed: true },
  );
  assert.equal(retitleRes.status, 200);
  assert.equal(retitleRes.json.title, "Architecture Board");
  assert.equal(retitleRes.json.replaced_title, "Untitled whiteboard");
  assert.equal(retitleRes.json.replaced_title_origin, "rename");

  const skipRetitle = await invokeRoute(
    runtime,
    ctx,
    "POST",
    `/api/frame/retitle/${whiteboardId}?org=${org}`,
    { title: "Should Not Replace", if_unnamed: true },
  );
  assert.equal(skipRetitle.status, 200);
  assert.equal(skipRetitle.json.skipped, "already_named");

  const rotateRes = await invokeRoute(
    runtime,
    ctx,
    "POST",
    `/api/frame/share-key/${whiteboardId}/rotate?org=${org}`,
    {},
  );
  assert.equal(rotateRes.status, 200);
  assert.equal(rotateRes.json.rotated, true);

  const syncRes = await invokeRoute(
    runtime,
    ctx,
    "POST",
    `/api/frame/sync?org=${org}`,
    { artifact_id: whiteboardId, contract_version: "0.2.99", broker_gen: 2 },
  );
  assert.equal(syncRes.status, 200);
  assert.equal(syncRes.json.contract_version, "0.2.99");
  assert.equal(syncRes.json.broker_gen, 2);

  const trackRes = await invokeRoute(
    runtime,
    ctx,
    "POST",
    `/api/frame/track?org=${org}`,
    { event_name: "gallery_opened" },
  );
  assert.equal(trackRes.status, 200);
  assert.deepEqual(trackRes.json, { ok: true });

  // Account switch resets ephemeral nonces
  await invokeRoute(runtime, ctx, "POST", `/api/frame/nonce/prepare?org=${org}`, {
    nonce: "nonce-before-switch",
    kind: "downloads_save",
  });
  currentAccount = "frame-user-2";
  sessionIdentity = { seq: 2 };
  const afterSwitch = await invokeRoute(
    runtime,
    ctx,
    "POST",
    `/api/frame/nonce/commit?org=${organizationUuid("frame-user-2")}`,
    { nonce: "nonce-before-switch", kind: "downloads_save" },
  );
  assert.equal(afterSwitch.status, 404);

  // Verify default exported entrypoint works directly
  const resident = await invokeRoute(
    handleFrameRuntimeRequest,
    ctx,
    "GET",
    `/api/frame/resident?org=${organizationUuid("frame-user-2")}`,
  );
  assert.equal(resident.handled, true);
  assert.equal(resident.status, 200);
  assert.equal(resident.json.contract_version, "0.2.99");
});

test("registerDesignSystemsNative implements full DesignSystems.* EIPC contract with safe folder scanning", async (t) => {
  const root = tmpRoot(t);
  const stateDir = path.join(root, "account-state");
  const sampleFolder = path.join(root, "BrandKit");
  const outsideFile = path.join(root, "secret.css");
  fs.mkdirSync(path.join(sampleFolder, "node_modules", "pkg"), {
    recursive: true,
  });
  fs.writeFileSync(outsideFile, "body { color: red; }", "utf8");
  fs.writeFileSync(
    path.join(sampleFolder, "tokens.css"),
    ":root { --brand: #ff5500; }",
    "utf8",
  );
  fs.writeFileSync(
    path.join(sampleFolder, "Button.tsx"),
    "export const Button = () => null;",
    "utf8",
  );
  fs.writeFileSync(
    path.join(sampleFolder, "node_modules", "pkg", "index.css"),
    "body {}",
    "utf8",
  );
  fs.writeFileSync(
    path.join(sampleFolder, "logo.png"),
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x00, 0x01]),
  );
  fs.symlinkSync(outsideFile, path.join(sampleFolder, "escape.css"));

  const handlers = new Map<string, NativeHandler>();
  let changedEvents = 0;
  let defaultSelected: string | null | undefined;
  let folderToPick: string | undefined = sampleFolder;
  const sessionIdentity = { s: 1 };

  const host = {
    origin: "http://127.0.0.1:43210",
    ctx: {
      root,
      readOnly: false,
      account: () => ({ id: owner }),
      sessionIdentity: () => sessionIdentity,
      isCurrent: () => true,
      stateDirectory: () => stateDir,
      settings: () => ({ designSystem: "" }),
    },
    on(op: string, handler: NativeHandler) {
      handlers.set(op, handler);
      return host;
    },
    emit(domain: string, event: string) {
      if (domain === "DesignSystems" && event === "changed") changedEvents++;
    },
  } as unknown as NativeHost;

  const dispose = registerDesignSystemsNative(host, {
    pickFolder: async () => folderToPick,
    onDefaultChange: (id) => {
      defaultSelected = id;
    },
  });

  const call = <T = unknown>(op: string, ...args: unknown[]) =>
    handlers.get(op)!(...args) as T | Promise<T>;

  // Initially empty and ready
  assert.deepEqual(await call<DesignSystemsSnapshot>("DesignSystems.get"), {
    availability: "ready",
    items: [],
  });

  // Add from folder skips node_modules, png, and symlink escapes
  const added = await call<DesignSystemAddResult>(
    "DesignSystems.addFromFolder",
    null,
  );
  assert.equal(added.ending, "added");
  assert.equal(typeof added.id, "string");
  assert.equal(added.id!.length, 36);
  assert.ok(added.leftOut);
  assert.ok(added.leftOut.nameOrPlace >= 2); // node_modules + escape.css symlink
  assert.ok(added.leftOut.kind >= 1); // logo.png
  assert.equal(changedEvents, 1);

  // Set default & org default off & session pick
  assert.equal(await call<boolean>("DesignSystems.setDefault", added.id), true);
  assert.equal(defaultSelected, added.id);
  assert.equal(await call<boolean>("DesignSystems.setOrgDefaultOff", true), true);
  assert.equal(
    await call<boolean>("DesignSystems.setPick", "session-abc", [added.id]),
    true,
  );

  const snapshot = await call<DesignSystemsSnapshot>("DesignSystems.get");
  assert.equal(snapshot.availability, "ready");
  assert.equal(snapshot.items.length, 1);
  assert.equal(snapshot.items[0].id, added.id);
  assert.equal(snapshot.items[0].title, "BrandKit");
  assert.equal(snapshot.items[0].isDefault, true);
  assert.equal(snapshot.items[0].isOrgDefaultOff, true);
  assert.equal(snapshot.items[0].source, "person");

  // Cancelled picker returns ending: "cancelled"
  folderToPick = undefined;
  assert.deepEqual(
    await call<DesignSystemAddResult>("DesignSystems.addFromFolder", null),
    {
      ending: "cancelled",
    },
  );

  // Unknown ID rejected cleanly
  assert.deepEqual(
    await call<DesignSystemAddResult>(
      "DesignSystems.addFromFolder",
      "00000000-0000-4000-8000-000000000099",
    ),
    { ending: "refused", reason: "no_longer_listed" },
  );

  // Remove clears default and emits changed
  assert.equal(await call<boolean>("DesignSystems.remove", added.id), true);
  assert.equal(defaultSelected, null);
  assert.deepEqual(await call<DesignSystemsSnapshot>("DesignSystems.get"), {
    availability: "ready",
    items: [],
  });
  dispose();
});

test("createRunnerOfficialAdapter routes Frame 0.2.99 contracts, Whiteboard, and Slides creation end-to-end", async (t) => {
  const root = tmpRoot(t);
  const stateDir = path.join(root, "state");
  fs.mkdirSync(stateDir, { recursive: true });
  const conversations: Conversation[] = [];
  const sessionIdentity = { runner: 1 };

  const adapter = createRunnerOfficialAdapter(
    {
      account: () => ({ id: owner, name: "Runner User", email: "r@example.invalid" }),
      settings: () => ({ providers: [], activeProviderId: "" }) as never,
      sessionIdentity: () => sessionIdentity,
      stateDirectory: () => stateDir,
      onEvent: () => () => {},
      appVersion: "test",
      log: () => {},
      frameArtifacts: {
        create: async (input) => {
          const slug =
            input.kind === "whiteboard"
              ? whiteboardId
              : input.kind === "slides"
                ? slidesId
                : designId;
          conversations.unshift(
            makeConversation({
              id: input.requestId,
              artifactId: slug,
              title: input.title,
              kind: input.kind === "slides" ? "slides" : "design",
              frameType:
                input.kind === "whiteboard" || input.kind === "slides"
                  ? input.kind
                  : "design",
              frameTypeSlug: input.typeSlug,
              updatedAt: Date.now(),
            }),
          );
          return { slug };
        },
      },
    },
    async (method) => {
      if (method === "snapshot") return { conversations, projects: [] };
      return null;
    },
    path.resolve("build/official-ui"),
    { modes: ["chat"] },
    { allowTextActions: true },
  );

  // 1. Frame 0.2.99 contract query via runner adapter
  const contract = await adapter({
    method: "GET",
    path: "/api/frame/runtime/contracts/0.2.99",
  });
  assert.equal(contract.status, 200);
  const contractJson = JSON.parse(Buffer.from(contract.body).toString("utf8"));
  assert.equal(contractJson.version, "0.2.99");
  assert.ok(contractJson.capabilities.includes("desktop"));
  assert.ok(contractJson.capabilities.includes("call"));

  // 2. Create Whiteboard via runner adapter
  const wbCreate = await adapter({
    method: "POST",
    path: `/api/frame/types/${officialWhiteboardType.slug}/create?org=${org}`,
    contentType: "application/json",
    body: Buffer.from(
      JSON.stringify({ title: "Runner Whiteboard", target_type_version: null }),
    ),
  });
  assert.equal(wbCreate.status, 200);
  assert.deepEqual(JSON.parse(Buffer.from(wbCreate.body).toString("utf8")), {
    slug: whiteboardId,
  });

  // 3. Create Slides via runner adapter
  const slidesCreate = await adapter({
    method: "POST",
    path: `/api/frame/types/${officialSlidesType.slug}/create?org=${org}`,
    contentType: "application/json",
    body: Buffer.from(
      JSON.stringify({ title: "Runner Deck", target_type_version: null }),
    ),
  });
  assert.equal(slidesCreate.status, 200);
  assert.deepEqual(JSON.parse(Buffer.from(slidesCreate.body).toString("utf8")), {
    slug: slidesId,
  });

  // 4. List both Whiteboard and Slides via GET /api/frame/frames & GET /api/frame/artifacts
  const framesRes = await adapter({
    method: "GET",
    path: `/api/frame/frames?org=${org}&limit=20`,
  });
  assert.equal(framesRes.status, 200);
  const framesJson = JSON.parse(Buffer.from(framesRes.body).toString("utf8"));
  assert.equal(framesJson.frames.length, 2);
  assert.deepEqual(
    framesJson.frames.map((f: { type_title: string }) => f.type_title).sort(),
    ["Slides", "Whiteboard"],
  );

  const artifactsRes = await adapter({
    method: "GET",
    path: `/api/frame/artifacts?ids=${whiteboardId}&rel=all&org=${org}`,
  });
  assert.equal(artifactsRes.status, 200);
  const artifactsJson = JSON.parse(
    Buffer.from(artifactsRes.body).toString("utf8"),
  );
  assert.equal(artifactsJson.artifacts.length, 1);
  assert.equal(artifactsJson.artifacts[0].title, "Runner Whiteboard");
});
