import React, { useEffect, useState } from "react";
import { open, save } from "@tauri-apps/plugin-dialog";
import { convertFileSrc } from "@tauri-apps/api/core";
import { tempDir, join } from "@tauri-apps/api/path";
import { FolderOpen, Smartphone, Save, Zap } from "lucide-react";
import { ImageCropperModal } from "../components/ImageCropperModal";
import { runStitch, type CropRect, type StitchResult } from "../api/tauri";
import { useSettingsStore } from "../stores/useSettingsStore";

interface SlotState {
  path: string;
  crop: CropRect | null;
}

export const StitchPage: React.FC = () => {
  const { stitchWidth, stitchSpacing, update } = useSettingsStore();
  const [topSlot, setTopSlot] = useState<SlotState | null>(null);
  const [botSlot, setBotSlot] = useState<SlotState | null>(null);
  const [cropTarget, setCropTarget] = useState<{ mode: "top" | "bot"; path: string } | null>(null);
  const [phoneMask, setPhoneMask] = useState(false);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [resultInfo, setResultInfo] = useState<StitchResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const pickImage = async (mode: "top" | "bot") => {
    const selected = await open({
      multiple: false,
      filters: [{ name: "图片", extensions: ["jpg", "jpeg", "png", "webp", "bmp"] }],
    });
    if (typeof selected === "string") {
      setCropTarget({ mode, path: selected });
    }
  };

  const handlePreviewStitch = async (t = topSlot, b = botSlot) => {
    if (!t || !b) return;
    setBusy(true);
    setError(null);
    try {
      const tmp = await tempDir();
      const previewPath = await join(tmp, "weixin_mp_stitch_preview.png");
      const res = await runStitch({
        topPath: t.path,
        topCrop: t.crop,
        botPath: b.path,
        botCrop: b.crop,
        widthMode: stitchWidth,
        spacing: stitchSpacing,
        outputPath: previewPath,
      });
      setResultInfo(res);
      setPreviewUrl(`${convertFileSrc(res.outputPath)}?t=${Date.now()}`);
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  };

  const handleSave = async () => {
    if (!topSlot || !botSlot) return;
    const outPath = await save({
      defaultPath: "stitched_cover.png",
      filters: [{ name: "PNG 图片", extensions: ["png"] }],
    });
    if (!outPath) return;
    setBusy(true);
    setError(null);
    try {
      const res = await runStitch({
        topPath: topSlot.path,
        topCrop: topSlot.crop,
        botPath: botSlot.path,
        botCrop: botSlot.crop,
        widthMode: stitchWidth,
        spacing: stitchSpacing,
        outputPath: outPath,
      });
      setResultInfo(res);
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    const onOpen = () => void pickImage("top");
    const onSave = () => void handleSave();
    window.addEventListener("mp-shortcut-open", onOpen);
    window.addEventListener("mp-shortcut-save", onSave);
    return () => {
      window.removeEventListener("mp-shortcut-open", onOpen);
      window.removeEventListener("mp-shortcut-save", onSave);
    };
  });

  return (
    <div className="h-full flex gap-5">
      <div className="w-80 shrink-0 bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-2xl p-5 flex flex-col gap-5 overflow-y-auto">
        <div>
          <h2 className="text-lg font-bold">长图拼接工作台</h2>
          <p className="text-xs text-slate-500 mt-1">公众号头图 (2.35:1) + 次图 (1:1) 无损拼接</p>
        </div>

        {(
          [
            { mode: "top" as const, title: "上方图 (2.35:1)", slot: topSlot },
            { mode: "bot" as const, title: "下方图 (1:1)", slot: botSlot },
          ] as const
        ).map(({ mode, title, slot }) => (
          <div
            key={mode}
            className="p-3.5 rounded-xl bg-slate-50 dark:bg-zinc-800/60 border border-slate-200 dark:border-zinc-700/60 space-y-2.5"
          >
            <div className="flex items-center justify-between">
              <span className="text-sm font-semibold">{title}</span>
              <span className={`text-xs ${slot ? "text-emerald-600" : "text-slate-400"}`}>
                {slot ? "已就绪" : "未设置"}
              </span>
            </div>
            <button
              onClick={() => pickImage(mode)}
              className="w-full py-2 px-3 rounded-lg bg-slate-900 text-white dark:bg-zinc-100 dark:text-zinc-900 text-xs font-medium flex items-center justify-center gap-1.5 hover:opacity-90"
            >
              <FolderOpen className="w-3.5 h-3.5" /> 选择并裁剪图片
            </button>
          </div>
        ))}

        <div className="space-y-3">
          <span className="text-sm font-semibold block">输出基准宽度</span>
          <div className="grid grid-cols-2 gap-2">
            {(["max", "min"] as const).map((m) => (
              <button
                key={m}
                onClick={() => update("stitchWidth", m)}
                className={`py-2 rounded-lg text-xs font-medium border ${
                  stitchWidth === m
                    ? "border-emerald-500 bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300"
                    : "border-slate-200 dark:border-zinc-700"
                }`}
              >
                {m === "max" ? "较宽基准 (推荐)" : "较窄基准"}
              </button>
            ))}
          </div>

          <div>
            <div className="flex justify-between text-xs mb-1">
              <span>图片间距</span>
              <span>{stitchSpacing} px</span>
            </div>
            <input
              type="range"
              min={0}
              max={100}
              value={stitchSpacing}
              onChange={(e) => update("stitchSpacing", Number(e.target.value))}
              className="w-full accent-emerald-600"
            />
          </div>
        </div>

        <div className="mt-auto space-y-2.5">
          <button
            disabled={!topSlot || !botSlot || busy}
            onClick={() => handlePreviewStitch()}
            className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white text-sm font-semibold flex items-center justify-center gap-1.5"
          >
            <Zap className="w-4 h-4" /> {busy ? "处理中..." : "立即拼接预览"}
          </button>
          <button
            disabled={!topSlot || !botSlot || busy}
            onClick={handleSave}
            className="w-full py-2.5 rounded-xl bg-slate-200 dark:bg-zinc-800 hover:opacity-90 disabled:opacity-40 text-sm font-medium flex items-center justify-center gap-1.5"
          >
            <Save className="w-4 h-4" /> 导出保存 PNG
          </button>
          {error && <p className="text-xs text-red-500 break-all">{error}</p>}
        </div>
      </div>

      <div className="flex-1 bg-slate-200/70 dark:bg-zinc-900/70 border border-slate-200 dark:border-zinc-800 rounded-2xl relative flex items-center justify-center overflow-hidden p-6">
        <label className="absolute top-4 right-4 z-10 flex items-center gap-2 bg-white/90 dark:bg-zinc-800/90 px-3 py-1.5 rounded-lg text-xs font-medium shadow cursor-pointer">
          <input
            type="checkbox"
            checked={phoneMask}
            onChange={(e) => setPhoneMask(e.target.checked)}
            className="accent-emerald-600"
          />
          <Smartphone className="w-3.5 h-3.5" /> 9:16 手机预览遮罩
        </label>

        {previewUrl ? (
          <div className="relative max-h-full flex items-center justify-center">
            <img
              src={previewUrl}
              alt="拼接预览"
              className="max-h-[78vh] w-auto rounded shadow-lg object-contain"
            />
            {phoneMask && (
              <div className="pointer-events-none absolute inset-0 flex">
                <div className="flex-1 bg-black/65" />
                <div className="h-full aspect-[9/16] border-x-2 border-emerald-400/80" />
                <div className="flex-1 bg-black/65" />
              </div>
            )}
          </div>
        ) : (
          <p className="text-sm text-slate-400">请选择上下两张图片以生成预览</p>
        )}

        {resultInfo && (
          <div
            className={`absolute bottom-4 right-4 px-3 py-1.5 rounded-lg text-xs font-mono shadow ${
              resultInfo.lowWidthWarning
                ? "bg-red-500 text-white"
                : "bg-white/90 dark:bg-zinc-800/90 text-slate-600 dark:text-zinc-300"
            }`}
          >
            {resultInfo.lowWidthWarning
              ? `宽度过小: ${resultInfo.width}px`
              : `输出尺寸: ${resultInfo.width} × ${resultInfo.height} px`}
          </div>
        )}
      </div>

      {cropTarget && (
        <ImageCropperModal
          imagePath={cropTarget.path}
          targetRatio={cropTarget.mode === "top" ? 2.35 : 1.0}
          title={cropTarget.mode === "top" ? "裁剪上方图 (2.35:1)" : "裁剪下方图 (1:1)"}
          onCancel={() => setCropTarget(null)}
          onConfirm={(crop) => {
            const next = { path: cropTarget.path, crop };
            if (cropTarget.mode === "top") {
              setTopSlot(next);
              if (botSlot) void handlePreviewStitch(next, botSlot);
            } else {
              setBotSlot(next);
              if (topSlot) void handlePreviewStitch(topSlot, next);
            }
            setCropTarget(null);
          }}
        />
      )}
    </div>
  );
};
