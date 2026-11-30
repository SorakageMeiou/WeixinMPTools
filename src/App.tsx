import React, { useEffect, useState } from "react";
import { Sidebar, type PageKey } from "./components/Sidebar";
import { useSettingsStore } from "./stores/useSettingsStore";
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
  const initSettings = useSettingsStore((s) => s.init);

  useEffect(() => {
    void initSettings();
  }, [initSettings]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      const key = e.key.toLowerCase();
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
  }, []);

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

  return (
    <div className="h-full flex bg-slate-50 dark:bg-zinc-950 text-slate-900 dark:text-zinc-100">
      <Sidebar active={activePage} onSelect={setActivePage} />
      <main className="flex-1 overflow-y-auto p-6">{renderPage()}</main>
    </div>
  );
};

export default App;
