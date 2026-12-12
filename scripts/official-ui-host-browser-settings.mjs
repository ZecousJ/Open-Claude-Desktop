import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";

const settings = "c71860c77-BwYTVu8S.js";
export const hostBrowserSettingsRevision = "claudex-browser-settings-v5-18";
export const hostBrowserSettingsInputHashes = {
  [settings]: "9e4e21ccb81603c1959c13f1ed35191b153f89df5fd07a851f70bc18046d87d9",
};
export const hostBrowserSettingsOriginalHashes = {
  [settings]: "9e4e21ccb81603c1959c13f1ed35191b153f89df5fd07a851f70bc18046d87d9",
};

const claudexChromeExtensionHelper = `function ClaudexChromeExtension({status}){const[error,setError]=s("");const[pending,setPending]=s(!1);async function run(key,value){setError("");setPending(!0);try{await L.setPreference(key,value)}catch(e){setError(e instanceof Error?e.message:"Chrome extension setup failed.")}finally{setPending(!1)}}return t("div",{"data-testid":"claudex-chrome-extension",children:[l(Fe,{label:"Claudex Chrome extension",description:"Enable this computer\\u2019s Chrome connection, then load the Claudex extension in Chrome.",control:ids=>l(ee,{"aria-labelledby":ids.labelId,"aria-describedby":ids.descriptionId,checked:status.enabled,disabled:pending,onCheckedChange:enabled=>void run("claudexChromeExtensionEnabled",enabled)})}),l("p",{className:"text-sm text-text-300",children:status.enabled?(status.connected?"Extension connected.":"Extension host enabled; no extension connected."):"Extension host disabled."}),l("p",{className:"text-sm text-text-300",children:"In Chrome, open Extensions, turn on Developer mode, choose Load unpacked, and select this folder:"}),l("p",{className:"text-sm break-all select-text",children:status.bundlePath}),l("button",{type:"button",className:"text-sm underline",disabled:pending,onClick:()=>void run("claudexChromeExtensionReveal",!0),children:"Show extension folder"}),error?l("p",{role:"alert",className:"text-sm text-red-500",children:error}):null]})}`;

export const hostBrowserSettingsRules = [
  {
    name: "claudex-chrome-extension-control",
    before: "function Qc(e){",
    after: claudexChromeExtensionHelper + "function Qc(e){",
  },
  {
    name: "built-in-browser-approval-and-copy",
    before:
      'o=Se("cowork_chrome_automode_default_main"),s,c;$[2]===J8?(s=l(J,{defaultMessage:"Browser use",id:"j2hlcpE79k"}),c=l(J,{defaultMessage:"Not available in ',
    after:
      'builtIn=n.claudexBuiltInBrowserSettings===!0,o=Se("cowork_chrome_automode_default_main")&&!builtIn,s,c;$[2]===J8?(s=l(J,{defaultMessage:"Browser use",id:"j2hlcpE79k"}),c=l(J,{defaultMessage:"Not available in ',
  },
  {
    name: "browser-approval-row-and-chrome-inventory",
    pattern:
      /let u=N3\(\$,4,i,o,a,0\)\|\|\(\$\[7\]=!o&&l\(Fe,\{label:l\(J,\{defaultMessage:"Allow all browser actions",id:"fVIi0h0uIb"\}\),description:l\(J,\{defaultMessage:"(?:Claude|Claudex) will browse and interact with any website in Chrome without asking\. Applies to new sessions\. This setting can put your data at risk\. <link>Learn more<\/link>",id:"0Jh6jsTpeC",values:\{link:\$c\}\}\),control:e=>l\(ee,\{"aria-labelledby":e\.labelId,checked:i,onCheckedChange:a\}\)\}\)\),d=N0\(\$,8,0\)\|\|\(\$\[8\]=l\(Zc,\{\}\)\);return G2\(\$,9,t\(Le,\{title:s,description:c,children:p\(u,d,r\)\}\)\)/g,
    replacement:
      'let u=!o&&l(Fe,{label:l(J,{defaultMessage:"Allow all browser actions",id:"fVIi0h0uIb"}),description:builtIn?l(J,{defaultMessage:"Let Claudex browse in its built-in browser without asking on each site. Applies to new sessions. Your organization\\u2019s browser policy still applies.",id:"claudexBuiltInBrowserApproval"}):l(J,{defaultMessage:"Claudex will browse and interact with any website in Chrome without asking. Applies to new sessions. This setting can put your data at risk. <link>Learn more</link>",id:"0Jh6jsTpeC",values:{link:$c}}),control:e=>l(ee,{"aria-labelledby":e.labelId,checked:i,onCheckedChange:a})}),d=builtIn?null:l(Zc,{});return t(Le,{title:s,description:c,children:p(u,d,n.claudexChromeExtension?l(ClaudexChromeExtension,{status:n.claudexChromeExtension}):null,r)})',
  },
  {
    name: "show-supported-browser-approval",
    before: "ve&&B&&ye&&b?l(Qc,{appPreferences:b,children:be&&l(su,{})}):be&&l(su,{ownGroup:!0})",
    after:
      "b&&(b.claudexBuiltInBrowserSettings||b.claudexChromeExtension||(ve&&B&&ye))?l(Qc,{appPreferences:b,children:be&&l(su,{})}):be&&l(su,{ownGroup:!0})",
  },
  {
    name: "startup-login-write-readback",
    before: "await pe?.setStartupOnLoginEnabled?.(e).catch(Uc),c&&await l()",
    after: "await pe?.setStartupOnLoginEnabled?.(e).catch(Uc),await l()",
  },
  {
    name: "reference-settings-row-outside-shadowed-scope",
    before: "function uu(){",
    after: "const ClaudexRemotePowerSetting=Fe;const ClaudexRemotePowerSwitch=ee;function uu(){",
  },
  {
    name: "remote-control-power-fallback",
    before: 'let Qe=G2($,123,t(Le,{id:"general-desktop",title:G,children:p(ke,Ae,Fe,Ie,He,Ue,Ge,Ke,Je,K,Ye,Xe,Ze)})),',
    after:
      'let remotePower=b?.claudexRemoteReachabilityPreference===!0?l(ClaudexRemotePowerSetting,{label:l(J,{defaultMessage:"Keep this computer awake for Remote Control",id:"claudexRemoteReachability"}),description:l(J,{defaultMessage:"Keeps this computer from going to sleep on its own. If it does go to sleep, it isn\\u2019t reachable until it wakes up.",id:"claudexRemoteReachabilityDescription"}),control:e=>l(ClaudexRemotePowerSwitch,{"aria-labelledby":e.labelId,"aria-describedby":e.descriptionId,"data-testid":"claudex-remote-reachability",checked:b.remoteControlStayReachable===!0,onCheckedChange:enabled=>{void L?.setPreference?.("remoteControlStayReachable",enabled)?.catch(console.error)}})}):null,Qe=t(Le,{id:"general-desktop",title:G,children:p(ke,Ae,Fe,Ie,He,Ue,remotePower,Ge,Ke,Je,K,Ye,Xe,Ze)}),',
  },
].map((rule) => ({ file: settings, ...rule }));

