import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { hostAuthenticatedExpression } from "./official-ui-host-auth.mjs";

export const hostFeedbackOutcomeRevision = "claudex-feedback-outcome-v5-official-18";

const modalChunk = "c4b740774-BicLnPve.js";
const transportChunk = "c3034068b-DmD0rRJV.js";
const entryChunk = "shared-27-CqODibFK.js";
const mountChunk = "index-D4cbgaZ8.js";
const footerChunk = "shared-46-COUEDbjK.js";

export const hostFeedbackOutcomeInputHashes = {
  [modalChunk]:
    "dd7832bc69bb26ca90750c1bac726560c5d865f535752a34a80c41a920d99e93",
  [transportChunk]:
    "4746238e7433a87ee2e88cd3ecf6b9e28f035932ce0a063bdb8883ac17174172",
  [entryChunk]:
    "4694cafc465e47adcbb289b600cbe7a8e757f80f16bb4f2ed6c114b223382ed7",
  [mountChunk]:
    "996b1dc867eaf4c0ee00c5dcf1dd26fdc727f95e36ddfd42949140e100484c21",
  [footerChunk]:
    "527ab3ba957c03af4afe8395e49b094758100e046904ca9cac42173f15c81153",
};

export const hostFeedbackOutcomeOriginalHashes = {
  ...hostFeedbackOutcomeInputHashes,
};

export const hostFeedbackOutcomeHelper = `function __claudexFeedbackUnknown(result) {
 return result?.claudexProductFeedback === true && result?.deliveryState === "unknown" && !result?.feedbackId;
}
function __claudexFeedbackUnknownText(intl) {
 return intl.formatMessage({id:"claudex.feedback.delivery-unknown",defaultMessage:/^zh(?:-|$)/i.test(intl.locale ?? "") ? "无法确认反馈是否已发送，请勿重复提交。" : "Couldn’t confirm whether your feedback was sent. Please don’t submit it again."});
}
`;

export const hostFeedbackNotice = `function __claudexFeedbackNotice(intl) {
  return /^zh(?:-|$)/i.test(intl.locale ?? "")
    ? "仅将你填写的反馈和应用版本发送给管理员。"
    : "Only your feedback text and app version will be sent to the administrator.";
}
`;

export const hostWebFeedbackBridge = `function __claudexWebFeedbackBridge() {
  const bridge = globalThis.__claudexProductFeedback;
  if (bridge?.version === 1 && typeof bridge.submit === "function" && typeof bridge.submitCode === "function")
    return bridge;
}
`;

const hostProductFeedbackCapability =
  hostWebFeedbackBridge +
  `function __claudexCanSendProductFeedback(e, native) {
  return (${hostAuthenticatedExpression}) &&
    (typeof native?.submitFeedback === "function" || !!__claudexWebFeedbackBridge());
}
`;

const roleSpecs = {
  transport: {
    label: "host-feedback-outcome/transport",
    includes: [
      "claudeai.coworkFeedbackRefusedOrg.v2",
      "sendByWebWithoutCoworkToken===!0",
      "/claude_cli_feedback/bundle",
    ],
  },
  entry: {
    label: "host-feedback-outcome/entry",
    includes: [
      'function $D(){return pn("cowork_feedback_bundle")}',
      'function eO(){let e=pn("cowork_feedback_web_submit")',
      "function tO(){let e=$D(),t=eO();return e&&t}",
    ],
  },
  mount: {
    label: "host-feedback-outcome/mount",
    includes: [
      'function hDn(){let $=J9(5),e=ka(),{orgAvailable:t}=OA(),n=rl("cowork_feedback_bundle"),r=rl("cowork_feedback_web_submit")',
    ],
  },
  footer: {
    label: "host-feedback-outcome/footer",
    includes: [
      "p=kt(),m=yo(),h=rs(),g=ba(),_=ug(),v=OU()",
      'M=p&&m==="cowork"&&_&&!v',
    ],
  },
  modal: {
    label: "host-feedback-outcome/modal",
    includes: [
      'id:"Tuu08EHZLE"',
      'id:"QxjZcaGQYm"',
      "ae?.getSystemInfo?.()",
      "includeTranscript:!!r",
    ],
  },
};

const accountExpr = hostAuthenticatedExpression.replace(/\be\b/g, "account");

