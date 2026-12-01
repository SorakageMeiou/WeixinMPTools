import React, { useEffect, useState } from "react";
import { open, save } from "@tauri-apps/plugin-dialog";
import { convertFileSrc } from "@tauri-apps/api/core";
import { tempDir, join } from "@tauri-apps/api/path";
import { FolderOpen, Smartphone, Save, Zap, Layers } from "lucide-react";
import { ImageCropperModal } from "../components/ImageCropperModal";
import { runStitch, type CropRect, type StitchResult } from "../api/tauri";
import { useSettingsStore } from "../stores/useSettingsStore";
import { useT } from "../i18n";

interface SlotState {
  path: string;
  crop: CropRect | null;
}

const fileStem = (p: string) => {
  const base = p.split(/[\\/]/).pop() ?? "image";
  return base.replace(/\.[^.]+$/, "");
};

export const StitchPage: React.FC = () => {
  const t = useT();
  const {
    stitchWidth,
    stitchCustomWidth,
    stitchAlign,
    stitchBg,
    stitchFormat,
    stitchSpacing,
    update,
  } = useSettingsStore();

  const [topSlot, setTopSlot] = useState<SlotState | null>(null);
  const [botSlots, setBotSlots] = useState<SlotState[]>([]);
  const [cropTarget, setCropTarget] = useState<{
    mode: "top" | "bot";
    index: number;
    path: string;
  } | null>(null);
  const [phoneMask, setPhoneMask] = useState(false);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [resultInfo, setResultInfo] = useState<StitchResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [batchInfo, setBatchInfo] = useState<string | null>(null);

  const buildInput = (top: SlotState, bot: SlotState, outputPath: string) => ({
    topPath: top.path,
    topCrop: top.crop,
    botPath: bot.path,
    botCrop: bot.crop,
    widthMode: stitchWidth,
    customWidth: stitchWidth === "custom" ? Number(stitchCustomWidth) || 1080 : null,
    spacing: stitchSpacing,
    align: stitchAlign,
    bg: stitchBg,
    outputPath,
  });

  const pickTop = async () => {
    const selected = await open({
      multiple: false,
      filters: [{ name: t("图片", "Images"), extensions: ["jpg", "jpeg", "png", "webp", "bmp"] }],
    });
    if (typeof selected === "string") setCropTarget({ mode: "top", index: -1, path: selected });
  };

  const pickBottoms = async () => {
    const selected = await open({
      multiple: true,
      filters: [{ name: t("图片", "Images"), extensions: ["jpg", "jpeg", "png", "webp", "bmp"] }],
    });
    const list = Array.isArray(selected) ? selected : typeof selected === "string" ? [selected] : [];
    if (list.length === 0) return;
    if (list.length === 1) {
      setCropTarget({ mode: "bot", index: 0, path: list[0] });
    } else {
      // 批量：直接铺开，裁剪可后续单张点击触发
      setBotSlots(list.map((p) => ({ path: p, crop: null })));
    }
  };

  const handlePreview = async () => {
    const bot = botSlots[0];
    if (!topSlot || !bot) return;
    setBusy(true);
    setError(null);
    try {
      const tmp = await tempDir();
      const previewPath = await join(tmp, "weixin_mp_stitch_preview.png");
      const res = await runStitch(buildInput(topSlot, bot, previewPath));
      setResultInfo(res);
      setPreviewUrl(`${convertFileSrc(res.outputPath)}?t=${Date.now()}`);
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  };

  const handleSave = async () => {
    const bot = botSlots[0];
    if (!topSlot || !bot) return;
    const ext = stitchFormat === "jpg" ? "jpg" : "png";
    const outPath = await save({
      defaultPath: `stitched_cover.${ext}`,
      filters: [
        {
          name: ext === "jpg" ? t("JPEG 图片", "JPEG image") : t("PNG 图片", "PNG image"),
          extensions: [ext],
        },
      ],
    });
    if (!outPath) return;
    setBusy(true);
    setError(null);
    try {
      const res = await runStitch(buildInput(topSlot, bot, outPath));
      setResultInfo(res);
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  };

  const handleBatch = async () => {
    if (!topSlot || botSlots.length < 2) return;
    const dir = await open({ directory: true, title: t("选择批量输出文件夹", "Choose output folder") });
    if (typeof dir !== "string") return;
    setBusy(true);
    setError(null);
    setBatchInfo(null);
    try {
      const ext = stitchFormat === "jpg" ? "jpg" : "png";
      let ok = 0;
      for (const bot of botSlots) {
        const outPath = await join(dir, `${fileStem(bot.path)}_stitched.${ext}`);
        await runStitch(buildInput(topSlot, bot, outPath));
        ok += 1;
      }
      setBatchInfo(
        t(
          `批量拼接完成：${ok} / ${botSlots.length} 张，输出至 ${dir}`,
          `Batch done: ${ok} / ${botSlots.length} → ${dir}`,
        ),
      );
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    const onOpen = () => void pickTop();
    const onSave = () => void handleSave();
    window.addEventListener("mp-shortcut-open", onOpen);
    window.addEventListener("mp-shortcut-save", onSave);
    return () => {
      window.removeEventListener("mp-shortcut-open", onOpen);
      window.removeEventListener("mp-shortcut-save", onSave);
    };
  });

  const btnBase = "py-2 rounded-lg text-xs font-medium border transition";

  return (
    <div className="h-full flex gap-5">
      <div className="w-[21rem] shrink-0 bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-2xl p-5 flex flex-col gap-4 overflow-y-auto">
        <div>
          <h2 className="text-lg font-bold">{t("长图拼接工作台", "Stitch workspace")}</h2>
          <p className="text-xs text-slate-500 mt-1">
            {t("公众号头图 (2.35:1) + 次图 (1:1) 无损拼接", "Header (2.35:1) + square (1:1) lossless stitch")}
          </p>
        </div>

        {/* 图片选择 */}
        <div className="space-y-2">
          <span className="text-sm font-semibold block">{t("图片选择", "Images")}</span>
          <button
            onClick={() => void pickTop()}
            className="w-full py-2 px-3 rounded-lg bg-slate-900 text-white dark:bg-zinc-100 dark:text-zinc-900 text-xs font-medium flex items-center justify-center gap-1.5"
          >
            <FolderOpen className="w-3.5 h-3.5" />
            {t("上方图 (2.35:1)", "Top image (2.35:1)")} {topSlot ? t("· 已就绪", "· ready") : ""}
          </button>
          <button
            onClick={() => void pickBottoms()}
            className="w-full py-2 px-3 rounded-lg bg-slate-100 dark:bg-zinc-800 text-xs font-medium flex items-center justify-center gap-1.5 border border-slate-200 dark:border-zinc-700"
          >
            <Layers className="w-3.5 h-3.5" />
            {t("下方图 (1:1)", "Bottom image (1:1)")}
            {botSlots.length > 0 ? t(` · 已选 ${botSlots.length} 张`, ` · ${botSlots.length} selected`) : ""}
          </button>
          {botSlots.length > 1 && (
            <div className="max-h-24 overflow-y-auto space-y-1 text-[11px] text-slate-500">
              {botSlots.map((s, i) => (
                <button
                  key={s.path + i}
                  onClick={() => setCropTarget({ mode: "bot", index: i, path: s.path })}
                  className="w-full text-left truncate hover:text-emerald-600"
                >
                  {i + 1}. {fileStem(s.path)} {s.crop ? t("· 已裁剪", "· cropped") : ""}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* 输出设置 */}
        <div className="space-y-3">
          <span className="text-sm font-semibold block">{t("输出设置", "Output")}</span>

          <div>
            <div className="text-xs mb-1">{t("输出宽度", "Output width")}</div>
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  ["max", t("较宽", "Wider")],
                  ["min", t("较窄", "Narrower")],
                  ["custom", t("自定义", "Custom")],
                ] as const
              ).map(([v, label]) => (
                <button
                  key={v}
                  onClick={() => update("stitchWidth", v)}
                  className={`${btnBase} ${
                    stitchWidth === v
                      ? "border-emerald-500 bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300"
                      : "border-slate-200 dark:border-zinc-700"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
            {stitchWidth === "custom" && (
              <div className="mt-2 flex items-center gap-2">
                <input
                  type="number"
                  min={200}
                  max={10000}
                  value={stitchCustomWidth}
                  onChange={(e) => update("stitchCustomWidth", Number(e.target.value))}
                  className="w-24 px-2 py-1 rounded-md border border-slate-200 dark:border-zinc-700 bg-transparent text-xs"
                />
                <span className="text-xs text-slate-500">px</span>
                {stitchCustomWidth > 10000 && (
                  <span className="text-[11px] text-red-500">
                    {t("宽度过大会占用大量内存", "Very large width uses a lot of memory")}
                  </span>
                )}
              </div>
            )}
          </div>

          <div>
            <div className="text-xs mb-1">{t("下方图对齐", "Bottom alignment")}</div>
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  ["center", t("居中", "Center")],
                  ["left", t("左对齐", "Left")],
                  ["right", t("右对齐", "Right")],
                ] as const
              ).map(([v, label]) => (
                <button
                  key={v}
                  onClick={() => update("stitchAlign", v)}
                  className={`${btnBase} ${
                    stitchAlign === v
                      ? "border-emerald-500 bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300"
                      : "border-slate-200 dark:border-zinc-700"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <div className="text-xs mb-1">{t("背景", "Background")}</div>
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  ["white", t("白色", "White")],
                  ["black", t("黑色", "Black")],
                  ["transparent", t("透明", "Transparent")],
                ] as const
              ).map(([v, label]) => (
                <button
                  key={v}
                  onClick={() => update("stitchBg", v)}
                  className={`${btnBase} ${
                    stitchBg === v
                      ? "border-emerald-500 bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300"
                      : "border-slate-200 dark:border-zinc-700"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <div className="text-xs mb-1">{t("输出格式", "Format")}</div>
            <div className="grid grid-cols-2 gap-2">
              {(
                [
                  ["png", "PNG"],
                  ["jpg", "JPEG"],
                ] as const
              ).map(([v, label]) => (
                <button
                  key={v}
                  onClick={() => update("stitchFormat", v)}
                  className={`${btnBase} ${
                    stitchFormat === v
                      ? "border-emerald-500 bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300"
                      : "border-slate-200 dark:border-zinc-700"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <div className="flex justify-between text-xs mb-1">
              <span>{t("图片间距", "Spacing")}</span>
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
            disabled={!topSlot || botSlots.length !== 1 || busy}
            onClick={() => void handlePreview()}
            className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white text-sm font-semibold flex items-center justify-center gap-1.5"
          >
            <Zap className="w-4 h-4" /> {busy ? t("处理中...", "Processing...") : t("立即拼接预览", "Preview stitch")}
          </button>
          <button
            disabled={!topSlot || botSlots.length !== 1 || busy}
            onClick={() => void handleSave()}
            className="w-full py-2.5 rounded-xl bg-slate-200 dark:bg-zinc-800 hover:opacity-90 disabled:opacity-40 text-sm font-medium flex items-center justify-center gap-1.5"
          >
            <Save className="w-4 h-4" /> {t("导出保存", "Export")} {stitchFormat.toUpperCase()}
          </button>
          <button
            disabled={!topSlot || botSlots.length < 2 || busy}
            onClick={() => void handleBatch()}
            className="w-full py-2.5 rounded-xl border border-dashed border-slate-300 dark:border-zinc-700 hover:border-emerald-500 disabled:opacity-40 text-xs font-medium flex items-center justify-center gap-1.5"
          >
            <Layers className="w-4 h-4" /> {t("批量拼接", "Batch stitch")}{" "}
            {botSlots.length > 1 ? t(`(${botSlots.length} 张)`, `(${botSlots.length})`) : ""}
          </button>
          {batchInfo && <p className="text-xs text-emerald-600 break-all">{batchInfo}</p>}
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
          <Smartphone className="w-3.5 h-3.5" /> {t("9:16 手机预览遮罩", "9:16 phone mask")}
        </label>

        {previewUrl ? (
          <div className="relative max-h-full flex items-center justify-center">
            <img
              src={previewUrl}
              alt={t("拼接预览", "Stitch preview")}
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
          <p className="text-sm text-slate-400">
            {t("请选择上下两张图片以生成预览", "Choose a top and a bottom image to preview")}
          </p>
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
              ? t(`宽度过小: ${resultInfo.width}px`, `Width too small: ${resultInfo.width}px`)
              : t(
                  `输出尺寸: ${resultInfo.width} × ${resultInfo.height} px`,
                  `Output: ${resultInfo.width} × ${resultInfo.height} px`,
                )}
          </div>
        )}
      </div>

      {cropTarget && (
        <ImageCropperModal
          imagePath={cropTarget.path}
          targetRatio={cropTarget.mode === "top" ? 2.35 : 1.0}
          title={
            cropTarget.mode === "top"
              ? t("裁剪上方图 (2.35:1)", "Crop top image (2.35:1)")
              : t("裁剪下方图 (1:1)", "Crop bottom image (1:1)")
          }
          onCancel={() => setCropTarget(null)}
          onConfirm={(crop) => {
            const next = { path: cropTarget.path, crop };
            if (cropTarget.mode === "top") {
              setTopSlot(next);
              const bot = botSlots[0];
              if (bot && botSlots.length === 1) {
                void (async () => {
                  setBusy(true);
                  try {
                    const tmp = await tempDir();
                    const p = await join(tmp, "weixin_mp_stitch_preview.png");
                    const res = await runStitch(buildInput(next, bot, p));
                    setResultInfo(res);
                    setPreviewUrl(`${convertFileSrc(res.outputPath)}?t=${Date.now()}`);
                  } catch (e) {
                    setError(String(e));
                  } finally {
                    setBusy(false);
                  }
                })();
              }
            } else {
              setBotSlots((prev) => {
                const copy = [...prev];
                copy[cropTarget.index] = next;
                return copy;
              });
            }
            setCropTarget(null);
          }}
        />
      )}
    </div>
  );
};
