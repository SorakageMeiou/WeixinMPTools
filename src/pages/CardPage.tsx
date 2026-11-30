import React, { useState } from "react";
import { open, save } from "@tauri-apps/plugin-dialog";
import { convertFileSrc } from "@tauri-apps/api/core";
import { Palette, FolderOpen, Save } from "lucide-react";
import { runBeautifyCard } from "../api/tauri";

const GRADIENT_PRESETS = [
  { name: "极光紫蓝", start: "#667eea", end: "#764ba2" },
  { name: "薄荷青绿", start: "#11998e", end: "#38ef7d" },
  { name: "落日暖橙", start: "#ff7e5f", end: "#feb47b" },
  { name: "雾霭柔粉", start: "#f093fb", end: "#f5576c" },
  { name: "极简浅灰", start: "#f1f5f9", end: "#cbd5e1" },
  { name: "深邃暗夜", start: "#1e293b", end: "#0f172a" },
];

export const CardPage: React.FC = () => {
  const [imagePath, setImagePath] = useState<string | null>(null);
  const [padding, setPadding] = useState(48);
  const [borderRadius, setBorderRadius] = useState(20);
  const [bgStart, setBgStart] = useState("#667eea");
  const [bgEnd, setBgEnd] = useState("#764ba2");
  const [shadowAlpha, setShadowAlpha] = useState(90);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");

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
      defaultPath: "beautified_card.png",
      filters: [{ name: "PNG 图片", extensions: ["png"] }],
    });
    if (!outPath) return;
    setBusy(true);
    try {
      const saved = await runBeautifyCard({
        inputPath: imagePath,
        outputPath: outPath,
        padding,
        borderRadius,
        bgStart,
        bgEnd,
        shadowAlpha,
      });
      setStatus(`美化导出成功: ${saved}`);
    } catch (e) {
      setStatus(`导出失败: ${String(e)}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="h-full flex gap-5">
      <div className="w-80 shrink-0 bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-2xl p-5 space-y-4 overflow-y-auto">
        <div>
          <h2 className="text-lg font-bold flex items-center gap-2">
            <Palette className="w-5 h-5 text-indigo-500" /> 公众号配图美化
          </h2>
          <p className="text-xs text-slate-500 mt-1">
            为截图/配图一键添加渐变背景、圆角与柔和投影
          </p>
        </div>

        <button
          onClick={pickImage}
          className="w-full py-2.5 rounded-xl bg-slate-900 text-white dark:bg-zinc-100 dark:text-zinc-900 text-sm font-medium flex items-center justify-center gap-1.5"
        >
          <FolderOpen className="w-4 h-4" /> 选择配图 / 截图
        </button>

        <div>
          <label className="text-xs font-medium block mb-1.5">渐变主题预设</label>
          <div className="grid grid-cols-3 gap-2">
            {GRADIENT_PRESETS.map((g) => (
              <button
                key={g.name}
                onClick={() => {
                  setBgStart(g.start);
                  setBgEnd(g.end);
                }}
                className="h-9 rounded-lg border border-black/10 text-[10px] text-white font-semibold shadow-sm"
                style={{ background: `linear-gradient(135deg, ${g.start}, ${g.end})` }}
              >
                {g.name}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <label className="text-xs space-y-1">
            <span className="block text-slate-500">起始色</span>
            <input
              type="color"
              value={bgStart}
              onChange={(e) => setBgStart(e.target.value)}
              className="w-full h-8 rounded cursor-pointer"
            />
          </label>
          <label className="text-xs space-y-1">
            <span className="block text-slate-500">结束色</span>
            <input
              type="color"
              value={bgEnd}
              onChange={(e) => setBgEnd(e.target.value)}
              className="w-full h-8 rounded cursor-pointer"
            />
          </label>
        </div>

        <div>
          <div className="flex justify-between text-xs mb-1">
            <span>外边距留白</span>
            <span>{padding} px</span>
          </div>
          <input
            type="range"
            min={0}
            max={160}
            value={padding}
            onChange={(e) => setPadding(Number(e.target.value))}
            className="w-full accent-indigo-500"
          />
        </div>

        <div>
          <div className="flex justify-between text-xs mb-1">
            <span>图片圆角</span>
            <span>{borderRadius} px</span>
          </div>
          <input
            type="range"
            min={0}
            max={60}
            value={borderRadius}
            onChange={(e) => setBorderRadius(Number(e.target.value))}
            className="w-full accent-indigo-500"
          />
        </div>

        <div>
          <div className="flex justify-between text-xs mb-1">
            <span>阴影浓度</span>
            <span>{Math.round((shadowAlpha / 180) * 100)}%</span>
          </div>
          <input
            type="range"
            min={0}
            max={180}
            value={shadowAlpha}
            onChange={(e) => setShadowAlpha(Number(e.target.value))}
            className="w-full accent-indigo-500"
          />
        </div>

        <button
          disabled={!imagePath || busy}
          onClick={handleExport}
          className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white text-sm font-semibold flex items-center justify-center gap-1.5"
        >
          <Save className="w-4 h-4" /> {busy ? "渲染导出中..." : "高清导出 PNG"}
        </button>

        {status && <p className="text-xs text-slate-500 break-all">{status}</p>}
      </div>

      <div className="flex-1 bg-slate-200/70 dark:bg-zinc-900/70 border border-slate-200 dark:border-zinc-800 rounded-2xl flex items-center justify-center p-8 overflow-auto">
        {imagePath ? (
          <div
            className="inline-block shadow-xl transition-all"
            style={{
              padding: `${Math.round(padding * 0.6)}px`,
              background: `linear-gradient(135deg, ${bgStart}, ${bgEnd})`,
            }}
          >
            <img
              src={convertFileSrc(imagePath)}
              alt="美化预览"
              className="max-h-[65vh] w-auto block"
              style={{
                borderRadius: `${Math.round(borderRadius * 0.7)}px`,
                boxShadow:
                  shadowAlpha > 0
                    ? `0 16px 36px rgba(0, 0, 0, ${(shadowAlpha / 255).toFixed(2)})`
                    : "none",
              }}
            />
          </div>
        ) : (
          <p className="text-sm text-slate-400">请选择配图以实时预览渐变卡片效果</p>
        )}
      </div>
    </div>
  );
};
