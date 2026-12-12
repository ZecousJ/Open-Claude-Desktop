import fs from "node:fs";
import path from "node:path";

export const privacyControlsAsset = "cc5f29bb3-CRxYv_xG.js";
export const privacyControlsChinese = {
  "claudex.privacy.storage": "本机会话保存在此电脑上。云端会话和同步数据由你的 Claudex 服务保存。模型请求适用接收方的数据政策。",
  "claudex.privacy.location": "将服务提供的大致位置（城市、地区和国家或地区）添加到对话和 Cowork 的模型请求中。",
  "claudex.privacy.reporting": "帮助改进 Claudex",
  "claudex.privacy.reporting.description": "允许向你的 Claudex 服务发送错误报告和回复反馈。错误报告不含提示词。仅当你选择随反馈附上对话时，才会发送对话摘录。",
  "claudex.privacy.reporting.error": "无法保存报告设置。请重试。",
  "claudex.privacy.uploads.scope": "这里只列出保存在这台电脑上的附件副本。删除副本后，从文件提取并已保存在对话里的文字仍会保留。",
  "claudex.privacy.uploads.partial": "有些附件副本未能列出。",
  "claudex.privacy.feedback.scope": "查看发送给你的 Claudex 服务的回复反馈。",
  "claudex.privacy.feedback.excerpt": "已附上对话摘录",
};

