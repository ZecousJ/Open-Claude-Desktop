import { localEdition } from "./edition";
import { restoreLocalProvider } from "./local-provider";
import { unsavedWorkDialog } from "../official-ui/native/unsaved-work";
import { flushPendingUiState } from "../official-ui/api/state";
import { reserveLoopbackPort } from "../loopback-ports";
import { savedAccountUiPorts } from "../official-ui/account-browser-storage";
import { createIncognitoRetirement } from "./incognito-retirement";
import {
  finishOfficialWindowActivation,
  OfficialWindowCreationCancelled,
} from "../official-ui/staged-window";
import { installSupportLogging } from "../support/support-log";
import { desktopConnectorLink } from "../../shared/connector-links";
import { parseDeepLink } from "../../shared/deep-links";
import { parseEmailLink } from "../../shared/email-link";
import { hostedUiUrl } from "./hosted-ui";
import { remoteAccountsFor } from "../account/remote-mode";
import { installAppMenu, menuLocale } from "./app-menu";
import { nativeTranslator } from "./native-i18n";
import { quitBusyChoice, quitBusyDialog } from "./quit-dialog";
import { quitConfirmation } from "./quit-confirmation";
import { runShutdown } from "./shutdown";
import { hostPowerHistory } from "./host-power";
import { setExtraPageUrl } from "../extra-pages";
import {
  migrateLocalStorage,
  startIdleRefresh,
  startUiPacks,
  uiPacksActive,
  uiPageUrl,
} from "../ui-pack/launch";
import { steppedZoomLevel } from "./window-zoom";
import { readMainWindowState } from "./main-window-state";
import {
  savedOfficialLocale,
  savedOfficialTheme,
  showOfficialStartupShell,
  writeOfficialBootSurface,
} from "./official-startup-shell";
import { takeStealthWindow } from "../updates/stealth-window";
import { startFindInPage } from "./find-in-page-main";
import {
  cancelRelaunchToUpdate,
  prepareWindowsUpdateForQuit,
  setUpdateQuitInProgress,
} from "../updates/launch";
import {
  app,
  dialog,
  nativeTheme,
  powerMonitor,
  protocol,
  session,
} from "electron";
import path from "node:path";
import { officialLocaleMessages } from "../official-ui/locale";
import { Accounts } from "../account/accounts";
import { loadOperatorConfig } from "../../server/operator-config";
import { restoreRemoteAccount } from "../remote/host";
import { mainState } from "./main-state";
import { register } from "./ipc-register";
import {
  bindPendingDeepLink,
  createWindow,
  deliverPendingDeepLink,
  setZoomLevel,
  showMainWindow,
} from "./main-window";
import {
  createOfficialWindow,
  officialAppWindows,
  officialUiE2e,
  officialUiRoot,
  prepareOfficialUiQuit,
  requestOfficialSupportBundle,
} from "../official-ui/window";
import {
  activatedListeners,
  deactivatingListeners,
  desktopCredentials,
  artifactPreviews,
  dirname,
  mainWindowFile,
  captureSessionStacks,
  integration,
  emailLinkWindows,
  sendTo,
  appWindows,
  sendCommand,
  push,
  ctx,
  lifecycle,
} from "../main";

export function dispatchProtocolArgv(
  argv: readonly string[],
  handlers: {
    openEmailLink: (href: string) => boolean;
    openConnectorLink: (href: string) => unknown;
    openDeepLink: (href: string) => boolean;
  },
): boolean {
  if (argv.some(handlers.openEmailLink)) return true;
  const href = argv.find((arg) => desktopConnectorLink(arg));
  if (href) {
    void handlers.openConnectorLink(href);
    return true;
  }
  return argv.some(handlers.openDeepLink);
}

