import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";

export const hostDirectorySubmissionsRevision =
  "claudex-directory-submissions-v1";

const accessChunk = "cb7314775-BhSVIfeb.js";
const routesChunk = "c93a43536-DoexlA8J.js";
const layoutChunk = "cce9b4d41-BRIVzw7G.js";
const portalChunk = "c00ee8fcb-DF9AS8Sx.js";

const defaultSharedImports = {
  account: { file: "shared-0-Bs78JH-j.js", exported: "Eh" },
  navigate: { file: "vendor-all-0-BjcVqNcb.js", exported: "Lr" },
};

export const hostDirectorySubmissionsOriginalHashes = {
  [accessChunk]:
    "e76ef861cf0d3a08df9191a29111595b7252b1cdd7181a37ce9c297882172bfc",
  [routesChunk]:
    "29963c5b3dec4dac6bbfdfb975e5145751d7841577a1897724f4d2978f29c0a2",
  [layoutChunk]:
    "0234d7e869a4bec3aa7311183b28bc81a1e73c181bcdb3c099f42817ff02c1e2",
  [portalChunk]:
    "3edb3070a40524a3fd855f4b00b19a168bcc49594388eb2f6ead078e5cbe750d",
};

export const hostDirectorySubmissionsInputHashes = {
  ...hostDirectorySubmissionsOriginalHashes,
};

const chunkSpecs = [
  {
    role: "access",
    defaultFile: accessChunk,
    includes: [
      'access:"unsupported_org"',
      'access:"free_upsell"',
      'readOnlyReason:"staff_preview"',
      "plugin_directory_submission",
    ],
  },
  {
    role: "routes",
    defaultFile: routesChunk,
    includes: [
      '"cxdir_v2_manage_portal"',
      '"/directory/manage"',
      "manage-mcp-claude-ai_main",
      "plugin_directory_submission",
    ],
  },
  {
    role: "layout",
    defaultFile: layoutChunk,
    includes: [
      '"directory_manage"',
      '"manage-portal-header"',
      '"/admin-settings/directory/submissions"',
      "mcp_submission.wizard.opened",
    ],
  },
  {
    role: "portal",
    defaultFile: portalChunk,
    includes: [
      "ManagePortalPageBody",
      "mcp_auto_review_enabled_main",
      "softwareDirectoryTerms",
      "editable_as_owner",
    ],
  },
];

const originalForms = `
function __pluginFormData(row, initialData) {
  const data = { ...initialData };
  for (const field of Object.keys(pE({ ...QD, anthropicContact: "", pluginSha: "",
    pluginTagline: "", licenseType: "", collectsUserData: false,
    termsOfServiceUrl: "", privacyPolicyUrl: "" }))) {
    if (row?.[field] != null) data[field.replace(/_([a-z])/g, (_, letter) => letter.toUpperCase())] = row[field];
  }
  return data;
}
function __pluginSubmissionUrl(org, id) {
  const base = "/api/console/organizations/" + org + "/directory/plugin-submissions";
  return id ? base + "/" + encodeURIComponent(id) : base;
}
function __pluginSubmissionDetail({ id, canWrite, edit, render, initialData }) {
  const { activeOrganization } = Qe();
  const org = activeOrganization?.uuid;
  const read = Ne(__pluginSubmissionUrl(org, id), {
    enabled: !!org, queryKey: ["pluginSubmissions", { orgUuid: org }, id],
  });
  const erase = Ee(__pluginSubmissionUrl(org, id), "DELETE", { enabled: !!org });
  const { addError } = Yt();
  const query = wn();
  const navigate = __directoryNavigate();
  const [confirm, setConfirm] = _(false);
  const { hrefs } = ma();
  if (read.isLoading || read.isPending) return render(y(da, { eyebrow: true }));
  if (read.isError) return render(d("div", {
    className: "flex flex-col items-start gap-sm",
    children: [
      y("p", { role: "alert", children: y(Z, { defaultMessage: "Failed to load submissions.", id: "mro/uk1/On" }) }),
      y(U, { variant: "secondary", onClick: () => read.refetch(),
        children: y(Z, { defaultMessage: "Reload", id: "fdCS5/" }) }),
    ],
  }));
  const row = read.data;
  const editable = canWrite && (row.status === "draft" || row.status === "rejected");
  const editHref = hrefs.pluginEdit(row.uuid);
  if (edit && editable) return y(bO, {
    initialData: __pluginFormData(row, initialData), row,
    task: y(Z, { defaultMessage: "Edit listing", id: "q2PeTgXfyC" }), render,
  }, row.uuid);
  const title = BE(row) || y(Z, { defaultMessage: "Untitled plugin", id: "F8JJ7UFlmk" });
  return render(d(h, {
    children: [
      y(dE, {
        title,
        subtitle: y(HE, { plugin: row, hideName: true }),
        status: y(P, { variant: UE(row.status), children: y(WE, { status: row.status }) }),
        primaryAction: editable ? y(U, { variant: "primary", href: editHref, children:
          row.status === "draft"
            ? y(Z, { defaultMessage: "Continue draft", id: "claudex-directory-continue-draft" })
            : y(Z, { defaultMessage: "Edit", id: "wEQDC6Wv3/" }),
        }) : undefined,
      }),
      canWrite && !["approved", "published"].includes(row.status) && y(U, { variant: "secondary", onClick: () => setConfirm(true),
        children: y(Z, { defaultMessage: "Delete", id: "K3r6DQW7h+" }) }),
      y(IC, {
        open: confirm, onOpenChange: setConfirm,
        onConfirm: async () => {
          try {
            await erase.mutateAsync();
            query.removeQueries({ queryKey: ["pluginSubmissions", { orgUuid: org }, id] });
            void query.invalidateQueries({ queryKey: ["pluginSubmissions", { orgUuid: org }] });
            await navigate({ to: hrefs.home });
          } catch (error) {
            addError(y(Z, { defaultMessage: "Failed to delete the submission. Try again.", id: "claudex-directory-delete-failed" }), { error });
          }
        },
      }),
    ],
  }));
}
`;

