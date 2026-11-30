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
  const togglePanel = useLogStore((s) => s.togglePanel);

  useEffect(() => {
    void initSettings();
    getVersion()
      .then((v) => setVersion(v))
      .catch(() => setVersion("2.0"));
    logEvent("info", "启动", "WeixinMP Tools 已启动");
  }, [initSettings]);

  const runUpdateCheck = useCallback(async (silent: boolean) => {
    if (silent) {
      setUpdateProgress("");
    } else {
      setCheckingUpdate(true);
      logEvent("info", "更新", "正在检查远端更新...");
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
        logEvent("info", "更新", `发现新版本 v${res.version}`);
      } else if (!silent) {
        logEvent("success", "更新", "当前已是最新版本");
      }
    } catch (e) {
      logEvent("error", "更新", `检查更新失败: ${String(e)}`);
    } finally {
      if (!silent) setCheckingUpdate(false);
    }
  }, []);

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
    logEvent("info", "更新", `开始下载 v${upd.version}...`);
    try {
      let downloaded = 0;
      await upd.downloadAndInstall((event) => {
        if (event.event === "Started") {
          setUpdateProgress("开始下载更新包...");
        } else if (event.event === "Progress") {
          downloaded += event.data.chunkLength;
          setUpdateProgress(`已下载 ${(downloaded / 1024 / 1024).toFixed(1)} MB`);
        } else if (event.event === "Finished") {
          setUpdateProgress("下载完成，正在安装...");
        }
      });
      setUpdateProgress("更新已安装，请重启应用生效。");
      logEvent("success", "更新", "更新已安装，重启后生效");
    } catch (e) {
      setUpdateProgress(`更新失败: ${String(e)}`);
      logEvent("error", "更新", `更新失败: ${String(e)}`);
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

  const pageLabel = MENU_ITEMS.find((m) => m.key === activePage)?.label ?? "";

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
            logEvent("info", "更新", "已选择稍后提醒");
          }}
        />
      )}
    </div>
  );
};

export default App;