export const hostFeedbackOutcomeRules = [
  {
    file: transportChunk,
    role: "transport",
    name: "memoize-original-hook-with-host-account",
    before: "import{Dm as J9,Rm as N4}from",
    after: "import{Dm as J9,Rm as N4,zm as N5}from",
  },
  {
    file: transportChunk,
    role: "transport",
    name: "submit-product-feedback-in-original-hook",
    before:
      'function T(e,n){let $=J9(5),i=r(),o=a().activeOrganization?.uuid,s=n?.sendByWebWithoutCoworkToken===!0;return N4($,0,o,e,i,s,async n=>{if(u())return g;let r=h(i),a=!1,c=()=>w((e,t)=>r(e,t).catch(e=>{throw a=m(e),e}),o,n,e),l=!!t?.submitFeedback,d=await(t?.submitFeedback?t.submitFeedback(n):c());return s&&l&&d?.failureReason==="auth_error"&&n.includeLogs===!1&&n.includeTranscript!==!0&&(d=await c()),a||!d?.feedbackId&&u()?g:(S(o,d),d)})}',
    after: `function T(e,n){let $=J9(6),i=r(),{account,activeOrganization:org}=a(),o=org?.uuid,host=${accountExpr},s=n?.sendByWebWithoutCoworkToken===!0;return N5($,0,o,e,i,s,host,async n=>{if(host){const bridge=__claudexWebFeedbackBridge();if(!bridge&&typeof t?.submitFeedback!=="function")return{failureReason:"unavailable",statusCode:503};if(n.includeLogs||n.includeTranscript)return{failureReason:"attachments_unavailable",statusCode:400};try{return await(bridge?bridge.submit(n):t.submitFeedback(n))}catch{return{claudexProductFeedback:!0,deliveryState:"unknown",failureReason:"unconfirmed"}}}if(u())return g;let r=h(i),a=!1,c=()=>w((e,t)=>r(e,t).catch(e=>{throw a=m(e),e}),o,n,e),l=!!t?.submitFeedback,d=await(t?.submitFeedback?t.submitFeedback(n):c());return s&&l&&d?.failureReason==="auth_error"&&n.includeLogs===!1&&n.includeTranscript!==!0&&(d=await c()),a||!d?.feedbackId&&u()?g:(S(o,d),d)})}`,
  },
  {
    file: entryChunk,
    role: "entry",
    name: "open-original-feedback-on-authenticated-host",
    before:
      'function $D(){return pn("cowork_feedback_bundle")}function eO(){let e=pn("cowork_feedback_web_submit"),{orgAvailable:t}=Kc();return!Ki()&&(!!ut?.submitFeedback||t&&e)}function tO(){let e=$D(),t=eO();return e&&t}',
    after:
      'function $D(allowHost=!0){const flag=pn("cowork_feedback_bundle"),host=__claudexCanSendProductFeedback(xn()?.account,ut);return(allowHost&&host)||flag}function eO(allowHost=!0){let e=pn("cowork_feedback_web_submit"),{orgAvailable:t}=Kc(),host=__claudexCanSendProductFeedback(xn()?.account,ut);return!Ki()&&((allowHost&&host)||!!ut?.submitFeedback||t&&e)}function tO({allowHost=!0}={}){let e=$D(allowHost),t=eO(allowHost);return e&&t}',
  },
  {
    file: footerChunk,
    role: "footer",
    name: "offer-host-footer-feedback-on-cowork-routes",
    before: "p=kt(),m=yo(),h=rs(),g=ba(),_=ug(),v=OU();",
    after: 'p=kt(),m=yo(),h=rs(),g=ba(),_=ug({allowHost:m==="cowork"}),v=OU();',
  },
  {
    file: mountChunk,
    role: "mount",
    name: "mount-original-feedback-on-authenticated-host",
    before:
      'function hDn(){let $=J9(5),e=ka(),{orgAvailable:t}=OA(),n=rl("cowork_feedback_bundle"),r=rl("cowork_feedback_web_submit");return N4($,0,n,r,e,t,0)||($[4]=n&&(e||t&&r)?N(fDn,{}):null)}',
    after:
      'function hDn(){let $=J9(2),e=ka(),{orgAvailable:t}=OA(),n=rl("cowork_feedback_bundle"),r=rl("cowork_feedback_web_submit"),host=__claudexCanSendProductFeedback(vl()?.account,Woe),available=host||(n&&(e||t&&r));return N1($,0,available,0)||($[1]=available?N(fDn,{}):null)}',
  },
  {
    file: modalChunk,
    role: "modal",
    name: "account-bound-host-form",
    before: "function O(l){let $=J9(221),{generation:g,coworkSessions:b}=l,be=d(),",
    after:
      "function O(l){const __hostTextFeedback=__claudexCanSendProductFeedback(__claudexFeedbackAccount()?.account,ae);let $=J9(221),{generation:g,coworkSessions:b}=l,be=d(),",
  },
  {
    file: modalChunk,
    role: "modal",
    name: "omit-host-session-association",
    before: "{0:q,1:Ut}=a(()=>k&&Ht.has(k)?k:null),",
    after:
      "{0:__selectedTask,1:Ut}=a(()=>k&&Ht.has(k)?k:null),q=__hostTextFeedback?null:__selectedTask,",
  },
  {
    file: modalChunk,
    role: "modal",
    name: "omit-host-task-list",
    before: "zt=Rt||Lt,",
    after: "zt=!__hostTextFeedback&&(Rt||Lt),",
  },
  {
    file: modalChunk,
    role: "modal",
    name: "omit-host-system-info",
    before: "ae?.getSystemInfo?.().then(e=>_t(e??null))",
    after: "!__hostTextFeedback&&ae?.getSystemInfo?.().then(e=>_t(e??null))",
  },
  {
    file: modalChunk,
    role: "modal",
    name: "omit-host-bundle",
    before: "r=e&&I&&q?q:void 0,",
    after: "r=!__hostTextFeedback&&e&&I&&q?q:void 0,",
  },
  {
    file: modalChunk,
    role: "modal",
    name: "submit-authored-fields",
    before:
      "sessionId:r,model:J?.model,includeLogs:e,includeTranscript:!!r,source:O",
    after:
      "...(__hostTextFeedback?{}:{sessionId:r,model:J?.model,includeLogs:e,includeTranscript:!!r,source:O})",
  },
  {
    file: modalChunk,
    role: "modal",
    name: "describe-text-only-consent-in-form",
    before: "bn=G2($,177,n(r,c(ee,ae,ce,le)))",
    after: "bn=G2($,177,n(r,c(ee,ae,ce,__hostTextFeedback?null:le)))",
  },
  {
    file: modalChunk,
    role: "modal",
    name: "show-consent-before-submitting-any-category",
    before: 'wn=G2($,184,s("div","flex flex-col gap-lg",c(yn,bn,Cn)))',
    after:
      'wn=__hostTextFeedback&&G&&!R&&(W==="details"||(!H&&!!j&&!!N&&!Ne(N)))?s("div","flex flex-col gap-lg",c(yn,bn,o("p",{className:"text-footnote text-secondary",children:__claudexFeedbackNotice(w)}),Cn)):G2($,184,s("div","flex flex-col gap-lg",c(yn,bn,Cn)))',
  },
  {
    file: modalChunk,
    role: "modal",
    name: "original-modal-unknown-inline",
    before: "else if(u?.unavailableReason)l(u.unavailableReason);",
    after:
      "else if(__claudexFeedbackUnknown(u))l(__claudexFeedbackUnknownText(d));else if(u?.unavailableReason)l(u.unavailableReason);",
  },
];