// Note: in official 18.35363.2, `c00ee8fcb` consolidates legacy portal/forms/listings/detail,
// `mcp_server_spec_submit_main` and legacy reviewer credential-sharing copy (`OMQQ9C`/`gA/wvt`)
// were removed natively, and serverSpec authoring respects our disabled credential/managed-auth flags.
export const hostDirectorySubmissionsRules = [
  // access
  {
    file: accessChunk,
    role: "access",
    name: "host-directory-access",
    before: "d=m();return o||!c?",
    after:
      'd=m(),host=__directoryAccount().account?.claudex_directory_submissions===true;if(host&&!o&&c)return{access:"ok"};return o||!c?',
  },

  // routes
  {
    file: routesChunk,
    role: "routes",
    name: "host-portal-availability",
    before:
      'function f(){let e=l(),t=s(),{activeOrganization:n}=c(),{on:r,inPayload:i}=u("cxdir_v2_manage_portal"),a=d(),o=!e&&!i,f=_(o&&!t,n?.uuid);return o&&!f?"pending":r&&a?"on":"off"}',
    after:
      'function f(){let e=l(),t=s(),{account:__dirAccount,activeOrganization:n}=c(),{on:r,inPayload:i}=u("cxdir_v2_manage_portal"),a=d(),o=!e&&!i,f=_(o&&!t,n?.uuid);return __dirAccount?.claudex_host_authentication?__dirAccount.claudex_directory_submissions===true?"on":"off":o&&!f?"pending":r&&a?"on":"off"}',
  },

  // layout
  {
    file: layoutChunk,
    role: "layout",
    name: "host-original-portal-hrefs",
    before: 'mcpDetail:e=>D({kind:"mcpDetail",slug:e})',
    after:
      'mcpDetail:e=>D({kind:"mcpDetail",slug:e}),mcpEdit:e=>D({kind:"mcpEdit",slug:e})',
  },
  {
    file: layoutChunk,
    role: "layout",
    name: "host-plugin-edit-href",
    before: 'pluginSource:e=>D({kind:"pluginSource",id:e})',
    after:
      'pluginSource:e=>D({kind:"pluginSource",id:e}),pluginEdit:e=>D({kind:"pluginEdit",id:e})',
  },
  {
    file: layoutChunk,
    role: "layout",
    name: "host-portal-context-hrefs",
    before:
      'function z(){let $=J9(4),{mount:e,entry:t,devPortal:n}=l(N);return N3($,0,n,t,e,0)||($[3]=e==="directory_manage"?{mount:e,hrefs:n?de:R,entry:t}:fe)}',
    after:
      'function z(){let $=J9(4),{mount:e,entry:t,devPortal:n}=l(N),hosted=__directoryAccount().account?.claudex_directory_submissions===true,showDetails=n||hosted;return N3($,0,showDetails,t,e,0)||($[3]=e==="directory_manage"?{mount:e,hrefs:showDetails?de:R,entry:t}:fe)}',
  },
  {
    file: layoutChunk,
    role: "layout",
    name: "host-original-page-layout",
    before: "ee=F(),S=g()===!1&&h!==void 0,",
    after:
      "hosted=__directoryAccount().account?.claudex_directory_submissions===true,ee=F(),S=g()===!1&&h!==void 0,",
  },
  {
    file: layoutChunk,
    role: "layout",
    name: "host-original-page-header",
    before: "if(y(p===void 0?b:`${p} \\u00B7 ${b}`),ee===!0){",
    after: "if(y(p===void 0?b:`${p} \\u00B7 ${b}`),ee===!0||hosted){",
  },

  // portal + forms + listings + detail (consolidated in c00ee8fcb)
  {
    file: portalChunk,
    role: "portal",
    name: "host-classic-body",
    before: "function OO(e){",
    after:
      "function OO(e){return Qe().account?.claudex_directory_submissions===true?y(__hostDirectoryPortal,e):y(__vendorDirectoryPortal,e);}function __vendorDirectoryPortal(e){",
  },
  {
    file: portalChunk,
    role: "portal",
    name: "host-classic-routes",
    before: "function MO(e){",
    after: `
function __hostDirectoryPortal({ route }) {
  const kinds = Oi();
  const { account } = Qe();
  if (!Ni(route, kinds) || !["home", "new", "newConnector", "newPlugin", "mcpDetail", "mcpEdit", "pluginDetail", "pluginEdit"].includes(route.kind))
    return y(yn, {});
  const scope = account?.uuid;
  switch (route.kind) {
    case "newConnector":
      return y(__hostMcpWizard, {}, scope + ":newConnector");
    case "mcpEdit":
    case "mcpDetail":
      return y(__hostMcpRoute, { route }, scope + ":" + FO(route));
    case "newPlugin": {
      const initialData = { submitterEmail: account?.email_address ?? "" };
      return y(bO, { initialData, task: y(Z, { ...sa.submitPlugin }),
        render: (children, actions) => y(aa, { page: "newPlugin", crumbs: na, actions, children }),
      }, scope);
    }
    case "pluginDetail":
    case "pluginEdit":
      return y(__hostPluginSubmission, { route }, scope + ":" + route.id + ":" + route.kind);
    default:
      return y(MO, { route, canWrite: true, kinds }, scope + ":" + FO(route));
  }
}
function __hostMcpRoute({ route }) {
  const read = vp(route.slug, { quietNotFound: true });
  const draft = read.data?.submission_data?.claudex_draft;
  if (read.isPending) return y(aa, {
    page: route.kind, crumbs: oa, children: y(da, { eyebrow: true }),
  });
  if (read.data?.status === "draft" && draft && route.kind === "mcpEdit")
    return y(__hostMcpWizard, { row: read.data }, read.data.id);
  return route.kind === "mcpEdit"
    ? y(CT, { slug: route.slug, canWrite: true })
    : y(ST, { slug: route.slug, canWrite: true });
}
function __hostMcpWizard({ row }) {
  const { account } = Qe();
  const task = y(Z, { ...sa.submitConnector });
  const initialData = {
    primaryContactName: account?.full_name ?? "",
    primaryContactEmail: account?.email_address ?? "",
    ...row?.submission_data?.claudex_draft?.form_data,
  };
  return y(FD, {
    task, initialData, sections: PS, row,
    render: (children, actions) => y(aa, {
      page: row ? "mcpEdit" : "newConnector", crumbs: oa, actions, children,
    }),
  });
}
function __hostPluginSubmission({ route }) {
  const { account } = Qe();
  return y(__pluginSubmissionDetail, {
    id: route.id, canWrite: true, edit: route.kind === "pluginEdit",
    initialData: { submitterEmail: account?.email_address ?? "" },
    render: (children, actions) => y(aa, {
      page: route.kind, crumbs: route.kind === "pluginEdit" ? na : [],
      actions, children,
    }),
  });
}
function MO(e){`,
  },
  {
    file: portalChunk,
    role: "portal",
    name: "classic-mcp-host-state",
    before:
      "function ID(e){let $=J9(467),{initialData:t,sections:n,onDraftSaved:r,task:i,onFinished:a}=e,",
    after:
      "function ID(e){let $=J9(467),{initialData:t,sections:n,onDraftSaved:r,task:i,onFinished:a,row,render}=e,",
  },
  {
    file: portalChunk,
    role: "portal",
    name: "classic-mcp-original-steps",
    before: "f=$i(),{account:v,activeOrganization:w}=Qe(),",
    after:
      "__offeredUnified=$i(),f=!!render||__offeredUnified,{account:v,activeOrganization:w}=Qe(),",
  },
  {
    file: portalChunk,
    role: "portal",
    name: "classic-mcp-draft-row",
    before: "{0:j,1:M}=_(null),N=D===null&&j===null,",
    after:
      "{0:j,1:M}=_(row??null),__claudexMcpRowRef=g(row??null),N=D===null&&(!!render||j===null),",
  },
  {
    file: portalChunk,
    role: "portal",
    name: "classic-mcp-disable-vendor-checks",
    before:
      'z=We("mcp_auto_review_enabled_main"),te=Ze(),ne=We("directory_categories_v2_ui_visible"),re=Nv(),',
    after:
      '__offeredAutoReview=We("mcp_auto_review_enabled_main"),z=!render&&__offeredAutoReview,te=Ze(),ne=We("directory_categories_v2_ui_visible"),__offeredAuthProbe=Nv(),re=render?"off":__offeredAuthProbe,',
  },
  {
    file: portalChunk,
    role: "portal",
    name: "classic-mcp-scope",
    before: "ue=J1($,17,k)?K1($,17,k,ry(k)):$[18],",
    after:
      '__draftIdentity=row?k+":"+row.id:k,ue=J1($,17,__draftIdentity)?K1($,17,__draftIdentity,ry(__draftIdentity)):$[18],',
  },
  {
    file: portalChunk,
    role: "portal",
    name: "classic-mcp-initial-snapshot",
    before: "{0:Se,1:Ce}=_(void 0),",
    after: "{0:Se,1:Ce}=_(row?.submission_data?.server_snapshot),",
  },
  {
    file: portalChunk,
    role: "portal",
    name: "classic-mcp-disable-managed-auth",
    before:
      'Ae=Jc(),je=Yc(),Me=Oa(),Ne=ka(xe.serverSpec?.mode==="authoring"&&xe.serverSpec.oauth?.idJagDeclared===!0),',
    after:
      '__offeredCredentials=Jc(),Ae=!render&&__offeredCredentials,__offeredGlobalHeaders=Yc(),je=!render&&__offeredGlobalHeaders,__offeredManagedAuth=Oa(),Me=!render&&__offeredManagedAuth,__offeredIdJag=ka(xe.serverSpec?.mode==="authoring"&&xe.serverSpec.oauth?.idJagDeclared===!0),Ne=!render&&__offeredIdJag,',
  },
  {
    file: portalChunk,
    role: "portal",
    name: "classic-mcp-resume-progress",
    before:
      "let[ze,Be]=Nt(ue.currentStep,B[0].steps[0]),Ve=n??NS,K=J3($,53,ze,Ve,B)?K3($,53,ze,Ve,B,LS(Ve,B,ze)):$[56],q=N0($,57,0)||($[57]=[]),[Ue,Ge]=Nt(ue.touchedSteps,q),",
    after:
      "let __draft=row?.submission_data?.claudex_draft,[ze,Be]=Nt(ue.currentStep,__draft?.current_step??B[0].steps[0]),Ve=n??NS,K=J3($,53,ze,Ve,B)?K3($,53,ze,Ve,B,LS(Ve,B,ze)):$[56],q=N0($,57,0)||($[57]=[]),[Ue,Ge]=Nt(ue.touchedSteps,__draft?.touched_steps??q),",
  },
  {
    file: portalChunk,
    role: "portal",
    name: "classic-mcp-disable-ema-enrollment",
    before: "ct=li(),lt=fv(G.serverSnapshot),",
    after: "__offeredEma=li(),ct=!render&&__offeredEma,lt=fv(G.serverSnapshot),",
  },
  {
    file: portalChunk,
    role: "portal",
    name: "classic-mcp-persisted-draft",
    before:
      "An=N5($,257,o,vt,ne,qe,j,K,pe,fe,V,G,ce,u,a,at,Dn,ke,xt,me,f,kn,async()=>{",
    after: `
  __mcpQuery = wn(),
  __mcpNavigate = __directoryNavigate(),
  __mcpRequest = Le("Mutation error"),
  [__confirmDelete, __setConfirmDelete] = _(false),
  writeMcp = async function writeMcp(data, final, warnings, includeSnapshot = true) {
    const existing = __claudexMcpRowRef.current;
    const storedSlug = existing && existing.slug !== existing.id ? existing.slug : "";
    const slug = final ? (G.slug || storedSlug || eu(G.name ?? "")) : storedSlug;
    const answers = final ? Hf(data, warnings) : {
      data: { type: "remote", name: G.name, one_liner: G.oneLiner, description: G.description,
        icon_url: G.iconUrl, remote: { url: G.remoteUrl, transport: G.remoteTransport } },
      submission_data: { server_snapshot: includeSnapshot ? G.serverSnapshot : undefined, claudex_draft: {
        form_data: _e, current_step: ze, touched_steps: Ue,
      } },
    };
    const base = "/api/organizations/" + k + "/directory/mcp-servers";
    let saved;
    try {
      saved = await __mcpRequest(existing ? base + "/" + existing.id : base, {
        method: existing ? "PATCH" : "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ slug, ...answers }),
      });
    } catch (error) {
      if (includeSnapshot && data.serverSnapshot && Dg(error))
        return writeMcp({ ...data, serverSnapshot: undefined }, final, warnings, false);
      throw error;
    }
    __claudexMcpRowRef.current = saved;
    M(saved);
    void __mcpQuery.invalidateQueries({ queryKey: ["mcp-submissions"] });
    return saved;
  },
  saveMcpAndExit = async function saveMcpAndExit() {
    if (P.current) return;
    P.current = true;
    F(true);
    try {
      await writeMcp(G, false);
      qe();
      await __mcpNavigate({ to: c.home });
    } catch (error) {
      o(y(Z, { defaultMessage: "Failed to save the draft. Try again.", id: "claudex-directory-save-failed" }), { error });
    } finally {
      P.current = false;
      F(false);
    }
  },
  deleteMcpDraft = async function deleteMcpDraft() {
    if (P.current) return;
    P.current = true;
    F(true);
    try {
      await __mcpRequest("/api/organizations/" + k + "/directory/mcp-servers/" + row.id, { method: "DELETE" });
      qe();
      __setConfirmDelete(false);
      void __mcpQuery.invalidateQueries({ queryKey: ["mcp-submissions"] });
      await __mcpNavigate({ to: c.home });
    } catch (error) {
      o(y(Z, { defaultMessage: "Failed to delete the submission. Try again.", id: "claudex-directory-delete-failed" }), { error });
    } finally {
      P.current = false;
      F(false);
    }
  },
  An=async()=>{`,
  },
  {
    file: portalChunk,
    role: "portal",
    name: "classic-mcp-complete-draft-on-submit",
    before: ',s=await Dn({request:n,slug:G.slug||eu(G.name??""),',
    after: `;if(render){let __saved;try{__saved=await writeMcp(n.data,true,e);qe();}catch(error){o(y_(error),{error,messageForLogging:"mcp-submission save failed"});return;}try{const __submitted=await __mcpRequest("/api/organizations/"+k+"/directory/mcp-servers/"+__saved.id+"/submit",{method:"POST",headers:{"Content-Type":"application/json"},body:"{}"});void __mcpQuery.invalidateQueries({queryKey:["mcp-submissions"]});i(__submitted?.slug||__saved.slug,!0);}catch(error){o(y_(error),{error,messageForLogging:"mcp-submission submit failed"});i(__saved.slug,!1);}return;}let s=await Dn({request:n,slug:G.slug||eu(G.name??""),`,
  },
  {
    file: portalChunk,
    role: "portal",
    name: "classic-mcp-current-draft-final-submit",
    before: 'elapsed_ms:pe()}),i(e.slug,!0);return}}})}}),jn=N1($,278,An,',
    after: 'elapsed_ms:pe()}),i(e.slug,!0);return}}})}},jn=N1($,278,An,',
  },
  {
    file: portalChunk,
    role: "portal",
    name: "classic-mcp-original-wizard-shell",
    before:
      'return G1($,385,y(sD,{testId:"mcp-submission-result",title:e,actions:o,children:s}))}',
    after:
      'const __done=G1($,385,y(sD,{testId:"mcp-submission-result",title:e,actions:o,children:s}));return render?render(__done):__done;}',
  },
  {
    file: portalChunk,
    role: "portal",
    name: "classic-mcp-save-and-exit-control",
    before:
      'return G2($,466,d("div",{"data-size":Gn,children:C(Kn,pr)}))}function LD(e){',
    after: `const __wizard=G2($,466,d("div",{"data-size":Gn,children:C(Kn,pr)}));
  if(!render)return __wizard;
  const __save=y(nD,{kind:"connector",onSave:saveMcpAndExit});
  return render(__wizard,row?d(h,{children:[
    y(U,{variant:"secondary",onClick:()=>__setConfirmDelete(true),children:y(Z,{defaultMessage:"Delete",id:"K3r6DQW7h+"})}),
    __save,
    y(IC,{open:__confirmDelete,onOpenChange:__setConfirmDelete,onConfirm:deleteMcpDraft}),
  ]}):__save);
}function LD(e){`,
  },
  {
    file: portalChunk,
    role: "portal",
    name: "plugin-detail-reuse-list-copy",
    before: "var HE=w(function(e){let $=J9(14),{plugin:t}=e,",
    after: "var HE=w(function(e){let $=J9(14),{plugin:t,hideName=!1}=e,",
  },
  {
    file: portalChunk,
    role: "portal",
    name: "plugin-detail-title-once",
    before:
      's=G1($,8,y("span",{className:"truncate text-body text-primary",title:a,children:o})),',
    after:
      's=!hideName&&G1($,8,y("span",{className:"truncate text-body text-primary",title:a,children:o})),',
  },
  {
    file: portalChunk,
    role: "portal",
    name: "plugin-scoped-wizard-state",
    before: "function bO(e){let $=J9(106),{initialData:t,task:n}=e,",
    after: "function bO(e){let $=J9(106),{initialData:t,task:n,row,render}=e,",
  },
  {
    file: portalChunk,
    role: "portal",
    name: "plugin-session-identity",
    before: "c=J1($,0,s)?K1($,0,s,hO(s)):$[1],",
    after:
      '__draftScope=row?s+":"+row.uuid:s,c=J1($,0,__draftScope)?K1($,0,__draftScope,hO(__draftScope)):$[1],',
  },
  {
    file: portalChunk,
    role: "portal",
    name: "plugin-server-draft-initial-state",
    before: '[d,f]=Nt(c.currentStep,"introduction"),',
    after:
      '[d,f]=Nt(c.currentStep,row?.current_step??(row?.status==="rejected"?"pluginInfo":"introduction")),',
  },
  {
    file: portalChunk,
    role: "portal",
    name: "plugin-server-draft-progress",
    before: "[w,T]=Nt(c.touchedSteps,b),",
    after: "[w,T]=Nt(c.touchedSteps,row?.touched_steps??b),",
  },
  {
    file: portalChunk,
    role: "portal",
    name: "plugin-draft-mutations",
    before: "let ce=z===0,le=z===R.length-1,",
    after: `
  const __pluginQuery = wn();
  const __pluginNavigate = __directoryNavigate();
  const __pluginRequest = Le("Mutation error");
  const [__savedId, __setSavedId] = Nt(c.formData + ":id", row?.uuid);
  const __pending = g(false);
  const __savedIdRef = g(__savedId);
  const __pluginListKey = ["pluginSubmissions", { orgUuid: s }];
  function clearDraft() {
    for (const key of [...Object.values(c), c.formData + ":id"]) Ie.removeItem(_O + key);
  }
  async function writeDraft(status) {
    const values = { ...pE(m), submitted_via: "claude_ai", status,
      current_step: d, touched_steps: w };
    const id = __savedIdRef.current;
    const saved = await __pluginRequest(__pluginSubmissionUrl(s, id), {
      method: id ? "PATCH" : "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(values),
    });
    __savedIdRef.current = saved.uuid;
    __setSavedId(saved.uuid);
    __pluginQuery.setQueryData([...__pluginListKey, saved.uuid], saved);
    void __pluginQuery.invalidateQueries({ queryKey: __pluginListKey });
    return saved;
  }
  async function saveAndExit() {
    if (__pending.current) return;
    __pending.current = true;
    F(true);
    try {
      await writeDraft("draft");
      clearDraft();
      await __pluginNavigate({ to: i.home });
    } catch (error) {
      r(y(Z, { defaultMessage: "Failed to save the draft. Try again.", id: "claudex-directory-save-failed" }), { error });
    } finally {
      __pending.current = false;
      F(false);
    }
  }
  async function submitPlugin(data) {
    if (!render) return a(data);
    const id = __savedIdRef.current ?? (await writeDraft("draft")).uuid;
    let saved;
    try {
      saved = await __pluginRequest(__pluginSubmissionUrl(s, id), {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...pE(data), status: "pending" }),
      });
    } catch (error) {
      const confirmed = await __pluginRequest(__pluginSubmissionUrl(s, id), { method: "GET" }).catch(() => undefined);
      if (!confirmed || ["draft", "rejected"].includes(confirmed.status)) throw error;
      saved = confirmed;
    }
    void __pluginQuery.invalidateQueries({ queryKey: __pluginListKey, exact: true });
    clearDraft();
    return saved;
  }
  let ce=z===0,le=z===R.length-1,`,
  },
  {
    file: portalChunk,
    role: "portal",
    name: "plugin-submit-current-render",
    before: "he=N5($,49,r,a,d,ie,re,m,I,ee,s,f,v,T,B,async()=>{if(ee)return;",
    after: "he=async()=>{if(ee||__pending.current)return;",
  },
  {
    file: portalChunk,
    role: "portal",
    name: "plugin-submit-existing-draft",
    before: "let e=await a(m);B({event_key:ta.SUBMITTED,",
    after: "let e=await submitPlugin(m);B({event_key:ta.SUBMITTED,",
  },
  {
    file: portalChunk,
    role: "portal",
    name: "plugin-submit-preserve-feedback",
    before: "vO(s),u(!0)}",
    after: "vO(__draftScope),u(!0)}",
  },
  {
    file: portalChunk,
    role: "portal",
    name: "plugin-submit-bind-current-draft",
    before:
      'errorContext:{tags:{source:"plugin_directory_submission"}}})}})}),ge=N1($,63,ae,',
    after:
      'errorContext:{tags:{source:"plugin_directory_submission"}}})}})},ge=N1($,63,ae,',
  },
  {
    file: portalChunk,
    role: "portal",
    name: "plugin-success-original-confirmation",
    before:
      "if(l)return G1($,70,y(mO,{onSubmitAnother:ge,submissionsHref:i.home}));",
    after:
      "if(l&&render)return render(y(mO,{onSubmitAnother:row?()=>__pluginNavigate({to:i.newPlugin()}):()=>{__savedIdRef.current=void 0;__setSavedId(void 0);ge();},submissionsHref:i.home}));if(l)return G1($,70,y(mO,{onSubmitAnother:ge,submissionsHref:i.home}));",
  },
  {
    file: portalChunk,
    role: "portal",
    name: "plugin-original-save-control",
    before: "return G1($,105,y(Xr,{onSubmit:Se,onKeyDown:Ce,children:Me}))}",
    after:
      'const __form=y(Xr,{onSubmit:Se,onKeyDown:Ce,children:Me});return render?render(__form,y(nD,{kind:"plugin",onSave:saveAndExit})):__form;}',
  },
  {
    file: portalChunk,
    role: "portal",
    name: "mcp-listing-release-copy",
    before:
      /After review, approved servers appear at <dirLink>(?:claude\.ai|Claudex)\/directory<\/dirLink> for other (?:Claude|Claudex) organizations to install\./,
    after:
      "Publish approved servers to make them available in <dirLink>the directory</dirLink>.",
  },
  {
    file: portalChunk,
    role: "portal",
    name: "plugin-directory-discovery-copy",
    before:
      "Reviewed plugins are available for anyone to install from the marketplace.",
    after: "Published plugins appear in the directory.",
  },
  {
    file: portalChunk,
    role: "portal",
    name: "plugin-directory-discovery-message",
    before: 'id:"14c/QurJSL"',
    after: 'id:"claudex-directory-plugin-listing"',
  },
  {
    file: portalChunk,
    role: "portal",
    name: "plugin-service-terms-context",
    before: "rO=w(e=>{let $=J9(28),{formData:t,onChange:n,errors:r}=e,",
    after: `rO=w(e=>{let $=J9(28),{formData:t,onChange:n,errors:r}=e,__account=Qe().account,__hosted=__account?.claudex_directory_submissions===true,__termsUrl=__account?.claudex_directory_terms_url,__termsLabel={defaultMessage:"Terms of Service",id:"claudex-directory-terms-link"},__terms=__hosted?{defaultMessage:"By submitting, I agree to the {termsLink} and authorize Claudex to contact me about this plugin. If approved, the plugin listing may appear in the directory.",id:"claudex-directory-plugin-terms"}:nO.terms,`,
  },
  {
    file: portalChunk,
    role: "portal",
    name: "plugin-service-terms-url",
    before:
      "D=N0($,22,0)||($[22]=y(Z,{...nO.terms,values:{privacyLink:iO,termsLink:aO}})),",
    after:
      'D=__hosted?y(Z,{...__terms,values:{termsLink:__termsUrl?y(ve,{href:__termsUrl,external:!0,className:"text-secondary",children:y(Z,__termsLabel)}):y(Z,__termsLabel)}}):N0($,22,0)||($[22]=y(Z,{...nO.terms,values:{privacyLink:iO,termsLink:aO}})),',
  },
  {
    file: portalChunk,
    role: "portal",
    name: "plugin-source-review-copy",
    before:
      "Plugins are typically served via a GitHub repo. For each submission we will take the latest commit (tagged via SHA) and copy this into our official marketplace for serving after a security screening.",
    after: "Link to the GitHub repository that contains your plugin.",
  },
  {
    file: portalChunk,
    role: "portal",
    name: "plugin-source-review-message",
    before: 'id:"JfyKcDyUzk"',
    after: 'id:"claudex-directory-plugin-source"',
  },
  {
    file: portalChunk,
    role: "portal",
    name: "host-mcp-detail-author-capability",
    before: "function ST(e){let $=J9(51),{slug:t,canWrite:n}=e,",
    after:
      "function ST(e){let $=J9(51),{slug:t,canWrite:n}=e,__hosted=Qe().account?.claudex_directory_submissions===true,",
  },
  {
    file: portalChunk,
    role: "portal",
    name: "host-mcp-editor-actions",
    before: "let T=n&&(!o||s.editable_as_owner===!0),",
    after:
      'let T=n&&(!o||s.editable_as_owner===!0)&&(!__hosted||["draft","changes_requested"].includes(s.status)),',
  },
  {
    file: portalChunk,
    role: "portal",
    name: "original-plugin-detail",
    before: /export\{OO as ManagePortalPageBody(?:,[^}]+)?\};/,
    after: (matched) => `${originalForms}\nexport{__pluginSubmissionDetail};\n${matched}`,
  },
];

