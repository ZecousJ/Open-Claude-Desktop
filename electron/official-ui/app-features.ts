const OFFICIAL_18_SUPPORTED_FEATURES = [
  "customShortcuts",
  "shortcutPlaces",
  "closeShortcuts",
  "setModelCodeMarker",
  "remoteFileDownload",
  "keptWorktreeDiscardRemote",
  "artifactApps",
  "dunMartin",
  "chillingSlothFolderlessStart",
  "chillingSlothPreviewVmStartChecked",
  "saveWithoutAsking",
  "trustedFolders",
  "cedarLedger",
  "ccdPreferredBrowser",
  "ccdMcpReconnectConnected",
  "ccdTaskDeleteStopsRuns",
  "ccdPluginRemoveByInstall",
  "computerUseLocal",
  "computerUseCodeTab",
  "prMergeExpectedHead",
  "bootPlaceholderBottom",
  "coworkDeclaredUrls",
  "rewindToImageAlone",
  "codeTabBrowseFolders",
  "codeComputerUseCard",
  "sshFolderEntries",
  "coworkScheduledRunWaits",
  "coworkMemorySwitchAtLaunch",
  "cascadeKeepsUnlisted",
  "ccdStartsOnIntent",
  "appMessages",
  "appViewReports",
  "coworkConnectorToken",
  "epitaxyMcpApps",
  "epitaxyMcpAppPane",
  "desktopHome",
] as const;

const OFFICIAL_18_UNAVAILABLE_FEATURES = [
  "firstStartStatus",
  "unsendNamesMessage",
  "unsendBehindATurn",
  "unsendKeepsOtherWork",
  "severalSideChats",
  "tearOffHalo",
  "movedMenuKeys",
  "starryFogStart",
  "starryFogReach",
  "fabledGlacier",
  "fabledGlacierSets",
  "sessionAttributionProject",
  "partnerApprovalCall",
  "brightDusk",
  "slateWren",
  "sableOtter",
  "hushedHeron",
  "telescopeBridge",
  "directSave",
  "lowDataDownloadPause",
  "distantLedger",
  "androidEmulatorDelete",
  "androidEmulatorErase",
  "simulatorAndroidQuitShortcut",
  "iosSimulatorDebugToolsOff",
  "androidEmulatorDebugToolsOff",
  "simulatorSessionScope",
  "simulatorScreenshotFlight",
  "velvetFlame",
  "frolickingThistle",
  "coworkFileCheckInForce",
  "snugglyPeach",
  "eagerCookie",
  "dapperFinch",
  "goofyStar",
  "gentleQuince",
  "cloudSessionMentions",
  "modeOnceHostIsRead",
  "jollyOrigami",
  "mossyLadle",
  "tandemLedger",
  "draftPluginBand",
  "quietOrchard",
  "louderPenguin",
  "officeHandoffDeviceSigning",
  "bootstrapConfig",
  "chatIn3p",
  "selfHostedSessions",
  "selfHostedCowork",
  "chatCodeExecution",
  "wslRoutines",
  "humbleSky",
  "violinBow",
  "violinBowHomeSettings",
  "coworkThinkingInSend",
  "sideSessions",
  "sideSessionProposalPicks",
  "sideSessionProposalWorktreePick",
  "sideSessionOfferCloudStart",
  "btwChildSessions",
  "nestedArchiveKeepsFamily",
  "ccdConnectorTools",
  "ccdTeleportSnapshot",
] as const;

export function applyOfficial18AppFeatures(
  features: Record<string, { status: string; [key: string]: unknown }>,
  options: {
    platform?: NodeJS.Platform;
    nativeQuickEntry?: boolean;
    voiceShortcut?: boolean;
    multiAccount?: boolean;
  } = {},
) {
  const platform = options.platform ?? process.platform;
  delete features.chatTab;
  delete features.rubberDuck;
  for (const key of OFFICIAL_18_SUPPORTED_FEATURES) {
    features[key] =
      key === "remoteFileDownload"
        ? { status: "supported", setting: "all" }
        : { status: "supported" };
  }
  for (const key of OFFICIAL_18_UNAVAILABLE_FEATURES) {
    features[key] = { status: "unavailable" };
  }
  const nativeQuickEntry = options.nativeQuickEntry ?? platform === "darwin";
  const voiceShortcut = options.voiceShortcut ?? false;
  features.wakeScheduler = { status: "unavailable" };
  if (typeof options.multiAccount === "boolean") {
    features.multiAccount = { status: options.multiAccount ? "supported" : "unavailable" };
  }
  features.nativeQuickEntry = { status: nativeQuickEntry ? "supported" : "unavailable" };
  features.quickEntryDictation = { status: voiceShortcut ? "supported" : "unavailable" };
  features.customQuickEntryDictationShortcut = features.quickEntryDictation;
  features.desktopHome = { status: "supported" };
  features.sshBrowserPane = { status: "supported" };
  features.ccdPromptSuggestionsSetting = { status: "supported" };
  if (platform === "win32") {
    features.wslLocalFiles = { status: "supported" };
    features.wslPreview = { status: "supported" };
  }
  return features;
}