const claudexPrivacyComponents = `function claudexPrivacyPath(org, action) {
  return "/api/organizations/" + org + "/__claudex/privacy/" + action;
}
async function claudexPrivacyRequest(org, action, options) {
  const response = await fetch(claudexPrivacyPath(org, action), options);
  if (!response.ok) throw Error("Privacy request failed");
  return response.json();
}
const claudexReportingLabel = { defaultMessage: "Help improve Claudex", id: "claudex.privacy.reporting" };
function ClaudexReporting({ org, status, onUpdated }) {
  const intl = te();
  const [pending, setPending] = i(false);
  const [failed, setFailed] = i(false);
  async function save(consented) {
    setPending(true);
    setFailed(false);
    try {
      const reporting = await claudexPrivacyRequest(org, "reporting", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ consented }),
      });
      onUpdated(reporting);
    } catch {
      setFailed(true);
    } finally {
      setPending(false);
    }
  }
  return o("div", "flex items-start justify-between gap-md py-md border-t border-alpha-1", s(
    o("div", "flex flex-col gap-xs min-w-0", s(
      o("p", "text-body font-medium text-primary", a(F, claudexReportingLabel)),
      o("p", "text-body text-secondary", a(F, {
        defaultMessage: "Allow error reports and reply feedback to be sent to your Claudex service. Error reports contain no prompts. A conversation excerpt is sent only when you choose to include it with feedback.",
        id: "claudex.privacy.reporting.description",
      })),
      failed && a("p", {
        role: "alert",
        className: "text-footnote text-danger",
        children: a(F, { defaultMessage: "The reporting preference could not be saved. Try again.", id: "claudex.privacy.reporting.error" }),
      }),
    )),
    a("input", {
      type: "checkbox",
      checked: !!status.consented,
      disabled: pending,
      "aria-label": intl.formatMessage(claudexReportingLabel),
      onChange: (event) => void save(event.target.checked),
    }),
  ));
}
function ClaudexPrivacyUploads({ org }) {
  const intl = te();
  const [state, setState] = i({ loading: true, items: [], partial: false, failed: false, busyId: null });
  u(() => {
    let active = true;
    void claudexPrivacyRequest(org, "uploads").then(
      (page) => {
        if (!active) return;
        setState({ loading: false, items: Array.isArray(page?.items) ? page.items : [], partial: !!(page?.skipped || page?.truncated), failed: false, busyId: null });
      },
      () => {
        if (active) setState((prev) => ({ ...prev, loading: false, failed: true }));
      },
    );
    return () => { active = false; };
  }, s(org));
  async function remove(item) {
    setState((prev) => ({ ...prev, busyId: item.id, failed: false }));
    try {
      await claudexPrivacyRequest(org, "uploads/" + encodeURIComponent(item.id), { method: "DELETE" });
      setState((prev) => ({ ...prev, busyId: null, items: prev.items.filter((row) => row.id !== item.id) }));
    } catch {
      setState((prev) => ({ ...prev, busyId: null, failed: true }));
    }
  }
  return o("section", "flex flex-col gap-sm py-md border-t border-alpha-1", s(
    o("h3", "text-body font-medium text-primary", a(F, { defaultMessage: "Uploaded files", id: "claudex.privacy.export.files" })),
    o("p", "text-body text-secondary", a(F, {
      defaultMessage: "Only attachment copies on this computer are listed. Deleting a copy leaves any text already extracted into a conversation.",
      id: "claudex.privacy.uploads.scope",
    })),
    state.partial && a("p", { role: "status", className: "text-footnote text-secondary", children: a(F, { defaultMessage: "Some attachment copies could not be listed.", id: "claudex.privacy.uploads.partial" }) }),
    !state.loading && state.items.length > 0 && o("ul", "divide-y border-t border-alpha-1", state.items.map((item) => a("li", {
      className: "flex items-center justify-between gap-md py-sm",
      children: s(
        o("div", "min-w-0", s(
          o("p", "text-body text-primary truncate", item.name),
          o("p", "text-footnote text-secondary", item.uploadedAt == null ? "—" : intl.formatDate(item.uploadedAt)),
        )),
        a("button", {
          type: "button",
          className: "text-footnote underline text-danger",
          disabled: state.busyId === item.id,
          onClick: () => void remove(item),
          children: a(F, { defaultMessage: "Delete", id: "K3r6DQ" }),
        }),
      ),
    }, item.id))),
  ));
}
function ClaudexPrivacyFeedback({ org }) {
  const intl = te();
  const [state, setState] = i({ loading: true, items: [], failed: false, busyId: null });
  u(() => {
    let active = true;
    void claudexPrivacyRequest(org, "feedback").then(
      (page) => {
        if (!active) return;
        setState({ loading: false, items: Array.isArray(page?.items) ? page.items : [], failed: false, busyId: null });
      },
      () => {
        if (active) setState((prev) => ({ ...prev, loading: false, failed: true }));
      },
    );
    return () => { active = false; };
  }, s(org));
  async function withdraw(item) {
    setState((prev) => ({ ...prev, busyId: item.id, failed: false }));
    try {
      await claudexPrivacyRequest(org, "feedback/" + encodeURIComponent(item.id), { method: "DELETE" });
      setState((prev) => ({ ...prev, busyId: null, items: prev.items.filter((row) => row.id !== item.id) }));
    } catch {
      setState((prev) => ({ ...prev, busyId: null, failed: true }));
    }
  }
  return o("section", "flex flex-col gap-sm py-md border-t border-alpha-1", s(
    o("h3", "text-body font-medium text-primary", a(F, { defaultMessage: "Your feedback", id: "05vLZxGUnU" })),
    o("p", "text-body text-secondary", a(F, { defaultMessage: "Review reply feedback sent to your Claudex service.", id: "claudex.privacy.feedback.scope" })),
    state.failed && a("p", { role: "alert", className: "text-footnote text-danger", children: a(F, { defaultMessage: "Couldn’t load your feedback. Refresh and try again.", id: "LzYyLD" }) }),
    !state.loading && !state.failed && state.items.length === 0 && o("p", "text-footnote text-secondary", a(F, { defaultMessage: "No feedback found", id: "fdz8ZP" })),
    state.items.length > 0 && o("ul", "divide-y border-t border-alpha-1", state.items.map((item) => a("li", {
      className: "flex items-start justify-between gap-md py-sm",
      children: s(
        o("div", "min-w-0 break-words", s(
          o("p", "text-body text-primary", intl.formatDate(item.createdAt) + " · " + intl.formatMessage(item.rating === "up"
            ? { defaultMessage: "Thumbs up", id: "pOkBLE" }
            : { defaultMessage: "Thumbs down", id: "eaAnDM" })),
          Array.isArray(item.categories) && item.categories.length > 0 && o("p", "text-footnote text-secondary", item.categories.join(", ")),
          item.comment && o("p", "text-body text-secondary", item.comment),
          item.hasExcerpt && o("p", "text-footnote text-secondary", a(F, { defaultMessage: "Conversation excerpt included", id: "claudex.privacy.feedback.excerpt" })),
        )),
        a("button", {
          type: "button",
          className: "text-footnote underline text-danger",
          disabled: state.busyId === item.id,
          onClick: () => void withdraw(item),
          children: a(F, { defaultMessage: "Withdraw", id: "PXAur5" }),
        }),
      ),
    }, item.id))),
  ));
}
function ClaudexPrivacyPage() {
  const { account, activeOrganization } = g();
  const org = activeOrganization?.uuid;
  const nativePrivacy = account?.claudex_native_privacy;
  const privacy = nativePrivacy?.organization_uuid === org ? nativePrivacy : void 0;
  const [status, setStatus] = i(null);
  u(() => {
    if (!privacy || !org) {
      setStatus(null);
      return;
    }
    let active = true;
    void claudexPrivacyRequest(org, "status").then(
      (data) => { if (active) setStatus(data); },
      () => { if (active) setStatus(null); },
    );
    return () => { active = false; };
  }, s(!!privacy, org));
  const reporting = status?.reporting;
  const showReporting = !!(reporting?.diagnostics || reporting?.feedback);
  return o("div", "flex flex-col gap-md", s(
    o("div", "flex flex-col gap-sm mb-md", s(
      o("h2", "text-heading-semibold text-primary", a(F, { defaultMessage: "Privacy", id: "cXBJ7U" })),
      o("p", "text-body text-secondary", a(F, {
        defaultMessage: "Local sessions are stored on this computer. Your Claudex service stores cloud sessions and synced data. Model requests follow the data policies of the provider that receives them.",
        id: "claudex.privacy.storage",
      })),
    )),
    showReporting && org && a(ClaudexReporting, {
      org,
      status: reporting,
      onUpdated: (nextReporting) => setStatus((prev) => ({ ...(prev ?? {}), reporting: nextReporting })),
    }),
    privacy && org && a(ClaudexPrivacyUploads, { org }),
    privacy && org && status?.feedback !== false && a(ClaudexPrivacyFeedback, { org }),
  ));
}
`;