const hash = (bytes) => createHash("sha256").update(bytes).digest("hex");

export function isHostBrowserSettingsChunk(source) {
  return (
    typeof source === "string" &&
    source.includes('"cowork_chrome_automode_default_main"') &&
    source.includes("isStartupOnLoginEnabled") &&
    source.includes('id:"general-desktop"')
  );
}

export function deriveOfficialUiHostBrowserSettingsModule(name, source) {
  if (!isHostBrowserSettingsChunk(source)) return source;
  let output = source;
  for (const rule of hostBrowserSettingsRules) {
    if (rule.pattern) {
      const matches = [...output.matchAll(rule.pattern)];
      if (matches.length !== 1) {
        throw Error(`Pinned browser settings anchor mismatch (${matches.length}): ${rule.name}`);
      }
      output = output.replace(rule.pattern, rule.replacement);
    } else {
      if (output.split(rule.before).length !== 2) {
        throw Error("Pinned browser settings anchor mismatch: " + rule.name);
      }
      output = output.replace(rule.before, rule.after);
    }
  }
  return output;
}

export function applyOfficialUiHostBrowserSettings(dirOrIndex) {
  if (typeof dirOrIndex === "string") {
    const root = fs.realpathSync(dirOrIndex);
    if (root.split(path.sep).includes(".restore")) {
      throw Error("Recovered sources are immutable");
    }
    const files = fs.readdirSync(root).filter((name) => name.endsWith(".js"));
    const matched = files.filter((name) =>
      isHostBrowserSettingsChunk(fs.readFileSync(path.join(root, name), "utf8")),
    );
    if (matched.length !== 1) {
      throw Error(`Expected unique browser-settings chunk, found ${matched.length}`);
    }
    const filename = path.join(root, matched[0]);
    if (fs.lstatSync(filename).isSymbolicLink()) {
      throw Error("Symlink output rejected");
    }
    const original = fs.readFileSync(filename, "utf8");
    const output = deriveOfficialUiHostBrowserSettingsModule(matched[0], original);
    fs.writeFileSync(filename, output);
    return {
      revision: hostBrowserSettingsRevision,
      modules: [
        {
          file: matched[0],
          originalSha256: hostBrowserSettingsOriginalHashes[matched[0]] ?? hash(original),
          inputSha256: hash(original),
          outputSha256: hash(output),
          rules: hostBrowserSettingsRules.map((rule) => rule.name),
        },
      ],
    };
  }
  const matched = [];
  for (const [name, source] of dirOrIndex.entries()) {
    if (isHostBrowserSettingsChunk(source)) matched.push(name);
  }
  if (matched.length !== 1) {
    throw Error(`Expected unique browser-settings chunk, found ${matched.length}`);
  }
  const original = dirOrIndex.get(matched[0]);
  const output = deriveOfficialUiHostBrowserSettingsModule(matched[0], original);
  dirOrIndex.set(matched[0], output);
  return {
    revision: hostBrowserSettingsRevision,
    modules: [
      {
        file: matched[0],
        originalSha256: hostBrowserSettingsOriginalHashes[matched[0]] ?? hash(original),
        inputSha256: hash(original),
        outputSha256: hash(output),
        rules: hostBrowserSettingsRules.map((rule) => rule.name),
      },
    ],
  };
}
