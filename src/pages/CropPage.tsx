import React, { useState } from "react";
import { open, save } from "@tauri-apps/plugin-dialog";
import { Crop, FolderOpen, Layers, Ratio } from "lucide-react";
import { ImageCropperModal } from "../components/ImageCropperModal";
import { runCropBatch, runCropSave, type BatchResult } from "../api/tauri";
import { useT } from "../i18n";

interface RatioOption {
  label: string;
  value: number | null;
  key: string;
}

export const CropPage: React.FC = () => {
  const t = useT();
  const [ratioKey, setRatioKey] = useState("free");
  const [customW, setCustomW] = useState(1080);
  const [customH, setCustomH] = useState(1080);
  const [recursive, setRecursive] = useState(false);
  const [activePath, setActivePath] = useState<string | null>(null);
  const [status, setStatus] = useState("");
  const [batch, setBatch] = useState<BatchResult | null>(null);
  const [busy, setBusy] = useState(false);

  const RATIOS: RatioOption[] = [
    { key: "free", label: t("自由比例", "Free"), value: null },
    { key: "1:1", label: "1:1", value: 1 },
    { key: "4:3", label: "4:3", value: 4 / 3 },
    { key: "16:9", label: "16:9", value: 16 / 9 },
    { key: "3:2", label: "3:2", value: 3 / 2 },
    { key: "2:3", label: "2:3", value: 2 / 3 },
    { key: "9:16", label: "9:16", value: 9 / 16 },
    { key: "2.35:1", label: "2.35:1", value: 2.35 },
    { key: "custom", label: t("自定义", "Custom"), value: null },
  ];

  const current = RATIOS.find((r) => r.key === ratioKey) ?? RATIOS[0];
  const targetRatio =
    ratioKey === "custom" ? (customH > 0 ? customW / customH : null) : current.value;

  const handleOpen = async () => {
    const selected = await open({
      multiple: false,
      filters: [{ name: t("图片", "Images"), extensions: ["jpg", "jpeg", "png", "bmp", "webp"] }],
    });
    if (typeof selected === "string") setActivePath(selected);
  };

  const handleBatch = async () => {
    if (ratioKey === "free") {
      setStatus(
        t(
          "批量裁剪需要选择一个具体比例（自由比例请单张裁剪）",
          "Batch crop needs a fixed ratio (use single crop for free ratio)",
        ),
      );
      return;
    }
    const dir = await open({
      directory: true,
      title: t("选择要批量裁剪的文件夹", "Choose a folder to batch crop"),
    });
    if (typeof dir !== "string") return;
    setBusy(true);
    setStatus(t("批量裁剪中...", "Batch cropping..."));
    try {
      const res = await runCropBatch({
        dir,
        ratio: ratioKey,
        customW: ratioKey === "custom" ? customW : null,
        customH: ratioKey === "custom" ? customH : null,
        recursive,
      });
      setBatch(res);
      setStatus(
        t(
          `批量裁剪完成：成功 ${res.succeeded} 张，失败 ${res.failed} 张 → ${res.outputDir ?? ""}`,
          `Batch crop done: ${res.succeeded} ok, ${res.failed} failed → ${res.outputDir ?? ""}`,
        ),
      );
    } catch (e) {
      setStatus(t(`批量裁剪失败: ${String(e)}`, `Batch crop failed: ${String(e)}`));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="max-w-3xl mx-auto pt-6 space-y-6">
      <h2 className="text-2xl font-bold inline-flex items-center gap-2">
        <Crop className="w-6 h-6 text-emerald-600" /> {t("自由与定比裁剪", "Crop with fixed ratio")}
      </h2>

      <div>
        <div className="text-xs font-semibold text-slate-500 mb-2 inline-flex items-center gap-1">
          <Ratio className="w-3.5 h-3.5" /> {t("裁剪比例", "Aspect ratio")}
        </div>
        <div className="flex flex-wrap gap-2">
          {RATIOS.map((r) => (
            <button
              key={r.key}
              onClick={() => setRatioKey(r.key)}
              className={`px-4 py-2 rounded-xl text-sm border ${
                ratioKey === r.key
                  ? "border-emerald-500 bg-emerald-50 text-emerald-700 font-semibold dark:bg-emerald-500/15 dark:text-emerald-300"
                  : "border-slate-200 dark:border-zinc-700"
              }`}
            >
              {r.label}
            </button>
          ))}
        </div>

        {ratioKey === "custom" && (
          <div className="mt-3 flex items-center gap-2 text-sm">
            <input
              type="number"
              min={1}
              value={customW}
              onChange={(e) => setCustomW(Number(e.target.value))}
              className="w-24 px-2 py-1.5 rounded-lg border border-slate-200 dark:border-zinc-700 bg-transparent text-xs"
            />
            <span className="text-slate-400">:</span>
            <input
              type="number"
              min={1}
              value={customH}
              onChange={(e) => setCustomH(Number(e.target.value))}
              className="w-24 px-2 py-1.5 rounded-lg border border-slate-200 dark:border-zinc-700 bg-transparent text-xs"
            />
            <span className="text-xs text-slate-500">
              {t(
                `宽高比 ${(customH > 0 ? customW / customH : 0).toFixed(2)} : 1`,
                `Ratio ${(customH > 0 ? customW / customH : 0).toFixed(2)} : 1`,
              )}
            </span>
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <button
          onClick={() => void handleOpen()}
          className="px-6 py-3 rounded-2xl bg-emerald-600 hover:bg-emerald-500 text-white font-semibold inline-flex items-center gap-2 shadow-lg"
        >
          <FolderOpen className="w-5 h-5" /> {t("打开图片开始裁剪", "Open image and crop")}
        </button>
        <button
          disabled={busy || ratioKey === "free"}
          onClick={() => void handleBatch()}
          className="px-6 py-3 rounded-2xl border border-dashed border-slate-300 dark:border-zinc-700 hover:border-emerald-500 disabled:opacity-40 font-medium inline-flex items-center gap-2"
        >
          <Layers className="w-5 h-5" /> {t("批量裁剪文件夹", "Batch crop folder")}
        </button>
        <label className="flex items-center gap-2 text-xs text-slate-500">
          <input
            type="checkbox"
            checked={recursive}
            onChange={(e) => setRecursive(e.target.checked)}
            className="accent-emerald-600"
          />
          {t("包含子目录", "Include subfolders")}
        </label>
      </div>

      {status && <p className="text-sm text-slate-500 break-all">{status}</p>}
      {batch && (
        <p className="text-xs text-emerald-600 break-all">
          {t(
            `输出目录：${batch.outputDir}（原图不会被修改）`,
            `Output: ${batch.outputDir} (originals untouched)`,
          )}
        </p>
      )}

      {activePath && (
        <ImageCropperModal
          imagePath={activePath}
          targetRatio={targetRatio}
          onCancel={() => setActivePath(null)}
          onConfirm={async (crop) => {
            const input = activePath;
            setActivePath(null);
            const outPath = await save({
              defaultPath: "cropped.png",
              filters: [{ name: t("PNG 图片", "PNG image"), extensions: ["png"] }],
            });
            if (!outPath) return;
            try {
              const saved = await runCropSave(input, crop, outPath);
              setStatus(t(`裁剪完成，已保存至: ${saved}`, `Cropped and saved to: ${saved}`));
            } catch (e) {
              setStatus(t(`裁剪失败: ${String(e)}`, `Crop failed: ${String(e)}`));
            }
          }}
        />
      )}
    </div>
  );
};