const sha = (value) => createHash("sha256").update(value).digest("hex");

function matchesSpec(source, spec) {
  return spec.includes.every((needle) => source.includes(needle));
}

function replaceOnce(source, before, after, name) {
  const at = source.indexOf(before);
  if (at < 0 || source.indexOf(before, at + 1) >= 0) {
    throw Error("Pinned feedback outcome anchor mismatch: " + name);
  }
  return source.slice(0, at) + after + source.slice(at + before.length);
}

function toChunkIndex(dirOrIndex) {
  if (typeof dirOrIndex === "string") {
    const dir = fs.realpathSync(dirOrIndex);
    if (dir.split(path.sep).includes(".restore")) {
      throw Error("Recovered sources are immutable");
    }
    const files = fs.readdirSync(dir).filter((f) => f.endsWith(".js")).sort();
    const map = new Map();
    for (const file of files) {
      const full = path.join(dir, file);
      if (fs.lstatSync(full).isSymbolicLink()) continue;
      map.set(file, fs.readFileSync(full, "utf8"));
    }
    return {
      dir,
      fromDisk: true,
      files,
      map,
      get: (f) => map.get(f),
      has: (f) => map.has(f),
      set: (f, src) => {
        if (!map.has(f)) files.push(f);
        map.set(f, src);
      },
      entries: () => map.entries(),
    };
  }
  if (dirOrIndex instanceof Map) {
    const files = [...dirOrIndex.keys()].filter((f) => f.endsWith(".js")).sort();
    return {
      dir: null,
      fromDisk: false,
      files,
      map: dirOrIndex,
      get: (f) => dirOrIndex.get(f),
      has: (f) => dirOrIndex.has(f),
      set: (f, src) => {
        if (!dirOrIndex.has(f)) files.push(f);
        dirOrIndex.set(f, src);
      },
      entries: () => dirOrIndex.entries(),
    };
  }
  if (
    dirOrIndex &&
    typeof dirOrIndex.entries === "function" &&
    typeof dirOrIndex.set === "function"
  ) {
    return { ...dirOrIndex, fromDisk: false };
  }
  throw Error("Expected a chunk directory path, Map, or ChunkIndex.");
}

