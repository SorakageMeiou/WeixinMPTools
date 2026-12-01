import React, { useState } from "react";
import { open } from "@tauri-apps/plugin-dialog";
import { openPath } from "@tauri-apps/plugin-opener";
import { convertFileSrc } from "@tauri-apps/api/core";
import { Scissors, FolderOpen, ExternalLink } from "lucide-react";
import { runSplitImage, type SplitImageResult } from "../api/tauri";
import { useT } from "../i18n";

export const SplitPage: React.FC = () => {
  const t = useT();
  const [imagePath, setImagePath] = useState<string | null>(null);
  const [mode, setMode] = useState<"height" | "count">("height");
  const [value, setValue] = useState(1600);
  const [format, setFormat] = useState<"png" | "jpg">("png");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<SplitImageResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  const pickImage = async () => {
    const selected = await open({
      multiple: false,
      filters: [{ name: t("图片", "Images"), extensions: ["jpg", "jpeg", "png", "webp"] }],
    });
    if (typeof selected === "string") {
      setImagePath(selected);
      setResult(null);
      setError(null);
    }
  };

  const handleSplit = async () => {
    if (!imagePath) return;
    setBusy(true);
    setError(null);
    try {
      const res = await runSplitImage({ inputPath: imagePath, mode, value, format });
      setResult(res);
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="h-full flex gap-5">
      <div className="w-80 shrink-0 bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-2xl p-5 space-y-5">
        <div>
          <h2 className="text-lg font-bold flex items-center gap-2">
            <Scissors className="w-5 h-5 text-emerald-600" /> {t("公众号长图切图", "Long image splitter")}
          </h2>
          <p className="text-xs text-slate-500 mt-1">
            {t(
              "将超长海报无损切分为多张连续图片，避免上传公众号被强行压缩变模糊",
              "Split a long poster into consecutive slices without quality loss",
            )}
          </p>
        </div>

        <button
          onClick={pickImage}
          className="w-full py-2.5 rounded-xl bg-slate-900 text-white dark:bg-zinc-100 dark:text-zinc-900 text-sm font-medium flex items-center justify-center gap-1.5"
        >
          <FolderOpen className="w-4 h-4" /> {t("选择长图", "Choose image")}
        </button>

        <div className="space-y-2">
          <label className="text-xs font-semibold block">{t("切分方式", "Split mode")}</label>
          <div className="grid grid-cols-2 gap-2">
            <button
              onClick={() => {
                setMode("height");
                setValue(1600);
              }}
              className={`py-2 rounded-lg text-xs border ${
                mode === "height"
                  ? "border-emerald-500 bg-emerald-50 text-emerald-700 font-semibold dark:bg-emerald-500/15 dark:text-emerald-300"
                  : "border-slate-200 dark:border-zinc-700"
              }`}
            >
              {t("按固定高度 (px)", "By height (px)")}
            </button>
            <button
              onClick={() => {
                setMode("count");
                setValue(4);
              }}
              className={`py-2 rounded-lg text-xs border ${
                mode === "count"
                  ? "border-emerald-500 bg-emerald-50 text-emerald-700 font-semibold dark:bg-emerald-500/15 dark:text-emerald-300"
                  : "border-slate-200 dark:border-zinc-700"
              }`}
            >
              {t("按等分份数", "By slice count")}
            </button>
          </div>
        </div>

        <div>
          <label className="text-xs font-medium block mb-1">
            {mode === "height"
              ? t("每段高度（像素，推荐 1500–2000）", "Slice height (px, 1500–2000 recommended)")
              : t("切分份数", "Number of slices")}
          </label>
          <input
            type="number"
            min={mode === "height" ? 200 : 2}
            value={value}
            onChange={(e) => setValue(Number(e.target.value))}
            className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-zinc-700 bg-transparent text-sm"
          />
        </div>

        <div>
          <label className="text-xs font-medium block mb-1.5">{t("输出格式", "Output format")}</label>
          <div className="grid grid-cols-2 gap-2">
            {(["png", "jpg"] as const).map((f) => (
              <button
                key={f}
                onClick={() => setFormat(f)}
                className={`py-1.5 rounded-lg text-xs uppercase border ${
                  format === f
                    ? "border-emerald-500 bg-emerald-50 text-emerald-700 font-semibold dark:bg-emerald-500/15 dark:text-emerald-300"
                    : "border-slate-200 dark:border-zinc-700"
                }`}
              >
                {f}
              </button>
            ))}
          </div>
        </div>

        <button
          disabled={!imagePath || busy}
          onClick={handleSplit}
          className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white text-sm font-semibold"
        >
          {busy ? t("切分中...", "Splitting...") : t("开始无损切图", "Split image")}
        </button>

        {error && <p className="text-xs text-red-500 break-all">{error}</p>}

        {result && (
          <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/30 space-y-2 text-xs">
            <div className="font-semibold text-emerald-800 dark:text-emerald-300">
              {t(`已切分为 ${result.count} 张图片`, `Split into ${result.count} image(s)`)}
            </div>
            <button
              onClick={() => openPath(result.outputDir).catch(() => {})}
              className="text-emerald-700 dark:text-emerald-300 inline-flex items-center gap-1 hover:underline"
            >
              {t("打开切图目录", "Open output folder")} <ExternalLink className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>

      <div className="flex-1 bg-slate-200/70 dark:bg-zinc-900/70 border border-slate-200 dark:border-zinc-800 rounded-2xl p-6 overflow-y-auto flex justify-center">
        {imagePath ? (
          <img
            src={convertFileSrc(imagePath)}
            alt={t("长图预览", "Preview")}
            className="max-w-md w-full h-fit rounded shadow-lg"
          />
        ) : (
          <div className="self-center text-sm text-slate-400">
            {t("请选择一张长图进行预览与切分", "Choose a long image to preview and split")}
          </div>
        )}
      </div>
    </div>
  );
};
