/**
 * The first native answers (initial states recorded from the official app and
 * a few window calls), for operations no domain module claims yet. Each
 * domain module that takes an operation over makes its line here dead; the
 * file shrinks as electron/official-ui/native/*.ts grows.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import * as electron from "electron";
import type { BrowserWindow } from "electron";
import type { AdapterContext } from "../api/context";
import { NativeRefusal } from "./host";

export function legacyAnswers(
  callerWindow: () => BrowserWindow,
  ctx: AdapterContext,
  features: unknown,
) {
  const unsupported = new Set<string>();
  const theme = () => {
    const mode = ctx.settings().theme;
    const resolved = mode === "system" ? (electron.nativeTheme?.shouldUseDarkColors ? "dark" : "light") : mode;
    return { theme: resolved, themeMode: mode, chatFont: "system" };
  };
  const startedAt = Date.now();
  const read = (channel: string, args: unknown[] = []): unknown => {
    const window = callerWindow();
    const operation = channel.split("_$_").slice(-2).join(".");
    const has = (...names: string[]) => names.includes(operation);
    const includes = (part: string) => channel.includes(part);
    if (channel.endsWith("AppFeatures_$_getSupportedFeatures")) return features;
    if (channel.endsWith("AppPreferences_$_getPreferences")) return theme();
    if (channel.endsWith("AppPreferences_$_setPreference")) return undefined; // theme and font follow Claudex settings for now
    if (includes("LocalAgentModeSessions_$_getAll") || includes("LocalSessions_$_getAll")) return [];
    if (includes("LocalAgentModeSessions_$_getSessionList")) return { sessions: [], restPending: false };
    if (includes("LocalSessions_$_getSessionList")) return { sessions: [], loadGeneration: 1, archivedPending: false };
    if (includes("WindowState_$_compositing_$store$_getState")) return { software: false };
    if (includes("WindowState_$_systemContrast_$store$_getState")) return { more: Boolean(electron.nativeTheme?.shouldUseHighContrastColors) };
    if (includes("WindowState_$_deviceLink_$store$_getState")) return { appStartedMs: Date.now(), connected: false, recentGaps: [] };
    if (includes("PagePopups_$_pagePopup_$store$_getState")) return { watched: false, up: false, changes: 0 };
    if (includes("ManagedConfig_$_managedRendererConfig_$store$_getState")) return { deploymentMode: "1p" };
    if (includes("CliSessionImport_$_cliImport_$store$_getState")) return { seq: 0, stage: "closed" };
    if (includes("LocalAgentModeSessions_$_sessionsBridgeStatus_$store$_getState")) return { conflict: false, dispatchAgentName: null };
    if (includes("Launch_$_activeServers_$store$_getState")) return [];
    if (
      includes("Simulator_$_attachment_$store$_getState") ||
      includes("Simulator_$_debugAttaching_$store$_getState") ||
      includes("Simulator_$_setupNotice_$store$_getState") ||
      includes("Simulator_$_debugToolsNotAllowed_$store$_getState") ||
      includes("Simulator_$_androidCliLicenseNotes_$store$_getState")
    ) return [];
    if (includes("OfficeAddinFiles_$_connectedFilesState_$store$_getState")) return { files: [], isFeatureEnabled: false };
    if (includes("GrandPrix_$_grandPrixStatus_$store$_getState")) return { paired: {}, installed: {}, displayNames: {}, iconDataUris: {} };
    if (includes("ViolinFret_$_violinFretStatus_$store$_getState")) return { available: false, choice: "unset" };
    if (includes("ClaudeVM_$_apiReachability_$store$_getState")) return { reachability: "unknown", willTryRecover: false };
    if (includes("ClaudeVM_$_hostIPv6Notice_$store$_getState")) return "none";
    if (includes("ClaudeVM_$_edrExtensionNotice_$store$_getState")) return { kind: "none", run: 0 };
    if (includes("ClaudeVM_$_guestDiskFull_$store$_getState")) return false;
    if (includes("FizzyFrost_$_state_$store$_getState")) return { phase: "idle" };
    if (
      includes("FizzyFrost_$_loginRequests_$store$_getState") ||
      includes("FizzyFrost_$_connectPrompts_$store$_getState")
    ) return [];
    if (includes("_$store$_getState")) return null;
    if (operation.startsWith("Buddy.")) {
      throw new NativeRefusal("unavailable", "Apple Watch / Buddy is not supported on this host.");
    }
    if (has("BuddyBleTransport.reportState", "BuddyBleTransport.rx", "BuddyBleTransport.log", "ContentStampReporter.report", "DesktopIntl.requestLocaleChange", "WebBuild.reportCommitHash", "LocalSessions.setAvailableCodeModels", "LocalSessions.setAccountBranchPrefix", "LocalSessions.setCodeSettingAvailability", "ClaudeVM.setApiReachabilityProbeEnabled", "LocalSessions.setSessionVisibility", "Launch.setRoutedLinkConfirmReady", "Auth.signInCheckDone", "LateBranchHint.expectBranchHint", "LateBranchHint.provideBranchHint", "PagePopups.close", "FizzyFrost.check", "WindowControl.reportRailPlaceholder", "WindowControl.reportHeldThemeMode", "WindowControl.reportUnsavedWork", "WindowControl.reportUnsavedWorkItems", "WindowControl.reportUnsavedWorkCount", "WindowControl.reportGoMenuPageItem"))
      return undefined;
    if (has("FizzyFrost.start", "FizzyFrost.startForCard")) return { result: "unavailable" };
    if (has("FizzyFrost.openApprovalLink", "FizzyFrost.openApproval")) return { opened: false };
    if (has("FizzyFrost.denyApproval", "FizzyFrost.takeOtherRoad")) return { denied: false };
    if (has("LeanReloadQuery.isDue", "WindowControl.reportTitleRowCenter")) return false;
    if (has("Auth.signInChecksWanted", "WindowState.getCuDockHolder", "WindowControl.getPageCodeBytes", "WindowControl.getPageMemoryMib")) return null;
    if (has("WindowControl.getPageProcessAgeMs")) return Math.max(0, Date.now() - startedAt);
    if (has("WindowControl.replacePageProcess", "WindowControl.replacePageProcessAsAsked", "WindowControl.replacePageProcessOnShow")) return "busy";
    if (has("LocalAgentModeSessions.getDefaultWorkspaceFolders", "LocalAgentModeSessions.getManagedAskToolNames", "LocalAgentModeSessions.listLocalSkills", "LocalAgentModeSessions.getLocalSkillFiles", "Launch.getAllSessionPreviewTabs")) return [];
    if (has("ClaudeVM.isHostLoopModeEnabled", "ClaudeVM.isHostLoopDevOverrideActive", "WindowState.getKeptHidden")) return false;
    if (has("ClaudeVM.getDownloadStatus")) return "not_started";
    if (has("ClaudeVM.getRunningStatus")) return "stopped";
    if (has("DesktopInfo.getSystemInfo")) return { platform: process.platform, arch: process.arch, osVersion: os.release(), appVersion: ctx.appVersion };
    // Window controls the page draws where the native title bar is hidden.
    if (has("WindowControl.close")) { window.close(); return undefined; }
    if (has("WindowControl.focus")) { window.focus(); return undefined; }
    if (has("WindowControl.show", "WindowControl.resize")) {
      if (window.isMinimized()) window.restore();
      window.show();
      return undefined;
    }
    if (channel === "artifact-window-open-gate:state") return { active: false };
    if (has("WindowState.getFullscreen")) return window.isFullScreen();
    if (has("LocalAgentModeSessions.getBridgeConsent")) return false;
    if (has("WindowState.getZoomFactor")) return window.webContents.getZoomFactor();
    if (has("LocalSessions.getLocalMcpServers", "LocalSessions.getSessionCliMcpServers", "LocalSessions.getRemoteBrowserCards", "LocalSessions.getAgents", "LocalSessions.getSSHConfigs", "LocalSessions.getSSHHostToolGrants")) return [];
    if (has("LocalSessions.getContextUsage", "LocalSessions.getDefaultEffort", "Resources.getProjectFileListIfChanged", "DesktopInfo.getDefaultBrowserName", "CoworkUserFiles.getInfo")) return null;
    if (has("Extensions.isExtensionsEnabled", "MCP.isLocalDevMcpEnabled", "CoworkFilePreview.isOpenInDefaultAppEnabled", "CoworkFilePreview.isEnabled")) return false;
    if (has("LocalSessions.setThinkingSummariesWanted", "LocalSessions.setBackgroundTasksShortcutArmed", "LocalSessions.setFocusedSession", "LocalAgentModeSessions.setFocusedSession", "LocalSessions.prewarmAuth", "LocalSessions.mossyLadleReady", "RendererMemoryReporter.report", "RendererMemoryReporter.pageStarted", "Resources.setFindInPageClaimed", "CoworkArtifacts.askTypedArtifactViewCover", "CustomPlugins.refreshOrgMarketplaces", "QuickEntry.submissionReceived", "QuickEntry.submissionTaken", "MenuEvents.editCommandUnclaimed", "CCDScheduledTasks.ackEvent", "CCDScheduledTasks.releaseDispatchClaim", "CoworkScheduledTasks.ackEvent", "CoworkScheduledTasks.releaseDispatchClaim"))
      return undefined;
    if (has("LocalSessions.getGhAvailability", "LocalSessions.getSessionGhAvailability"))
      return { available: false, ghMissing: true, signedOut: false };
    if (has("CCDScheduledTasks.getAllScheduledTasks", "CoworkScheduledTasks.getAllScheduledTasks", "CoworkArtifacts.getAllArtifacts", "CoworkArtifacts.getStartableArtifactTypes", "LocalSessions.getInstalledEditors", "ComputerUseTcc.listAlwaysAllowedApps")) return [];
    if (has("Launch.getPreviewTabs")) return { tabs: [], activeTabId: "" };
    if (has("WindowManager.RegisterWindow", "WindowManager.UnregisterWindow")) return true;
    if (has("Launch.setPreviewLinkRouting", "CCDScheduledTasks.setEventAckSupported", "CCDScheduledTasks.setHostRunsSupported", "CCDScheduledTasks.markListenerReady", "LocalSessions.replaceEnabledMcpTools", "LocalSessions.replaceRemoteBrowserCards", "Resources.setFocusedCwd", "FindInPageProvider.setProviderActive", "FindInPageProvider.pageLeft", "LocalSessions.setVisibility"))
      return undefined;
    if (has("LocalSessions.getSSHHostCommands")) return { entries: [] };
    if (has("LocalSessions.getSupportedCommands", "LocalSessions.getModCommands", "LocalSessions.listWslDistros", "LocalSessions.getServedConnectorCalls")) return [];
    if (has("HistoryImport.getImportCapabilities"))
      return { remotePull: false, remotePullConfigured: false, localZip: false, localSessions: false, sessionExport: false, hostLoopRequired: false, cliUpdateRequired: false, hasImportableSessions: false, local1PSessionCount: 0 };
    if (has("LocalAgentModeSessions.getDirectMcpServerStatuses", "Extensions.getInstalledExtensionsWithState", "PluginBridgeMcp.listServers", "CoworkSpaces.getRemoteSessionSpaces", "CoworkSpaces.getAllSpaces", "LocalPlugins.getDownloadedRemotePlugins", "LocalPlugins.getPluginsKeptAway", "LocalSessions.getRecentFolders")) return [];
    if (has("CliSessionImport.claimMenuStart", "WindowControl.setIncognitoMode", "CoworkScheduledTasks.setEventAckSupported", "CoworkScheduledTasks.markListenerReady", "WindowVibrancy.showUnderSidebar", "WindowVibrancy.clear", "WindowControl.setTrafficLightPosition"))
      return undefined;
    if (has("LocalAgentModeSessions.getSessionMissReason")) return { reason: "not_found" };
    if (has("LocalSessions.getImageHandleToken")) return null;
    if (has("HistoryImport.getAutoImportStatus")) return { enabled: false, running: false };
    if (has("LimitAutoResume.getLimitAutoResumeState")) return { seq: 0, hostOwns: false, windows: [] };
    if (has("LocalSessions.resolveSessionFile")) return null;
    if (has("DeviceRegistry.getLocalDeviceInfo")) return { deviceId: "00000000-0000-4000-8000-000000000000", platform: process.platform, displayName: os.hostname(), homePath: os.homedir() };
    if (has("MainWindowTitleBar.titleBarReady", "MainWindowTitleBar.firstPaintPresented", "DeviceRegistry.noteRegistrationOutcome", "OsEntryPlaces.report")) return undefined;
    if (has("LocalSessions.getBusyShellPtyKeys")) return { live: [], busy: [], unknown: [], probed: false };
    if (has("LocalSessions.getCodeStats")) return null;
    if (has("ForgeState.getForgeStateSnapshot")) return [];
    if (has("ForgeState.setForgeStateVisibleKeys")) return undefined;
    if (has("DeviceRegistry.getAvailability")) return { available: false, isHardwareBacked: false, reason: "no_tpm" };
    if (has("DeviceStorage.getFreeDiskSpace")) { const stat = fs.statfsSync(electron.app.getPath("userData")); return stat.bavail * stat.bsize; }
    if (has("FileSystem.getSystemPath")) return electron.app.getPath("home");
    if (includes("WindowControl_$_report") || includes("Account_$_setAccountDetails") || includes("Account_$_activeAccountChanged") || includes("RendererMemoryTelemetry_$_report") || includes("DesktopIntl_$_setLocale"))
      return undefined;
    if (has("LocalAgentModeSessions.getSupportedCommands", "LocalPlugins.getPlugins", "CustomPlugins.listMarketplaces")) return [];
    void args;
    unsupported.add(channel);
    throw new Error(`Native host adapter is not configured: ${operation}`);
  };
  // The op "Domain.method" as the channel suffix the checks above were written against.
  return (op: string, args: unknown[]) => {
    const dot = op.indexOf(".");
    const channel = dot < 0 ? op : `$eipc_message$_legacy_$_ns_$_${op.slice(0, dot)}_$_${op.slice(dot + 1)}`;
    return read(channel, args);
  };
}
