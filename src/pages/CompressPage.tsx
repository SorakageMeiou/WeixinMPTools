import React, { useState } from "react";
import { open } from "@tauri-apps/plugin-dialog";
import { openPath } from "@tauri-apps/plugin-opener";
import { FilePlus2, FolderOpen, Play, Square, Trash2, Sparkles, ExternalLink } from "lucide-react";
import {
  cancelCompressTask,
  listImagesInDir,
  listImagesRecursive,
  runCompressBatch,
  type CompressProgress,
  type CompressSummary,
} from "../api/tauri";
import { useSettingsStore } from "../stores/useSettingsStore";

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export const CompressPage: React.FC = () => {
  const { compressQuality, compressPngStrategy, compressIncludeSubdirs, update } =
    useSettingsStore();
  const [maxMb, setMaxMb] = useState(5.0);
  const [format, setFormat] = useState<"Original" | "Jpg" | "WebP">("Original");
  const [stripExif, setStripExif] = useState(true);
  const [keepHd1080, setKeepHd1080] = useState(false);
  const [files, setFiles] = useState<string[]>([]);
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState<CompressProgress | null>(null);
  const [summary, setSummary] = useState<CompressSummary | null>(null);
  const [statusText, setStatusText] = useState("就绪");

  const addFiles = async () => {
    const selected = await open({
      multiple: true,
      filters: [{ name: "图片", extensions: ["jpg", "jpeg", "png", "webp"] }],
    });
    if (Array.isArray(selected)) {
      setFiles((prev) => Array.from(new Set([...prev, ...selected])));
    } else if (typeof selected === "string") {
      setFiles((prev) => Array.from(new Set([...prev, selected])));
    }
  };

  const addFolder = async () => {
    const dir = await open({ directory: true });
    if (typeof dir === "string") {
      const imgs = compressIncludeSubdirs
        ? await listImagesRecursive(dir)
        : await listImagesInDir(dir);
      setFiles((prev) => Array.from(new Set([...prev, ...imgs])));
    }
  };

  const handleRun = async () => {
    if (files.length === 0) return;
    setRunning(true);
    setProgress(null);
    setSummary(null);
    setStatusText("正在批量压缩...");
    try {
      const res = await runCompressBatch(
        files,
        {
          quality: compressQuality,
          maxMb,
          format,
          stripExif,
          keepHd1080,
          pngStrategy: compressPngStrategy,
        },
        (p) => setProgress(p)
      );
      setSummary(res);
      setStatusText(
        res.cancelled
          ? `已取消 (已完成 ${res.succeeded} 个)`
          : `完成！成功 ${res.succeeded} 个，失败 ${res.failed} 个`
      );
      if (res.succeeded === 1 && res.lastOutputDir) {
        await openPath(res.lastOutputDir).catch(() => {});
      }
    } catch (e) {
      setStatusText(`压缩出错: ${String(e)}`);
    } finally {
      setRunning(false);
    }
  };

  const pct =
    progress && progress.total > 0 ? Math.round((progress.completed / progress.total) * 100) : 0;

  const savedPercent =
    summary && summary.totalInputBytes > 0
      ? Math.max(
          0,
          ((summary.totalInputBytes - summary.totalOutputBytes) / summary.totalInputBytes) * 100
        )
      : 0;

  return (
    <div className="h-full flex gap-5">
      <div className="w-80 shrink-0 bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-2xl p-5 space-y-5 overflow-y-auto">
        <h2 className="text-lg font-bold">图片压缩</h2>

        <div className="p-3.5 rounded-xl border border-emerald-200 dark:border-emerald-500/30 bg-emerald-50/70 dark:bg-emerald-500/10 space-y-1.5">
          <label className="flex items-start gap-2.5 cursor-pointer">
            <input
              type="checkbox"
              checked={keepHd1080}
              onChange={(e) => setKeepHd1080(e.target.checked)}
              className="mt-0.5 accent-emerald-600"
            />
            <div>
              <div className="text-xs font-bold text-emerald-800 dark:text-emerald-300 flex items-center gap-1">
                <Sparkles className="w-3.5 h-3.5" /> 公众号大图清晰模式
              </div>
              <p className="text-[11px] text-emerald-700/80 dark:text-emerald-200/75 mt-0.5 leading-relaxed">
                保证图片最大宽度为 1080px，超宽图片自动等比例高质量缩放，避免上传公众号被二次压缩变糊。
              </p>
            </div>
          </label>
        </div>

        <div>
          <div className="flex justify-between text-xs mb-1">
            <span>目标质量</span>
            <span className="font-mono">{compressQuality}</span>
          </div>
          <input
            type="range"
            min={10}
            max={100}
            value={compressQuality}
            onChange={(e) => update("compressQuality", Number(e.target.value))}
            className="w-full accent-emerald-600"
          />
        </div>

        <div>
          <label className="text-xs font-medium block mb-1">单图最大体积 (MB)</label>
          <input
            type="number"
            step="0.5"
            min="0.1"
            value={maxMb}
            onChange={(e) => setMaxMb(Number(e.target.value))}
            className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-zinc-700 bg-transparent text-sm"
          />
        </div>

        <div>
          <label className="text-xs font-medium block mb-1.5">输出格式</label>
          <div className="grid grid-cols-3 gap-1.5">
            {(
              [
                ["原图格式", "Original"],
                ["Jpg", "Jpg"],
                ["WebP", "WebP"],
              ] as const
            ).map(([label, value]) => (
              <button
                key={value}
                onClick={() => setFormat(value)}
                className={`py-1.5 rounded-lg text-xs font-medium border ${
                  format === value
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
          <label className="text-xs font-medium block mb-1.5">PNG 处理策略</label>
          <div className="grid grid-cols-2 gap-1.5">
            {(
              [
                ["auto", "自动转 JPEG", "体积更小"],
                ["keep", "保持 PNG", "保留透明"],
              ] as const
            ).map(([value, label, hint]) => (
              <button
                key={value}
                onClick={() => update("compressPngStrategy", value)}
                className={`py-1.5 rounded-lg text-xs font-medium border leading-tight ${
                  compressPngStrategy === value
                    ? "border-emerald-500 bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300"
                    : "border-slate-200 dark:border-zinc-700"
                }`}
              >
                <div>{label}</div>
                <div className="text-[10px] opacity-70">{hint}</div>
              </button>
            ))}
          </div>
        </div>

        <label className="flex items-center gap-2 text-sm cursor-pointer">
          <input
            type="checkbox"
            checked={compressIncludeSubdirs}
            onChange={(e) => update("compressIncludeSubdirs", e.target.checked)}
            className="accent-emerald-600"
          />
          包含子目录
        </label>

        <label className="flex items-center gap-2 text-sm cursor-pointer">
          <input
            type="checkbox"
            checked={stripExif}
            onChange={(e) => setStripExif(e.target.checked)}
            className="accent-emerald-600"
          />
          移除 Exif 元数据（隐私保护）
        </label>
      </div>

      <div className="flex-1 flex flex-col gap-4 bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-2xl p-5">
        <div className="flex items-center gap-2.5 flex-wrap">
          <button
            onClick={addFiles}
            className="px-3.5 py-2 rounded-xl bg-slate-900 text-white dark:bg-zinc-100 dark:text-zinc-900 text-xs font-medium flex items-center gap-1.5"
          >
            <FilePlus2 className="w-4 h-4" /> 添加文件
          </button>
          <button
            onClick={addFolder}
            className="px-3.5 py-2 rounded-xl bg-slate-100 dark:bg-zinc-800 text-xs font-medium flex items-center gap-1.5"
          >
            <FolderOpen className="w-4 h-4" /> 添加文件夹
          </button>
          <button
            onClick={() => {
              setFiles([]);
              setSummary(null);
            }}
            className="px-3 py-2 rounded-xl bg-slate-100 dark:bg-zinc-800 text-xs flex items-center gap-1"
          >
            <Trash2 className="w-4 h-4" /> 清空
          </button>

          <div className="ml-auto flex items-center gap-2">
            {running ? (
              <button
                onClick={() => cancelCompressTask()}
                className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-500 text-white text-xs font-semibold flex items-center gap-1.5"
              >
                <Square className="w-3.5 h-3.5" /> 取消任务
              </button>
            ) : (
              <button
                disabled={files.length === 0}
                onClick={handleRun}
                className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white text-xs font-semibold flex items-center gap-1.5"
              >
                <Play className="w-3.5 h-3.5" /> 开始压缩 ({files.length})
              </button>
            )}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto rounded-xl border border-slate-200 dark:border-zinc-800 p-3 font-mono text-xs space-y-1 bg-slate-50 dark:bg-zinc-950">
          {files.length === 0 ? (
            <p className="text-slate-400">暂无待处理图片...</p>
          ) : (
            files.map((f) => (
              <div key={f} className="truncate text-slate-600 dark:text-zinc-300">
                {f}
              </div>
            ))
          )}
        </div>

        {summary && summary.succeeded > 0 && (
          <div className="flex items-center justify-between px-4 py-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/30 text-xs">
            <div className="flex items-center gap-4 text-emerald-800 dark:text-emerald-300 font-mono">
              <span>压缩前: {formatSize(summary.totalInputBytes)}</span>
              <span>压缩后: {formatSize(summary.totalOutputBytes)}</span>
              <span className="font-bold">节省 {savedPercent.toFixed(1)}%</span>
            </div>
            {summary.lastOutputDir && (
              <button
                onClick={() => openPath(summary.lastOutputDir!).catch(() => {})}
                className="text-emerald-700 dark:text-emerald-300 font-semibold flex items-center gap-1 hover:underline"
              >
                打开输出目录 <ExternalLink className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        )}

        <div className="space-y-1.5">
          <div className="flex justify-between text-xs text-slate-500">
            <span>{statusText}</span>
            {progress && (
              <span>
                {progress.completed} / {progress.total} ({pct}%)
              </span>
            )}
          </div>
          <div className="w-full h-2 rounded-full bg-slate-200 dark:bg-zinc-800 overflow-hidden">
            <div
              className="h-full bg-emerald-500 transition-all duration-150"
              style={{ width: `${pct}%` }}
            />
          </div>
        </div>
      </div>
    </div>
  );
};
