import React, { useCallback, useEffect, useRef, useState } from "react";
import { getVersion } from "@tauri-apps/api/app";
import { check, type Update } from "@tauri-apps/plugin-updater";
import { Sidebar, MENU_ITEMS, type PageKey } from "./components/Sidebar";
import { StatusBar } from "./components/StatusBar";
import { LogPanel } from "./components/LogPanel";
import { ShortcutHelp } from "./components/ShortcutHelp";
import { UpdateDialog, type UpdateInfo } from "./components/UpdateDialog";
import { useSettingsStore } from "./stores/useSettingsStore";
import { logEvent, useLogStore } from "./stores/useLogStore";
import { useT } from "./i18n";
import { StitchPage } from "./pages/StitchPage";
import { SplitPage } from "./pages/SplitPage";
import { CardPage } from "./pages/CardPage";
import { ExtractPage } from "./pages/ExtractPage";
import { CompressPage } from "./pages/CompressPage";
import { MattingPage } from "./pages/MattingPage";
import { WatermarkPage } from "./pages/WatermarkPage";
import { CropPage } from "./pages/CropPage";
import { ConvertPage } from "./pages/ConvertPage";
import { ResizePage } from "./pages/ResizePage";
import { ArticlePage } from "./pages/ArticlePage";
import { ModulesPage } from "./pages/ModulesPage";
import { SettingsPage } from "./pages/SettingsPage";

