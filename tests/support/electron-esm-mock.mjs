import Module from "node:module";

const electronEsmSource = `
export const app = {
  getPath: (name) => "/tmp/mock-" + name,
  getAppPath: () => "/Users/zecous/Developer/Claudex",
  getAppMetrics: () => [],
  getVersion: () => "0.0.88",
  getName: () => "Claudex",
  getLocale: () => "en-US",
  isPackaged: false,
  isReady: () => true,
  whenReady: async () => {},
  on() {},
  once() {},
  removeListener() {},
};
export const autoUpdater = { on() {}, once() {}, removeListener() {}, checkForUpdates() {}, quitAndInstall() {}, setFeedURL() {} };
export const netLog = { startLogging: async () => {}, stopLogging: async () => "", currentlyLogging: false };
export const crashReporter = { start() {}, addExtraParameter() {}, removeExtraParameter() {}, getLastCrashReport: () => null, getUploadedReports: () => [] };
export const contentTracing = { startRecording: async () => {}, stopRecording: async () => "" };
export const utilityProcess = { fork: () => ({ on() {}, kill() {}, postMessage() {} }) };
export const dialog = {
  showMessageBox: async () => ({ response: 0 }),
  showOpenDialog: async () => ({ canceled: true, filePaths: [] }),
  showSaveDialog: async () => ({ canceled: true }),
  showErrorBox() {},
};
export const Menu = { getApplicationMenu: () => null, buildFromTemplate: () => ({ popup() {} }), setApplicationMenu() {} };
export const MenuItem = class {};
export class MessageChannelMain {
  constructor() {
    this.port1 = { close() {}, on() {}, start() {}, postMessage() {} };
    this.port2 = { close() {}, on() {}, start() {}, postMessage() {} };
  }
}
export const nativeTheme = {
  shouldUseDarkColors: false,
  shouldUseHighContrastColors: false,
  themeSource: "system",
  on() {},
  off() {},
  removeListener() {},
};
export const nativeImage = { createFromPath: () => ({ isEmpty: () => false }), createFromBuffer: () => ({ isEmpty: () => false }), createEmpty: () => ({ isEmpty: () => true }) };
export const powerMonitor = { on() {}, off() {}, removeListener() {}, getSystemIdleTime: () => 0, isOnBatteryPower: () => false };
export const powerSaveBlocker = { start: () => 1, stop() {}, isStarted: () => false };
export const globalShortcut = { register: () => true, unregister() {}, unregisterAll() {}, isRegistered: () => false };
export const shell = { showItemInFolder() {}, openPath: async () => "", openExternal: async () => {}, trashItem: async () => {} };
export const systemPreferences = { getMediaAccessStatus: () => "granted", askForMediaAccess: async () => true, isTrustedAccessibilityClient: () => true };
export const ipcMain = { on() {}, once() {}, handle() {}, removeListener() {}, removeHandler() {} };
export const ipcRenderer = { on() {}, once() {}, send() {}, invoke: async () => null, removeListener() {} };
export const contextBridge = { exposeInMainWorld() {} };
export const screen = { getPrimaryDisplay: () => ({ workArea: { x: 0, y: 0, width: 1440, height: 900 }, bounds: { x: 0, y: 0, width: 1440, height: 900 }, scaleFactor: 2 }), getAllDisplays: () => [], getCursorScreenPoint: () => ({ x: 0, y: 0 }), on() {}, removeListener() {} };
export const session = { fromPartition: () => ({}), defaultSession: {} };
export const clipboard = { readText: () => "", writeText() {}, readImage: () => ({ isEmpty: () => true }), writeImage() {} };
export class ClipboardItem {}
export const safeStorage = { isEncryptionAvailable: () => false, encryptString: (s) => Buffer.from(s), decryptString: (b) => b.toString() };
export const desktopCapturer = { getSources: async () => [] };
export const net = { fetch: globalThis.fetch, request: () => ({}) };
export const protocol = { handle() {}, registerSchemesAsPrivileged() {} };
export const webContents = { getAllWebContents: () => [], fromId: () => null };
export const Notification = Object.assign(function() {}, { isSupported: () => false });
export class Tray { on() {} setToolTip() {} setContextMenu() {} destroy() {} }
export class View { addChildView() {} removeChildView() {} setBounds() {} setVisible() {} }
export class BaseWindow {}
export class WebContentsView { constructor() { this.webContents = { on() {}, destroy() {}, close() {} }; } setBounds() {} setVisible() {} }
export class BrowserView {}
export class BrowserWindow {
  static fromWebContents() { return null; }
  static fromId() { return null; }
  static getAllWindows() { return []; }
  static getFocusedWindow() { return null; }
}
export default {
  app, autoUpdater, netLog, crashReporter, contentTracing, utilityProcess, dialog, Menu, MenuItem,
  MessageChannelMain, nativeTheme, nativeImage, powerMonitor, powerSaveBlocker, globalShortcut, shell,
  systemPreferences, ipcMain, ipcRenderer, contextBridge, screen, session, clipboard, ClipboardItem,
  safeStorage, desktopCapturer, net, protocol, webContents, Notification, Tray, View, BaseWindow,
  WebContentsView, BrowserView, BrowserWindow,
};
`;

Module.registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === "electron") {
      return { url: "mock:electron", shortCircuit: true };
    }
    return nextResolve(specifier, context);
  },
  load(url, context, nextLoad) {
    if (url === "mock:electron") {
      return { format: "module", source: electronEsmSource, shortCircuit: true };
    }
    return nextLoad(url, context);
  },
});
