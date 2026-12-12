import fs from "node:fs";
import path from "node:path";

export const privacyExportAsset = "cd1a8ef40-C7v81fIf.js";
export const privacyExportChinese = {
  "claudex.privacy.export.device": "将本机保存的数据导出为 ZIP。日期范围只影响对话。",
  "claudex.privacy.export.service": "将账号数据下载为 ZIP。日期范围只影响对话。",
  "claudex.privacy.export.saved": "数据已导出。",
  "claudex.privacy.export.failed": "暂时无法导出数据。请重试。",
  "claudex.privacy.export.settings": "设置",
  "claudex.privacy.export.files": "上传的文件",
  "claudex.privacy.export.artifacts": "Artifacts",
};

function replaceUnique(source, before, after, label) {
  const first = source.indexOf(before);
  if (first === -1 || source.indexOf(before, first + before.length) !== -1) {
    throw Error("Pinned privacy export anchor did not match: " + (label ?? before.slice(0, 120)));
  }
  return source.slice(0, first) + after + source.slice(first + before.length);
}

export function isPrivacyExportChunk(source) {
  return (
    typeof source === "string" &&
    source.includes('"claudeai.settings.export_data.submitted"') &&
    source.includes('"export-confirm-button"')
  );
}

export function derivePrivacyExportCopy(source) {
  let next = source;
  next = replaceUnique(
    next,
    "function Q(e,n){",
    "function Q(e,n,hostExport){const[exportState,setExportState]=a({pending:!1});",
    "hook-signature",
  );
  next = replaceUnique(
    next,
    'r.track({event_key:"claudeai.settings.export_data.submitted",',
    'if(hostExport){if(exportState.pending)return;setExportState({pending:!0});void hostExport.save(t).then(saved=>setExportState({pending:!1,saved}),()=>setExportState({pending:!1,failed:!0}));return}r.track({event_key:"claudeai.settings.export_data.submitted",',
    "host-export-submit",
  );
  next = replaceUnique(
    next,
    ",c(B,e,n,F,g,A,T,E,O,f,r,W));",
    ",c(B,e,n,F,g,A,T,E,O,f,r,W,hostExport,exportState.pending));",
    "submit-deps",
  );
  next = replaceUnique(
    next,
    "showIncludeFileContent:f&&!e&&!n,",
    "showIncludeFileContent:f&&!e&&!n&&!hostExport,",
    "hide-file-content-toggle",
  );
  next = replaceUnique(
    next,
    "isPending:G,",
    "isPending:hostExport?exportState.pending:G,exportState,hostExport,",
    "hook-return",
  );
  next = replaceUnique(
    next,
    "m=Q(!!n),",
    "hostExport=n?void 0:window.__claudexAccountExport,m=Q(!!n,void 0,hostExport),",
    "dialog-host-export",
  );
  next = replaceUnique(
    next,
    'r(d.Description,o(V,{defaultMessage:"A download link will be sent to your email. Link expires in 24 hours.",id:"uPFTNMcAmi"})),o(ne,{form:m}),r(d.Footer,c(o(h,{variant:"secondary",onClick:()=>_(!1),children:o(V,{defaultMessage:"Cancel",id:"47FYwba+bI"})}),o(h,{variant:"primary",disabled:m.customRangeInvalid,onClick:()=>{_(!1),m.submit()},"data-testid":"export-confirm-button",children:o(V,{defaultMessage:"Export",id:"SVwJTM5AmL"})})))',
    'r(d.Description,o(V,hostExport?.scope==="device"?{defaultMessage:"Save a ZIP of data stored on this device. The date range applies to conversations.",id:"claudex.privacy.export.device"}:hostExport?.scope==="service"?{defaultMessage:"Download a ZIP of your account data. The date range applies to conversations.",id:"claudex.privacy.export.service"}:{defaultMessage:"A download link will be sent to your email. Link expires in 24 hours.",id:"uPFTNMcAmi"})),o(ne,{form:m}),m.exportState.failed&&o("p",{role:"alert",className:"text-danger",children:o(V,{defaultMessage:"Data could not be exported. Please try again.",id:"claudex.privacy.export.failed"})}),m.exportState.saved&&o("p",{role:"status",className:"text-secondary",children:o(V,{defaultMessage:"Data exported.",id:"claudex.privacy.export.saved"})}),r(d.Footer,c(o(h,{variant:"secondary",onClick:()=>_(!1),children:o(V,{defaultMessage:"Cancel",id:"47FYwba+bI"})}),o(h,{variant:"primary",busy:m.isPending,disabled:!m.account||m.customRangeInvalid||m.isPending,onClick:()=>{hostExport||_(!1),m.submit()},"data-testid":"export-confirm-button",children:o(V,{defaultMessage:"Export",id:"SVwJTM5AmL"})})))',
    "dialog-copy-and-status",
  );
  next = replaceUnique(
    next,
    'o(J,{points:C?[{text:o(V,{defaultMessage:"Your conversations",id:"/XGGp5P+aJ"})}]:[{text:o(V,{defaultMessage:"Conversations",id:"1udzhaSYUc"})},{text:o(V,{defaultMessage:"Users",id:"YDMrKKadT3"})},{text:o(V,{defaultMessage:"Projects",id:"UxTJRaKagI"})}]})',
    'o(J,{points:e.hostExport?[{text:o(V,{defaultMessage:"Conversations",id:"1udzhaSYUc"})},{text:o(V,{defaultMessage:"Projects",id:"UxTJRaKagI"})},{text:o(V,{defaultMessage:"Settings",id:"claudex.privacy.export.settings"})},...(e.hostExport.scope==="service"?[{text:o(V,{defaultMessage:"Uploaded files",id:"claudex.privacy.export.files"})},{text:o(V,{defaultMessage:"Artifacts",id:"claudex.privacy.export.artifacts"})}]:[])]:C?[{text:o(V,{defaultMessage:"Your conversations",id:"/XGGp5P+aJ"})}]:[{text:o(V,{defaultMessage:"Conversations",id:"1udzhaSYUc"})},{text:o(V,{defaultMessage:"Users",id:"YDMrKKadT3"})},{text:o(V,{defaultMessage:"Projects",id:"UxTJRaKagI"})}]})',
    "export-points",
  );
  return next;
}

export function applyPrivacyExportCopy(dirOrIndex) {
  if (typeof dirOrIndex === "string") {
    const directory = fs.realpathSync(dirOrIndex);
    const files = fs.readdirSync(directory).filter((name) => name.endsWith(".js"));
    const matched = files.filter((name) =>
      isPrivacyExportChunk(fs.readFileSync(path.join(directory, name), "utf8")),
    );
    if (matched.length !== 1) {
      throw Error(`Expected unique privacy-export chunk, found ${matched.length}`);
    }
    const target = path.join(directory, matched[0]);
    fs.writeFileSync(target, derivePrivacyExportCopy(fs.readFileSync(target, "utf8")));
    return { file: matched[0] };
  }
  const matched = [];
  for (const [name, source] of dirOrIndex.entries()) {
    if (isPrivacyExportChunk(source)) matched.push(name);
  }
  if (matched.length !== 1) {
    throw Error(`Expected unique privacy-export chunk, found ${matched.length}`);
  }
  dirOrIndex.set(matched[0], derivePrivacyExportCopy(dirOrIndex.get(matched[0])));
  return { file: matched[0] };
}