export const App: React.FC = () => {
  const t = useT();
  const [activePage, setActivePage] = useState<PageKey>("stitch");
  const [version, setVersion] = useState("2.0");
  const [helpOpen, setHelpOpen] = useState(false);
  const [updateInfo, setUpdateInfo] = useState<UpdateInfo | null>(null);
  const [updateBusy, setUpdateBusy] = useState(false);
  const [updateProgress, setUpdateProgress] = useState("");
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const updateRef = useRef<Update | null>(null);
  const startupChecked = useRef(false);

  const initSettings = useSettingsStore((s) => s.init);
  const hydrated = useSettingsStore((s) => s.hydrated);
  const togglePanel = useLogStore((s) => s.togglePanel);
  const startupLogged = useRef(false);

  // 设置（含语言）水合完成后再写启动日志，保证日志语言与界面一致
  useEffect(() => {
    if (!hydrated || startupLogged.current) return;
    startupLogged.current = true;
    logEvent("info", t("启动", "Startup"), t("WeixinMP Tools 已启动", "WeixinMP Tools started"));
  }, [hydrated, t]);

  useEffect(() => {
    void initSettings();
    getVersion()
      .then((v) => setVersion(v))
      .catch(() => setVersion("2.0"));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initSettings]);

  const runUpdateCheck = useCallback(
    async (silent: boolean) => {
      if (silent) {
        setUpdateProgress("");
      } else {
        setCheckingUpdate(true);
        logEvent("info", t("更新", "Update"), t("正在检查远端更新...", "Checking for updates..."));
      }
      try {
        const res = await check();
        if (res) {
          updateRef.current = res;
          setUpdateInfo({
            version: res.version,
            currentVersion: res.currentVersion,
            notes: res.body ?? null,
          });
          logEvent(
            "info",
            t("更新", "Update"),
            t(`发现新版本 v${res.version}`, `New version available: v${res.version}`),
          );
        } else if (!silent) {
          logEvent(
            "success",
            t("更新", "Update"),
            t("当前已是最新版本", "You are on the latest version"),
          );
        }
      } catch (e) {
        logEvent(
          "error",
          t("更新", "Update"),
          t(`检查更新失败: ${String(e)}`, `Update check failed: ${String(e)}`),
        );
      } finally {
        if (!silent) setCheckingUpdate(false);
      }
    },
    [t],
  );

  // 启动后自动检查更新（对应 Python 版启动弹窗）
  useEffect(() => {
    if (startupChecked.current) return;
    startupChecked.current = true;
    const timer = window.setTimeout(() => void runUpdateCheck(true), 2500);
    return () => window.clearTimeout(timer);
  }, [runUpdateCheck]);

  const handleInstall = async () => {
    const upd = updateRef.current;
    if (!upd) return;
    setUpdateBusy(true);
    logEvent(
      "info",
      t("更新", "Update"),
      t(`开始下载 v${upd.version}...`, `Downloading v${upd.version}...`),
    );
    try {
      let downloaded = 0;
      await upd.downloadAndInstall((event) => {
        if (event.event === "Started") {
          setUpdateProgress(t("开始下载更新包...", "Downloading update package..."));
        } else if (event.event === "Progress") {
          downloaded += event.data.chunkLength;
          setUpdateProgress(
            t(
              `已下载 ${(downloaded / 1024 / 1024).toFixed(1)} MB`,
              `Downloaded ${(downloaded / 1024 / 1024).toFixed(1)} MB`,
            ),
          );
        } else if (event.event === "Finished") {
          setUpdateProgress(t("下载完成，正在安装...", "Download finished, installing..."));
        }
      });
      setUpdateProgress(
        t("更新已安装，请重启应用生效。", "Update installed. Restart the app to apply."),
      );
      logEvent(
        "success",
        t("更新", "Update"),
        t("更新已安装，重启后生效", "Update installed; restart to apply"),
      );
    } catch (e) {
      setUpdateProgress(t(`更新失败: ${String(e)}`, `Update failed: ${String(e)}`));
      logEvent(
        "error",
        t("更新", "Update"),
        t(`更新失败: ${String(e)}`, `Update failed: ${String(e)}`),
      );
    } finally {
      setUpdateBusy(false);
    }
  };

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "F1") {
        e.preventDefault();
        setHelpOpen(true);
        return;
      }
      if (e.key === "Escape") {
        setHelpOpen(false);
        return;
      }
      if (!(e.ctrlKey || e.metaKey)) return;
      const key = e.key.toLowerCase();
      if (key === "l") {
        e.preventDefault();
        togglePanel();
        return;
      }
      if (!e.shiftKey && /^[1-9]$/.test(key)) {
        const idx = Number(key) - 1;
        const item = MENU_ITEMS[idx];
        if (item) {
          e.preventDefault();
          setActivePage(item.key);
        }
        return;
      }
      if (key === "o") {
        e.preventDefault();
        window.dispatchEvent(new CustomEvent("mp-shortcut-open"));
      } else if (key === "s") {
        e.preventDefault();
        window.dispatchEvent(new CustomEvent("mp-shortcut-save"));
      } else if (key === "b") {
        e.preventDefault();
        window.dispatchEvent(new CustomEvent("mp-shortcut-batch"));
      } else if (e.shiftKey && key === "c") {
        e.preventDefault();
        window.dispatchEvent(new CustomEvent("mp-shortcut-clear"));
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [togglePanel]);

  const renderPage = () => {
    switch (activePage) {
      case "stitch":
        return <StitchPage />;
      case "split":
        return <SplitPage />;
      case "card":
        return <CardPage />;
      case "extract":
        return <ExtractPage />;
      case "compress":
        return <CompressPage />;
      case "matting":
        return <MattingPage onOpenModules={() => setActivePage("modules")} />;
      case "watermark":
        return <WatermarkPage />;
      case "crop":
        return <CropPage />;
      case "convert":
        return <ConvertPage />;
      case "resize":
        return <ResizePage />;
      case "article":
        return <ArticlePage />;
      case "modules":
        return <ModulesPage />;
      case "settings":
        return <SettingsPage />;
    }
  };

  const current = MENU_ITEMS.find((m) => m.key === activePage);
  const pageLabel = current ? t(current.labelZh, current.labelEn) : "";

  return (
    <div className="h-full flex flex-col bg-slate-50 dark:bg-zinc-950 text-slate-900 dark:text-zinc-100">
      <div className="flex-1 min-h-0 flex">
        <Sidebar active={activePage} onSelect={setActivePage} />
        <main className="flex-1 overflow-y-auto p-6">{renderPage()}</main>
        <LogPanel />
      </div>

      <StatusBar
        pageLabel={pageLabel}
        version={version}
        checking={checkingUpdate}
        onOpenLogs={() => togglePanel()}
        onOpenHelp={() => setHelpOpen(true)}
        onCheckUpdate={() => void runUpdateCheck(false)}
      />

      {helpOpen && <ShortcutHelp onClose={() => setHelpOpen(false)} />}

      {updateInfo && (
        <UpdateDialog
          info={updateInfo}
          busy={updateBusy}
          progressText={updateProgress}
          onInstall={() => void handleInstall()}
          onLater={() => {
            setUpdateInfo(null);
            setUpdateProgress("");
            logEvent("info", t("更新", "Update"), t("已选择稍后提醒", "Remind me later"));
          }}
        />
      )}
    </div>
  );
};

export default App;