const sha = (source) => createHash("sha256").update(source).digest("hex");

function matchesSpec(file, source, spec) {
  if (spec.prefix && typeof file === "string" && !file.startsWith(spec.prefix)) {
    return false;
  }
  if (spec.includes) {
    for (const needle of spec.includes) {
      if (!source.includes(needle)) return false;
    }
  }
  return true;
}

function assertWritableDir(directory) {
  const real = fs.realpathSync(directory);
  if (real.split(path.sep).includes(".restore")) {
    throw Error("Recovered sources are immutable");
  }
  if (real.split(path.sep).join("/").includes("/work/official-18.35363.2")) {
    throw Error("Official 18.35363.2 source directory is immutable");
  }
  return real;
}

function toChunkIndex(dirOrIndex) {
  if (typeof dirOrIndex === "string") {
    const dir = assertWritableDir(dirOrIndex);
    const files = fs
      .readdirSync(dir)
      .filter((name) => name.endsWith(".js"))
      .sort();
    const map = new Map();
    for (const file of files) {
      map.set(file, fs.readFileSync(path.join(dir, file), "utf8"));
    }
    return {
      dir,
      files,
      map,
      get: (file) => map.get(file),
      has: (file) => map.has(file),
      set: (file, source) => {
        if (!map.has(file)) files.push(file);
        map.set(file, source);
      },
      entries: () => map.entries(),
    };
  }
  if (dirOrIndex instanceof Map) {
    const files = [...dirOrIndex.keys()]
      .filter((name) => name.endsWith(".js"))
      .sort();
    return {
      dir: null,
      files,
      map: dirOrIndex,
      get: (file) => dirOrIndex.get(file),
      has: (file) => dirOrIndex.has(file),
      set: (file, source) => {
        if (!dirOrIndex.has(file)) files.push(file);
        dirOrIndex.set(file, source);
      },
      entries: () => dirOrIndex.entries(),
    };
  }
  if (dirOrIndex && dirOrIndex.map instanceof Map) {
    return dirOrIndex;
  }
  throw Error("Expected a chunk directory path, Map, or ChunkIndex.");
}

