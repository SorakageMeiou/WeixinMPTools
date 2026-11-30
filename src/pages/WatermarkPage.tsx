import React, { useState } from "react";
import { open, save } from "@tauri-apps/plugin-dialog";
import { convertFileSrc } from "@tauri-apps/api/core";
import { Droplets, FolderOpen, Save } from "lucide-react";
import { runWatermark, type WatermarkPosition } from "../api/tauri";
import { useSettingsStore } from "../stores/useSettingsStore";

const POSITIONS: { key: WatermarkPosition; label: string }[] = [
  { key: "center", label: "居中" },
  { key: "top-left", label: "左上" },
  { key: "top-right", label: "右上" },
  { key: "bottom-left", label: "左下" },
  { key: "bottom-right", label: "右下" },
  { key: "tile", label: "满屏平铺" },
];

const PRESET_COLORS = ["#ffffff", "#000000", "#e2e8f0", "#ef4444", "#f59e0b"];

export const WatermarkPage: React.FC = () => {
  const { watermarkText, watermarkSize, watermarkOpacity, update } = useSettingsStore();
  const [position, setPosition] = useState<WatermarkPosition>("bottom-right");
  const [color, setColor] = useState("#ffffff");
  const [imagePath, setImagePath] = useState<string | null>(null);
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);

  const pickImage = async () => {
    const selected = await open({
      multiple: false,
      filters: [{ name: "图片", extensions: ["jpg", "jpeg", "png", "webp"] }],
    });
    if (typeof selected === "string") setImagePath(selected);
  };

  const handleExport = async () => {
    if (!imagePath) return;
    const outPath = await save({
      defaultPath: "watermarked.png",
      filters: [{ name: "PNG 图片", extensions: ["png"] }],
    });
    if (!outPath) return;
    setBusy(true);
    try {
      const saved = await runWatermark({
        inputPath: imagePath,
        outputPath: outPath,
        text: watermarkText,
        fontSize: watermarkSize,
        opacity: watermarkOpacity,
        position,
        color,
      });
      setStatus(`水印导出成功: ${saved}`);
    } catch (e) {
      setStatus(`导出失败: ${String(e)}`);
    } finally {
      setBusy(false);
    }
  };

  const previewPositionClass: Record<Exclude<WatermarkPosition, "tile">, string> = {
    center: "items-center justify-center",
    "top-left": "items-start justify-start p-5",
    "top-right": "items-start justify-end p-5",
    "bottom-left": "items-end justify-start p-5",
    "bottom-right": "items-end justify-end p-5",
  };

  return (
    <div className="h-full flex gap-5">
      <div className="w-80 shrink-0 bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-2xl p-5 space-y-4 overflow-y-auto">
        <h2 className="text-lg font-bold flex items-center gap-2">
          <Droplets className="w-5 h-5 text-sky-500" /> 添加水印
        </h2>

        <div>
          <label className="text-xs font-medium block mb-1">水印文字</label>
          <input
            value={watermarkText}
            onChange={(e) => update("watermarkText", e.target.value)}
            className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-zinc-700 bg-transparent text-sm"
          />
        </div>

        <div>
          <label className="text-xs font-medium block mb-1.5">水印位置</label>
          <div className="grid grid-cols-3 gap-1.5">
            {POSITIONS.map((p) => (
              <button
                key={p.key}
                onClick={() => setPosition(p.key)}
                className={`py-1.5 rounded-lg text-xs border ${
                  position === p.key
                    ? "border-sky-500 bg-sky-50 text-sky-700 font-semibold dark:bg-sky-500/15 dark:text-sky-300"
                    : "border-slate-200 dark:border-zinc-700"
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>

        <div>
          <label className="text-xs font-medium block mb-1.5">文字颜色</label>
          <div className="flex items-center gap-2">
            {PRESET_COLORS.map((c) => (
              <button
                key={c}
                onClick={() => setColor(c)}
                className={`w-6 h-6 rounded-full border-2 ${
                  color === c ? "border-sky-500 scale-110" : "border-slate-300 dark:border-zinc-600"
                }`}
                style={{ backgroundColor: c }}
              />
            ))}
            <input
              type="color"
              value={color}
              onChange={(e) => setColor(e.target.value)}
              className="w-7 h-7 rounded cursor-pointer bg-transparent"
            />
          </div>
        </div>

        <div>
          <div className="flex justify-between text-xs mb-1">
            <span>字号</span>
            <span>{watermarkSize} px</span>
          </div>
          <input
            type="range"
            min={16}
            max={120}
            value={watermarkSize}
            onChange={(e) => update("watermarkSize", Number(e.target.value))}
            className="w-full accent-sky-500"
          />
        </div>

        <div>
          <div className="flex justify-between text-xs mb-1">
            <span>不透明度</span>
            <span>{Math.round(watermarkOpacity * 100)}%</span>
          </div>
          <input
            type="range"
            min={0.1}
            max={1.0}
            step={0.05}
            value={watermarkOpacity}
            onChange={(e) => update("watermarkOpacity", Number(e.target.value))}
            className="w-full accent-sky-500"
          />
        </div>

        <button
          onClick={pickImage}
          className="w-full py-2.5 rounded-xl bg-slate-900 text-white dark:bg-zinc-100 dark:text-zinc-900 text-sm font-medium flex items-center justify-center gap-1.5"
        >
          <FolderOpen className="w-4 h-4" /> 选择图片
        </button>

        <button
          disabled={!imagePath || busy}
          onClick={handleExport}
          className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white text-sm font-semibold flex items-center justify-center gap-1.5"
        >
          <Save className="w-4 h-4" /> {busy ? "处理中..." : "处理并保存"}
        </button>

        {status && <p className="text-xs text-slate-500 break-all">{status}</p>}
      </div>

      <div className="flex-1 bg-slate-200/70 dark:bg-zinc-900/70 border border-slate-200 dark:border-zinc-800 rounded-2xl flex items-center justify-center p-6 overflow-hidden">
        {imagePath ? (
          <div className="relative inline-block max-h-full overflow-hidden rounded shadow-lg">
            <img
              src={convertFileSrc(imagePath)}
              alt="水印预览"
              className="max-h-[75vh] w-auto block"
            />
            {position === "tile" ? (
              <div
                className="pointer-events-none absolute inset-0 grid grid-cols-3 grid-rows-3 place-items-center select-none font-bold"
                style={{ fontSize: `${Math.max(14, watermarkSize * 0.6)}px`, color, opacity: watermarkOpacity }}
              >
                {Array.from({ length: 9 }).map((_, idx) => (
                  <span key={idx}>{watermarkText}</span>
                ))}
              </div>
            ) : (
              <div
                className={`pointer-events-none absolute inset-0 flex font-bold select-none ${previewPositionClass[position]}`}
                style={{ fontSize: `${watermarkSize}px`, color, opacity: watermarkOpacity }}
              >
                {watermarkText}
              </div>
            )}
          </div>
        ) : (
          <p className="text-sm text-slate-400">选择图片以实时预览水印效果</p>
        )}
      </div>
    </div>
  );
};
