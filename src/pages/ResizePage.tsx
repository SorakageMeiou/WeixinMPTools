import React, { useState } from "react";
import { open } from "@tauri-apps/plugin-dialog";
import { Scaling, FolderOpen } from "lucide-react";
import { runResizeBatch } from "../api/tauri";

const MODES = [
  { key: "pct" as const, label: "按百分比缩放 (%)" },
  { key: "fixed" as const, label: "固定宽高 (px)" },
  { key: "max" as const, label: "最长边限制 (px)" },
  { key: "min" as const, label: "最短边限制 (px)" },
];

export const ResizePage: React.FC = () => {
  const [mode, setMode] = useState<"pct" | "fixed" | "max" | "min">("pct");
  const [v1, setV1] = useState("50");
  const [v2, setV2] = useState("");
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);

  const handleRun = async () => {
    const num1 = Number(v1);
    if (!Number.isFinite(num1) || num1 <= 0) {
      setStatus("请输入有效的正数");
      return;
    }
    const dir = await open({ directory: true });
    if (typeof dir !== "string") return;

    setBusy(true);
    setStatus("SIMD 并行缩放处理中...");
    try {
      const res = await runResizeBatch({
        dir,
        mode,
        value1: num1,
        value2: v2.trim() ? Number(v2) : null,
      });
      setStatus(`已处理 ${res.succeeded} 张，失败 ${res.failed} 张，输出目录: ${res.outputDir}`);
    } catch (e) {
      setStatus(`处理失败: ${String(e)}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="max-w-lg mx-auto pt-8 space-y-6">
      <h2 className="text-2xl font-bold flex items-center gap-2">
        <Scaling className="w-6 h-6 text-emerald-600" /> 批量尺寸调整
      </h2>

      <div className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-2xl p-5 space-y-4">
        <div className="grid grid-cols-2 gap-2.5">
          {MODES.map((m) => (
            <button
              key={m.key}
              onClick={() => setMode(m.key)}
              className={`p-3 rounded-xl text-xs font-medium border text-left ${
                mode === m.key
                  ? "border-emerald-500 bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300"
                  : "border-slate-200 dark:border-zinc-700"
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>

        <div className="space-y-3">
          <input
            type="number"
            value={v1}
            onChange={(e) => setV1(e.target.value)}
            placeholder={mode === "pct" ? "百分比，例如 50" : "数值 1 (宽度或边长)"}
            className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-zinc-700 bg-transparent text-sm"
          />
          {mode === "fixed" && (
            <input
              type="number"
              value={v2}
              onChange={(e) => setV2(e.target.value)}
              placeholder="高度 (留空则按原比例自动计算)"
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-zinc-700 bg-transparent text-sm"
            />
          )}
        </div>

        <button
          disabled={busy}
          onClick={handleRun}
          className="w-full py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white font-semibold text-sm flex items-center justify-center gap-2"
        >
          <FolderOpen className="w-4 h-4" /> {busy ? "处理中..." : "选择文件夹并执行"}
        </button>

        {status && <p className="text-xs text-slate-500 break-all">{status}</p>}
      </div>
    </div>
  );
};