function findUniqueChunk(index, spec) {
  const hits = [];
  for (const [file, source] of index.entries()) {
    if (matchesSpec(file, source, spec)) hits.push({ file, source });
  }
  if (hits.length !== 1) {
    throw Error(
      `Semantic directory submission chunk resolution failed (${spec.role}): expected 1 match, got ${hits.length}`,
    );
  }
  return hits[0];
}

function parseNamedExports(source) {
  const localToExport = new Map();
  for (const match of source.matchAll(/\bexport\s*\{([^}]*)\}(?!\s*from\b)/g)) {
    for (const part of match[1].split(",")) {
      const trimmed = part.trim();
      if (!trimmed) continue;
      const asMatch = /^([A-Za-z0-9_$]+)\s+as\s+([A-Za-z0-9_$]+)$/.exec(trimmed);
      if (asMatch) localToExport.set(asMatch[1], asMatch[2]);
      else if (/^[A-Za-z0-9_$]+$/.test(trimmed)) localToExport.set(trimmed, trimmed);
    }
  }
  return localToExport;
}

function resolveSharedImports(index) {
  const acctHit = findUniqueChunk(index, {
    role: "useAccount",
    prefix: "shared-",
    includes: ["Must call inside CurrentAccountProvider"],
  });
  const acctMatch =
    /([A-Za-z0-9_$]+)=\(\)=>\{let [A-Za-z0-9_$]+=[A-Za-z0-9_$]+\([A-Za-z0-9_$]+\);if\(![A-Za-z0-9_$]+\)throw [^;]+Must call inside CurrentAccountProvider/.exec(
      acctHit.source,
    );
  if (!acctMatch) {
    throw Error(`Could not resolve useAccount declaration in ${acctHit.file}`);
  }
  const acctExported = parseNamedExports(acctHit.source).get(acctMatch[1]);
  if (!acctExported) {
    throw Error(
      `Could not resolve exported useAccount symbol "${acctMatch[1]}" in ${acctHit.file}`,
    );
  }

  const navHit = findUniqueChunk(index, {
    role: "useNavigate",
    prefix: "vendor-all-",
    includes: ["from:n.from??"],
  });
  const navMatch =
    /function ([A-Za-z0-9_$]+)\([A-Za-z0-9_$]+\)\{let [A-Za-z0-9_$]+=[A-Za-z0-9_$]+\(\);return [A-Za-z0-9_$]+\([A-Za-z0-9_$]+=>[A-Za-z0-9_$]+\.navigate\(\{\.\.\.[A-Za-z0-9_$]+,from:/.exec(
      navHit.source,
    );
  if (!navMatch) {
    throw Error(`Could not resolve useNavigate declaration in ${navHit.file}`);
  }
  const navExported = parseNamedExports(navHit.source).get(navMatch[1]);
  if (!navExported) {
    throw Error(
      `Could not resolve exported useNavigate symbol "${navMatch[1]}" in ${navHit.file}`,
    );
  }

  return {
    account: { file: acctHit.file, exported: acctExported },
    navigate: { file: navHit.file, exported: navExported },
  };
}

function replaceUnique(source, before, after, name) {
  if (typeof before === "string") {
    const index = source.indexOf(before);
    if (index < 0 || source.indexOf(before, index + before.length) >= 0) {
      throw Error("Pinned directory submission anchor mismatch: " + name);
    }
    return (
      source.slice(0, index) + after + source.slice(index + before.length)
    );
  }
  if (before instanceof RegExp) {
    const flags = before.flags.includes("g") ? before.flags : before.flags + "g";
    const matches = [...source.matchAll(new RegExp(before.source, flags))];
    if (matches.length !== 1) {
      throw Error("Pinned directory submission anchor mismatch: " + name);
    }
    const match = matches[0];
    const replacement = typeof after === "function" ? after(match[0]) : after;
    return (
      source.slice(0, match.index) +
      replacement +
      source.slice(match.index + match[0].length)
    );
  }
  throw Error("Pinned directory submission unsupported anchor: " + name);
}

function detectRole(file, source) {
  for (const spec of chunkSpecs) {
    if (matchesSpec(file, source, spec)) return spec.role;
  }
  for (const spec of chunkSpecs) {
    if (file === spec.defaultFile) return spec.role;
  }
  return null;
}

function deriveRoleModule(role, source, shared) {
  let result = source;
  for (const rule of hostDirectorySubmissionsRules.filter(
    (r) => r.role === role,
  )) {
    result = replaceUnique(result, rule.before, rule.after, rule.name);
  }

  const acct = shared?.account ?? defaultSharedImports.account;
  const nav = shared?.navigate ?? defaultSharedImports.navigate;

  if (role === "layout" || role === "access") {
    return (
      `import {${acct.exported} as __directoryAccount} from "./${acct.file}";\n` +
      result
    );
  }
  if (role === "portal") {
    return (
      `import {${nav.exported} as __directoryNavigate} from "./${nav.file}";\n` +
      result
    );
  }
  return result;
}

export function deriveOfficialUiHostDirectorySubmissionsModule(
  file,
  source,
  ctx,
) {
  const role = detectRole(file, source);
  if (!role) return source;
  return deriveRoleModule(role, source, ctx?.shared);
}

export function applyOfficialUiHostDirectorySubmissions(dirOrIndex) {
  const index = toChunkIndex(dirOrIndex);
  const writableDir =
    typeof index.dir === "string" && index.dir.length > 0
      ? assertWritableDir(index.dir)
      : null;

  const shared = resolveSharedImports(index);

  const modules = chunkSpecs.map((spec) => {
    const { file, source } = findUniqueChunk(index, spec);
    if (writableDir) {
      const location = path.join(writableDir, file);
      if (fs.existsSync(location) && fs.lstatSync(location).isSymbolicLink()) {
        throw Error("Directory submission output symlink rejected");
      }
    }
    const output = deriveRoleModule(spec.role, source, shared);
    return {
      role: spec.role,
      file,
      output,
      inputSha256: sha(source),
      outputSha256: sha(output),
    };
  });

  for (const row of modules) {
    index.set(row.file, row.output);
    if (writableDir) {
      fs.writeFileSync(path.join(writableDir, row.file), row.output);
    }
  }

  return {
    revision: hostDirectorySubmissionsRevision,
    modules: modules.map(({ role, file, inputSha256, outputSha256 }) => ({
      file,
      originalSha256:
        hostDirectorySubmissionsOriginalHashes[file] ?? inputSha256,
      inputSha256,
      outputSha256,
      rules: hostDirectorySubmissionsRules
        .filter((rule) => rule.role === role)
        .map((rule) => rule.name),
    })),
  };
}