export function isPrivacyControlsChunk(source) {
  return (
    typeof source === "string" &&
    source.includes('"export-data-row"') &&
    source.includes('"uploaded-files"') &&
    source.includes('a(Ie,{})')
  );
}

export function derivePrivacyControls(source) {
  const anchor = 't(b,o("div","pb-xl max-md:pb-lg",a(Ie,{})))';
  if (source.split(anchor).length !== 2) {
    throw Error("Pinned privacy controls anchor did not match.");
  }
  const fnAnchor = "function ze(){";
  if (source.split(fnAnchor).length !== 2) {
    throw Error("Pinned privacy controls component anchor did not match.");
  }
  return source
    .replace(fnAnchor, claudexPrivacyComponents + fnAnchor)
    .replace(anchor, 't(b,o("div","pb-xl max-md:pb-lg",a(ClaudexPrivacyPage,{})))');
}

export function applyPrivacyControls(dirOrIndex) {
  if (typeof dirOrIndex === "string") {
    const directory = fs.realpathSync(dirOrIndex);
    const files = fs.readdirSync(directory).filter((name) => name.endsWith(".js"));
    const matched = files.filter((name) =>
      isPrivacyControlsChunk(fs.readFileSync(path.join(directory, name), "utf8")),
    );
    if (matched.length !== 1) {
      throw Error(`Expected unique privacy-controls chunk, found ${matched.length}`);
    }
    const target = path.join(directory, matched[0]);
    fs.writeFileSync(target, derivePrivacyControls(fs.readFileSync(target, "utf8")));
    return { file: matched[0] };
  }
  const matched = [];
  for (const [name, source] of dirOrIndex.entries()) {
    if (isPrivacyControlsChunk(source)) matched.push(name);
  }
  if (matched.length !== 1) {
    throw Error(`Expected unique privacy-controls chunk, found ${matched.length}`);
  }
  dirOrIndex.set(matched[0], derivePrivacyControls(dirOrIndex.get(matched[0])));
  return { file: matched[0] };
}
