import React, { useState } from "react";
import { open } from "@tauri-apps/plugin-dialog";
import { RefreshCw, FilePlus2, FolderOpen } from "lucide-react";
import { listImagesInDir, runConvertBatch } from "../api/tauri";
import { useSettingsStore } from "../stores/useSettingsStore";
import { useT } from "../i18n";

const FORMATS = ["jpg", "png", "webp", "bmp"] as const;

export const ConvertPage: React.FC = () => {
  const t = useT();
  const { convertQuality, update } = useSettingsStore();
  const [target, setTarget] = useState<(typeof FORMATS)[number]>("jpg");
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);

  const lossy = target === "jpg" || target === "webp";

  const exec = async (files: string[]) => {
    if (files.length === 0) return;
    setBusy(true);
    setStatus(
      t(
        `正在并行转换 ${files.length} 个文件为 .${target} ...`,
        `Converting ${files.length} file(s) to .${target} ...`,
      ),
    );
    try {
      const res = await runConvertBatch(files, target, convertQuality);
      setStatus(
        t(
          `转换完成：成功 ${res.succeeded} 个，失败 ${res.failed} 个`,
          `Done: ${res.succeeded} succeeded, ${res.failed} failed`,
        ),
      );
    } catch (e) {
      setStatus(t(`转换出错: ${String(e)}`, `Convert failed: ${String(e)}`));
    } finally {
      setBusy(false);
    }
  };

  const pickFiles = async () => {
    const selected = await open({
      multiple: true,
      filters: [{ name: t("图片", "Images"), extensions: ["jpg", "jpeg", "png", "webp", "bmp"] }],
    });
    if (Array.isArray(selected)) await exec(selected);
    else if (typeof selected === "string") await exec([selected]);
  };

  const pickDir = async () => {
    const dir = await open({ directory: true });
    if (typeof dir === "string") {
      const imgs = await listImagesInDir(dir);
      await exec(imgs);
    }
  };

  return (
    <div className="max-w-xl mx-auto pt-10 text-center space-y-6">
      <h2 className="text-2xl font-bold inline-flex items-center gap-2">
        <RefreshCw className="w-6 h-6 text-emerald-600" /> {t("批量格式转换", "Batch convert")}
      </h2>

      <div className="inline-flex p-1.5 rounded-2xl bg-slate-200/70 dark:bg-zinc-800 gap-1">
        {FORMATS.map((fmt) => (
          <button
            key={fmt}
            onClick={() => setTarget(fmt)}
            className={`px-6 py-2 rounded-xl text-sm font-semibold uppercase transition ${
              target === fmt
                ? "bg-white dark:bg-zinc-900 shadow text-emerald-600"
                : "text-slate-600 dark:text-zinc-400"
            }`}
          >
            {fmt}
          </button>
        ))}
      </div>

      <div className="max-w-sm mx-auto px-4 py-3 rounded-2xl border border-slate-200 dark:border-zinc-800 bg-white/60 dark:bg-zinc-900/60">
        <div className="flex justify-between text-xs mb-1.5">
          <span className={lossy ? "" : "text-slate-400"}>{t("输出质量", "Output quality")}</span>
          <span className="font-mono">
            {convertQuality}
            {lossy ? "" : t("（无损格式忽略）", " (ignored for lossless)")}
          </span>
        </div>
        <input
          type="range"
          min={1}
          max={100}
          value={convertQuality}
          disabled={!lossy}
          onChange={(e) => update("convertQuality", Number(e.target.value))}
          className="w-full accent-emerald-600 disabled:opacity-40"
        />
        <p className="text-[11px] text-slate-500 mt-1.5 text-left leading-relaxed">
          {t(
            "默认 90。数值越低体积越小、画质损失越明显；仅对 JPEG / WebP 生效。",
            "Default 90. Lower values mean smaller files and more visible loss; applies to JPEG / WebP only.",
          )}
        </p>
      </div>

      <div className="flex justify-center gap-4">
        <button
          disabled={busy}
          onClick={() => void pickFiles()}
          className="px-6 py-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white text-sm font-semibold flex items-center gap-2"
        >
          <FilePlus2 className="w-4 h-4" /> {t("选择文件 (单/多)", "Choose files")}
        </button>
        <button
          disabled={busy}
          onClick={() => void pickDir()}
          className="px-6 py-3.5 rounded-xl bg-slate-900 dark:bg-zinc-100 text-white dark:text-zinc-900 disabled:opacity-40 text-sm font-semibold flex items-center gap-2"
        >
          <FolderOpen className="w-4 h-4" /> {t("选择文件夹 (批量)", "Choose folder (batch)")}
        </button>
      </div>

      {status && <p className="text-sm text-slate-500">{status}</p>}
    </div>
  );
};
