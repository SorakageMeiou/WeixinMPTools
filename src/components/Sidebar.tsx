import React from "react";
import { openUrl } from "@tauri-apps/plugin-opener";
import {
  Combine,
  Scissors,
  Palette,
  Link2,
  Minimize2,
  Sparkles,
  Droplets,
  Crop,
  RefreshCw,
  Scaling,
  FileText,
  Blocks,
  Settings,
} from "lucide-react";
import { useT } from "../i18n";

export type PageKey =
  | "stitch"
  | "split"
  | "card"
  | "extract"
  | "compress"
  | "matting"
  | "watermark"
  | "crop"
  | "convert"
  | "resize"
  | "article"
  | "modules"
  | "settings";

interface SidebarProps {
  active: PageKey;
  onSelect: (key: PageKey) => void;
}

const AUTHOR_GITHUB = "https://github.com/SorakageMeiou";

export const MENU_ITEMS: {
  key: PageKey;
  labelZh: string;
  labelEn: string;
  icon: React.FC<{ className?: string }>;
}[] = [
  { key: "stitch", labelZh: "长图拼接", labelEn: "Stitch", icon: Combine },
  { key: "split", labelZh: "长图切图", labelEn: "Split", icon: Scissors },
  { key: "card", labelZh: "配图美化", labelEn: "Beautify", icon: Palette },
  { key: "extract", labelZh: "封面提取", labelEn: "Cover", icon: Link2 },
  { key: "compress", labelZh: "图片压缩", labelEn: "Compress", icon: Minimize2 },
  { key: "matting", labelZh: "AI 智能抠图", labelEn: "AI Matting", icon: Sparkles },
  { key: "watermark", labelZh: "添加水印", labelEn: "Watermark", icon: Droplets },
  { key: "crop", labelZh: "自由裁剪", labelEn: "Crop", icon: Crop },
  { key: "convert", labelZh: "格式转换", labelEn: "Convert", icon: RefreshCw },
  { key: "resize", labelZh: "尺寸调整", labelEn: "Resize", icon: Scaling },
  { key: "article", labelZh: "文章辅助", labelEn: "Article", icon: FileText },
  { key: "modules", labelZh: "扩展模块", labelEn: "Modules", icon: Blocks },
  { key: "settings", labelZh: "系统设置", labelEn: "Settings", icon: Settings },
];

export const Sidebar: React.FC<SidebarProps> = ({ active, onSelect }) => {
  const t = useT();

  const handleOpenAuthor = () => {
    openUrl(AUTHOR_GITHUB).catch(() => {
      window.open(AUTHOR_GITHUB, "_blank", "noopener,noreferrer");
    });
  };

  return (
    <aside className="w-60 shrink-0 border-r border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 flex flex-col">
      <div className="px-6 pt-7 pb-5">
        <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white leading-snug">
          WeixinMP
          <span className="flex items-center gap-2 text-emerald-600 dark:text-emerald-400">
            Tools
            <span className="text-xs font-mono font-semibold px-1.5 py-0.5 rounded-md bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300">
              v2.0
            </span>
          </span>
        </h1>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 pb-3 space-y-0.5">
        {MENU_ITEMS.map(({ key, labelZh, labelEn, icon: Icon }) => {
          const isActive = active === key;
          return (
            <button
              key={key}
              onClick={() => onSelect(key)}
              className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-sm transition-colors ${
                isActive
                  ? "bg-emerald-50 text-emerald-700 font-semibold dark:bg-emerald-500/15 dark:text-emerald-300"
                  : "text-slate-600 hover:bg-slate-100 dark:text-zinc-300 dark:hover:bg-zinc-800"
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span>{t(labelZh, labelEn)}</span>
            </button>
          );
        })}
      </nav>

      <div className="p-3 border-t border-slate-200 dark:border-zinc-800">
        <button
          onClick={handleOpenAuthor}
          title={AUTHOR_GITHUB}
          className="w-full flex items-center justify-between px-3 py-2 rounded-xl hover:bg-slate-100 dark:hover:bg-zinc-800 transition-colors group"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <svg
              viewBox="0 0 24 24"
              aria-hidden="true"
              className="w-5 h-5 shrink-0 fill-slate-700 dark:fill-zinc-300 group-hover:fill-emerald-600 dark:group-hover:fill-emerald-400 transition-colors"
            >
              <path d="M12 2C6.477 2 2 6.484 2 12.017c0 4.425 2.865 8.18 6.839 9.504.5.092.682-.217.682-.483 0-.237-.008-.868-.013-1.703-2.782.605-3.369-1.343-3.369-1.343-.454-1.158-1.11-1.466-1.11-1.466-.908-.62.069-.608.069-.608 1.003.07 1.53 1.032 1.53 1.032.892 1.53 2.341 1.088 2.91.832.092-.647.35-1.088.636-1.338-2.22-.253-4.555-1.113-4.555-4.951 0-1.093.39-1.988 1.029-2.688-.103-.253-.446-1.272.098-2.65 0 0 .84-.27 2.75 1.026A9.564 9.564 0 0112 6.844c.85.004 1.705.115 2.504.337 1.909-1.296 2.747-1.027 2.747-1.027.546 1.379.202 2.398.1 2.651.64.7 1.028 1.595 1.028 2.688 0 3.848-2.339 4.695-4.566 4.943.359.309.678.92.678 1.855 0 1.338-.012 2.419-.012 2.747 0 .268.18.58.688.482A10.019 10.019 0 0022 12.017C22 6.484 17.522 2 12 2z" />
            </svg>
            <div className="text-left min-w-0">
              <div className="text-xs font-semibold text-slate-800 dark:text-zinc-200 truncate">
                SorakageMeiou
              </div>
              <div className="text-[11px] text-slate-400 dark:text-zinc-500">
                {t("GitHub 主页", "GitHub profile")}
              </div>
            </div>
          </div>
          <span className="text-xs text-slate-400 group-hover:text-emerald-600 dark:group-hover:text-emerald-400">
            ↗
          </span>
        </button>
      </div>
    </aside>
  );
};