/** The single instance: links, lifecycle and the first window. */
export function startApp() {
  let quitWhenIdle: ReturnType<typeof setInterval> | undefined;
  const openEmailLink = (href: string) => {
    const link = parseEmailLink(href);
    if (!link) return false;
    const owner = emailLinkWindows.owner(link.request_id);
    if (owner && !owner.isDestroyed()) {
      if (owner.isMinimized()) owner.restore();
      owner.show();
      owner.focus();
      sendTo(owner, { type: "email-sign-in-link", link });
    } else if (!mainState.activeAccount) {
      if (
        !app.isReady() ||
        !mainState.window ||
        mainState.window.isDestroyed()
      ) {
        mainState.pendingEmailLink = href;
        if (app.isReady()) void showMainWindow();
      } else {
        void showMainWindow().then(() => {
          if (mainState.window && !mainState.window.isDestroyed())
            sendTo(mainState.window, { type: "email-sign-in-link", link });
        });
      }
    }
    return true;
  };
  const openConnectorLink = async (href: string) => {
    const connector = desktopConnectorLink(href);
    if (!connector) return;
    if (!app.isReady() || !mainState.window || mainState.window.isDestroyed()) {
      mainState.pendingConnectorLink = connector;
      if (app.isReady()) await showMainWindow();
    } else {
      await showMainWindow();
      sendTo(mainState.window, { type: "connector-link", connector });
    }
  };
  const deliverDeepLink = () =>
    deliverPendingDeepLink().catch(() => {
      console.warn("The desktop link could not be opened.");
    });
  const openDeepLink = (href: string) => {
    const link = parseDeepLink(href);
    if (!link) return false;
    const activation = mainState.activeAccount
      ? mainState.accountRetirement.accountActivationIdentity
      : undefined;
    mainState.pendingDeepLink = { href, link, activation };
    if (mainState.started && (activation === undefined || !mainState.accountRetirement.accountRetiring))
      void showMainWindow().then(deliverDeepLink, () => {
        console.warn("The desktop link window could not be opened.");
      });
    return true;
  };
  app.on("open-url", (event, href) => {
    event.preventDefault();
    if (openEmailLink(href)) return;
    if (desktopConnectorLink(href)) void openConnectorLink(href);
    else openDeepLink(href);
  });
  const protocolHandlers = {
    openEmailLink,
    openConnectorLink,
    openDeepLink,
  };
  app.on("second-instance", (_event, argv) => {
    if (!dispatchProtocolArgv(argv, protocolHandlers)) void showMainWindow();
  });
  if (process.platform !== "darwin") {
    const startupProtocolArgs = process.argv
      .slice(app.isPackaged ? 1 : 2)
      .filter((arg) => /^claudex:\/\//i.test(arg));
    if (startupProtocolArgs.length > 0) {
      dispatchProtocolArgv(startupProtocolArgs, protocolHandlers);
    }
  }
  app.whenReady().then(async () => {
    const perfTrace = process.env.CLAUDEX_PERF_TRACE === "1";
    const perfMark = (label: string) => {
      if (perfTrace) console.log(`[perf] start-app ${label}: uptime=${Math.round(process.uptime() * 1000)}ms`);
    };
    perfMark("app-ready");
    // An e2e run stays in the background: no Dock icon, never the active app.
    if (officialUiE2e() && process.platform === "darwin") {
      app.setActivationPolicy("accessory");
      app.dock?.hide();
    }
    captureSessionStacks(session.defaultSession);
    installSupportLogging(app.getPath("logs"));
    let startupShell: ReturnType<typeof showOfficialStartupShell>;
    try {
      const savedWindow = readMainWindowState(mainWindowFile());
      mainState.zoomLevel = savedWindow?.zoomLevel ?? 0;
      for (const port of savedAccountUiPorts(app.getPath("userData"))) reserveLoopbackPort(port);
      if (!localEdition && app.isPackaged && !officialUiE2e() && !process.env.CLAUDEX_DATA_DIR)
        app.setAsDefaultProtocolClient("claudex");
      protocol.handle("claudex-preview", (request) =>
        artifactPreviews.response(request.url, request.method),
      );
      integration.start();
      powerMonitor.on("suspend", () => hostPowerHistory.suspend());
      powerMonitor.on("resume", () => {
        const sleep = hostPowerHistory.resume();
        if (sleep) push({ type: "slept", suspendedAt: sleep.fromMs, wakeAt: sleep.toMs });
      });
      mainState.accounts = new Accounts(app.getPath("userData"));
      mainState.operatorConfig = loadOperatorConfig(app.getPath("userData"));
      const remoteAccounts = localEdition ? undefined : remoteAccountsFor(
        app.getPath("userData"),
        desktopCredentials.cipher,
        desktopCredentials.root,
      );
      mainState.remoteAccounts = remoteAccounts;
      const savedSession = !officialUiE2e()
        ? remoteAccounts?.file.load()
        : undefined;
      const restoredVisibility = savedSession && savedSession.baseUrl === remoteAccounts?.baseUrl
        ? takeStealthWindow(app.getPath("userData")) : undefined;
      const loginLaunch = process.platform === "darwin" &&
        app.getLoginItemSettings().wasOpenedAtLogin;
      const hiddenAtLogin = loginLaunch && !mainState.pendingDeepLink &&
        !mainState.pendingEmailLink && !mainState.pendingConnectorLink;
      const visibility = hiddenAtLogin
        ? { visible: false, minimized: false }
        : restoredVisibility;
      let retryOfficialWindow = () => {};
      if (remoteAccounts && savedSession?.baseUrl === remoteAccounts.baseUrl && remoteAccounts.hasAccounts) {
        const profile = path.join(app.getPath("userData"), "profiles", savedSession.accountId);
        nativeTheme.themeSource = savedOfficialTheme(profile) ?? "dark";
        const root = officialUiRoot();
        startupShell = showOfficialStartupShell({
          root,
          state: savedWindow,
          profile,
          locale: () => {
            const loc = savedOfficialLocale(profile, root);
            return { locale: loc, messages: officialLocaleMessages(root, loc) };
          },
          zoom: mainState.zoomLevel,
          visibility,
          retry: () => retryOfficialWindow(),
          quit: () => app.quit(),
        });
      }
      try {
        if (remoteAccounts) await restoreRemoteAccount(ctx, remoteAccounts, lifecycle);
        else await restoreLocalProvider();
      } catch (error) {
        console.error(
          "Saved account session could not be restored:",
          error instanceof Error ? error.message : String(error),
        );
      }
      register();
      bindPendingDeepLink();
      deactivatingListeners.add(() => {
        if (mainState.pendingDeepLink?.activation !== undefined)
          mainState.pendingDeepLink = undefined;
      });
      activatedListeners.add(() => {
        bindPendingDeepLink();
        const signIn = mainState.window;
        const account = mainState.activeAccount;
        const store = mainState.store;
        const generation = mainState.accountRetirement.accountActivationIdentity;
        const current = () =>
          !!account &&
          mainState.activeAccount?.id === account.id &&
          mainState.store === store &&
          mainState.accountRetirement.accountActivationIdentity === generation &&
          mainState.accountRetirement.accountRetiring === false;
        void finishOfficialWindowActivation({
          create: () => createOfficialWindow(),
          previous: signIn,
          main: () => mainState.window,
          current,
          close: (win) => win.close(),
          reportFailure: (error) => {
            console.error("Official interface could not be opened:", error);
            if (localEdition) {
              const choice = dialog.showMessageBoxSync({
                type: "error",
                message: "Claudex couldn't open the interface",
                buttons: ["Restart Claudex", "Quit"],
                defaultId: 0,
                cancelId: 1,
              });
              if (choice === 0) app.relaunch();
              app.quit();
              return;
            }
            console.error("Official interface could not be opened.");
            const zhUi = menuLocale().toLowerCase().startsWith("zh");
            dialog.showErrorBox(
              zhUi ? "Claudex 无法打开界面" : "Claudex couldn't open the interface",
              zhUi ? "界面加载失败，请重试。" : "The interface could not be loaded. Please try again.",
            );
          },
        }).then(deliverDeepLink);
      });
      const findWindows = () => [...appWindows.all(), ...officialAppWindows()];
      const find = startFindInPage({
        appWindows: {
          all: findWindows,
          focused: () => findWindows().find((win) => win.isFocused()),
          main: appWindows.main,
        },
        dirname,
      });
      installAppMenu(sendCommand, find, {
        level: () => mainState.zoomLevel,
        step: (delta) =>
          setZoomLevel(steppedZoomLevel(mainState.zoomLevel, delta)),
        reset: () => setZoomLevel(0),
      }, requestOfficialSupportBundle);
      // The interface packs: serve the scheme, copy the old page's local
      // storage once, and refresh idle windows to a new pack.
      if (!localEdition)
        startUiPacks({
          userData: app.getPath("userData"),
          appVersion: app.getVersion(),
          bundledDir: path.join(dirname, "../dist"),
        });
      const legacyStorage = localEdition ? undefined : migrateLocalStorage(app.getPath("userData"));
      setExtraPageUrl(
        (page) =>
          hostedUiUrl(page) ?? (uiPacksActive() ? uiPageUrl(page) : undefined),
      );
      if (!localEdition) startIdleRefresh(() => !!mainState.engine?.isBusy());
      if (mainState.activeAccount) {
        const startupAccount = mainState.activeAccount;
        const startupStore = mainState.store;
        const startupGeneration =
          mainState.accountRetirement.accountActivationIdentity;
        const open = async (allowSilentRetry: boolean, forceCacheRecovery = false) => {
          if (mainState.shuttingDown) return;
          for (let attempt = 0; attempt < (allowSilentRetry ? 2 : 1); attempt++) {
            try {
              await createOfficialWindow({
                recoverCache: forceCacheRecovery || attempt > 0,
                startup: {
                  position: startupShell?.frame() ?? savedWindow,
                  visibility,
                },
              });
              startupShell?.close();
              startupShell = undefined;
              if (mainState.started) await deliverDeepLink();
              return;
            } catch (error) {
              const retired =
                mainState.activeAccount?.id !== startupAccount.id ||
                mainState.store !== startupStore ||
                mainState.accountRetirement.accountActivationIdentity !== startupGeneration ||
                mainState.accountRetirement.accountRetiring ||
                mainState.shuttingDown;
              if (error instanceof OfficialWindowCreationCancelled) {
                startupShell?.close();
                return;
              }
              if (retired) {
                startupShell?.close();
                console.error("Retired official window cleanup was not confirmed.");
                return;
              }
              if (attempt === 0 && allowSilentRetry) {
                console.warn("Initial interface attempt failed; retrying once with cache recovery:", error);
                await new Promise((resolve) => setTimeout(resolve, 400));
                continue;
              }
              if (startupShell) {
                startupShell.failed(error instanceof Error ? error.message : String(error));
                console.warn("Initial interface failed to open:", error);
                return;
              }
              throw Error("The interface could not be loaded. Please try again.", { cause: error });
            }
          }
        };
        retryOfficialWindow = () => {
          void open(false, true).catch(error => console.warn("Initial interface retry failed:", error));
        };
        await open(true);
      } else if (officialUiE2e()) {
        // An e2e run never shows the sign-in window (nothing typed there by chance).
        console.error(
          "[official-ui] e2e: no signed-in account; sign in to the test profile first.",
        );
        app.exit(3);
        return;
      } else {
        await legacyStorage;
        if (!hiddenAtLogin || mainState.pendingEmailLink || mainState.pendingConnectorLink || mainState.pendingDeepLink)
          await createWindow();
        startupShell?.close();
      }
      mainState.started = true;
      if (hiddenAtLogin && mainState.pendingDeepLink) await showMainWindow();
      await deliverDeepLink();
    } catch (error) {
      startupShell?.close();
      const zhStart = menuLocale().toLowerCase().startsWith("zh");
      dialog.showErrorBox(
        zhStart ? "Claudex 无法启动" : "Claudex couldn't start",
        (error as Error).message,
      );
      app.quit();
    }
  });
  app.on("before-quit", (event) => {
    if (mainState.shutdownComplete) return;
    event.preventDefault();
    if (mainState.shuttingDown) return;
    clearInterval(quitWhenIdle);
    quitWhenIdle = undefined;
    mainState.shuttingDown = true;
    setUpdateQuitInProgress(true);
    void (async () => {
      if (!mainState.quitting && !quitConfirmation.interrupt && mainState.window && !mainState.window.isDestroyed()) {
        const translate = await nativeTranslator(menuLocale());
        const unsaved = unsavedWorkDialog(officialAppWindows(), "quit", translate);
        const busy = mainState.engine?.isBusy();
        if (busy || unsaved) {
          // (live Claude desktop bundle, 2026-10-14, index.chunk-BWk6pVUt.js)
          const sessionCount = Math.max(
            1,
            mainState.store?.conversations.filter((conversation) =>
              conversation.turns.some((turn) => turn.status === "inProgress"),
            ).length ?? 1,
          );
          const options = busy ? quitBusyDialog(translate, sessionCount) : unsaved!;
          if (busy && unsaved) options.detail += "\n\n" + unsaved.detail;
          // The window is the dialog's parent only while it shows; a hidden one
          // would leave the question out of sight (index.chunk-BWk6pVUt.js).
          const parent = mainState.window.isVisible()
            ? mainState.window
            : undefined;
          const answer = parent
            ? await dialog.showMessageBox(parent, options)
            : await dialog.showMessageBox(options);
          const choice = !busy && answer.response !== 0 ? "cancel" : quitBusyChoice(answer.response);
          if (choice !== "quit") {
            mainState.shuttingDown = false;
            if (choice === "wait") {
              quitWhenIdle = setInterval(() => {
                if (!mainState.engine?.isBusy()) app.quit();
              }, 1000);
              quitWhenIdle.unref();
            } else {
              setUpdateQuitInProgress(false);
              cancelRelaunchToUpdate();
            }
            return;
          }
        }
      }
      try {
        await prepareWindowsUpdateForQuit();
      } catch (error) {
        mainState.shuttingDown = false;
        cancelRelaunchToUpdate();
        setUpdateQuitInProgress(false);
        const zhUpdate = menuLocale().toLowerCase().startsWith("zh");
        dialog.showErrorBox(
          zhUpdate ? "Claudex 无法重启更新" : "Claudex couldn't restart to update",
          error instanceof Error ? error.message : String(error),
        );
        return;
      }
      mainState.quitting = true;
      // Every step has a time limit and the whole shutdown 15 s, so a hung
      // engine can't keep Claudex running; the quit then goes on through
      // will-quit, which installs a staged update (app.exit would skip it).
      const store = mainState.store, engine = mainState.engine;
      const activation = mainState.accountRetirement.accountActivationIdentity;
      const incognitoRetirement = createIncognitoRetirement({
        store, engine, selected: ctx.selectedAttachments, feedback: mainState.replyFeedback,
        current: (ownedStore, ownedEngine) => mainState.store === ownedStore && mainState.engine === ownedEngine &&
          mainState.accountRetirement.accountActivationIdentity === activation,
        stop: () => engine?.stop(),
      });
      const { timedOut, failed } = await runShutdown([
        {
          name: "window layout",
          run: () => {
            if (store) writeOfficialBootSurface(store.root);
            return ctx.services.chatWindows?.preserveLayout?.();
          },
        },
        { name: "integration", run: () => integration.stop() },
        { name: "scheduler", run: () => mainState.scheduler?.stop() },
        {
          name: "official auxiliary windows",
          run: () => prepareOfficialUiQuit(),
        },
        {
          name: "browser previews",
          run: () => ctx.services.browser?.dispose?.(),
        },
        {
          name: "terminals",
          run: async () => {
            const terminals = mainState.terminals;
            mainState.terminals = undefined;
            await terminals?.reset();
          },
        },
        { name: "engine and temporary chats", run: () => incognitoRetirement.run(),
          cancel: () => incognitoRetirement.cancel() },
        {
          name: "artifact shares",
          run: () => mainState.artifactShares?.stop(),
        },
        { name: "official interface state", run: flushPendingUiState },
        { name: "store", run: () => mainState.store?.flush() },
      ]);
      // Revoke the cleanup even when the overall shutdown limit returned
      // before this step started. A late stop cannot delete anything afterward.
      incognitoRetirement.cancel();
      const incomplete = [...new Set([...timedOut, ...failed])];
      if (incomplete.length)
        console.error(`Quit went on without: ${incomplete.join(", ")}`);
      mainState.shutdownComplete = true;
      app.quit();
    })();
  });
  // The app stays in the background when its last window is closed.
  app.on("window-all-closed", () => {});
  // The dock icon brings the hidden window back (macOS).
  app.on("activate", () => {
    if (!mainState.quitting && app.isReady()) void showMainWindow();
  });
}