function findUniqueChunk(index, spec) {
  const hits = [];
  for (const [file, source] of index.entries()) {
    if (matchesSpec(source, spec)) hits.push({ file, source });
  }
  if (hits.length !== 1) {
    throw Error(
      `Semantic chunk resolution failed for "${spec.label}": expected 1 match, got ${hits.length}`,
    );
  }
  return hits[0];
}

function detectRole(file, source) {
  for (const [role, spec] of Object.entries(roleSpecs)) {
    if (matchesSpec(source, spec)) return role;
  }
  const base = path.basename(file);
  if (base === modalChunk) return "modal";
  if (base === transportChunk) return "transport";
  if (base === entryChunk) return "entry";
  if (base === mountChunk) return "mount";
  if (base === footerChunk) return "footer";
  return null;
}

const roleHelpers = {
  modal: hostFeedbackOutcomeHelper + hostFeedbackNotice + hostProductFeedbackCapability,
  transport: hostWebFeedbackBridge,
  entry: hostProductFeedbackCapability,
  mount: hostProductFeedbackCapability,
};

export function deriveOfficialUiHostFeedbackOutcomeModule(file, source, ctx = {}) {
  if (typeof source !== "string") return source;
  const role = ctx.role ?? detectRole(file, source);
  if (!role) return source;
  let output = source;
  let prefix = roleHelpers[role] ?? "";
  if (role === "modal") {
    const accountModule = ctx.accountChunk ?? "shared-0-Bs78JH-j.js";
    const accountExport = ctx.accountExport ?? "Eh";
    prefix =
      `import { ${accountExport} as __claudexFeedbackAccount } from "./${accountModule}";\n` +
      prefix;
  }
  for (const rule of hostFeedbackOutcomeRules.filter((r) => r.role === role)) {
    output = replaceOnce(output, rule.before, rule.after, rule.name);
  }
  return prefix + output;
}

export function applyOfficialUiHostFeedbackOutcome(dirOrIndex) {
  const index = toChunkIndex(dirOrIndex);
  const resolved = {};
  for (const [role, spec] of Object.entries(roleSpecs)) {
    resolved[role] = findUniqueChunk(index, spec);
  }
  // Resolve the shared-0 account chunk & export dynamically from transport's import.
  const accountImport = /import\{[^}]*\b([A-Za-z0-9_$]+)\s+as\s+a\b[^}]*\}from"\.\/([^"]+)"/.exec(
    resolved.transport.source,
  );
  const ctx = {
    accountChunk: accountImport?.[2] ?? "shared-0-Bs78JH-j.js",
    accountExport: accountImport?.[1] ?? "Eh",
  };
  const rows = Object.entries(resolved).map(([role, { file, source }]) => {
    if (index.fromDisk) {
      const location = path.join(index.dir, file);
      if (fs.lstatSync(location).isSymbolicLink()) {
        throw Error("Feedback outcome symlink rejected");
      }
    }
    return {
      role,
      file,
      input: source,
      output: deriveOfficialUiHostFeedbackOutcomeModule(file, source, {
        ...ctx,
        role,
      }),
    };
  });
  for (const row of rows) {
    index.set(row.file, row.output);
    if (index.fromDisk) {
      fs.writeFileSync(path.join(index.dir, row.file), row.output);
    }
  }
  return {
    revision: hostFeedbackOutcomeRevision,
    modules: rows.map((row) => ({
      file: row.file,
      originalSha256: hostFeedbackOutcomeOriginalHashes[row.file] ?? sha(row.input),
      inputSha256: sha(row.input),
      outputSha256: sha(row.output),
      rules: hostFeedbackOutcomeRules
        .filter((r) => r.role === row.role)
        .map((r) => r.name),
    })),
  };
}
