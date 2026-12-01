import React, { useEffect, useState } from "react";
import { open } from "@tauri-apps/plugin-dialog";
import { Sparkles, Image as ImageIcon, Blocks } from "lucide-react";
import { listInstalledModules, runAiMatting } from "../api/tauri";
import { useT } from "../i18n";

interface MattingPageProps {
  onOpenModules: () => void;
}

export const MattingPage: React.FC<MattingPageProps> = ({ onOpenModules }) => {
  const t = useT();
  const [modelReady, setModelReady] = useState(false);
  const [imagePath, setImagePath] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<string>("");

  useEffect(() => {
    listInstalledModules()
      .then((list) => setModelReady(list.some((name) => name.endsWith(".onnx"))))
      .catch(() => setModelReady(false));
  }, []);

  const pickImage = async () => {
    const selected = await open({
      multiple: false,
      filters: [{ name: t("图片", "Images"), extensions: ["jpg", "jpeg", "png", "webp"] }],
    });
    if (typeof selected === "string") setImagePath(selected);
  };

  const handleRun = async () => {
    if (!imagePath) return;
    setBusy(true);
    setStatus(t("本地 ONNX 推理中...", "Running local ONNX inference..."));
    try {
      const outPath = await runAiMatting(imagePath);
      setStatus(t(`抠图完成，已保存至: ${outPath}`, `Done. Saved to: ${outPath}`));
    } catch (e) {
      setStatus(t(`失败: ${String(e)}`, `Failed: ${String(e)}`));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="max-w-2xl mx-auto pt-6 space-y-6 text-center">
      <div>
        <h2 className="text-2xl font-bold inline-flex items-center gap-2">
          <Sparkles className="w-6 h-6 text-violet-500" />{" "}
          {t("AI 智能抠图 (本地 ONNX)", "AI Matting (local ONNX)")}
        </h2>
        <p className="text-sm text-slate-500 mt-1">
          {t(
            "模型按需从内置网络下载并经 SHA-256 校验，下载后全程离线运行",
            "Models are downloaded on demand and verified with SHA-256, then run fully offline",
          )}
        </p>
      </div>

      {!modelReady ? (
        <div className="p-6 rounded-2xl border border-amber-300 dark:border-amber-500/40 bg-amber-50 dark:bg-amber-500/10 space-y-3">
          <p className="text-sm font-medium text-amber-800 dark:text-amber-200">
            {t("尚未下载 AI 抠图模型 (u2netp.onnx)", "AI matting model (u2netp.onnx) is not installed")}
          </p>
          <button
            onClick={onOpenModules}
            className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-500 text-white text-sm font-medium inline-flex items-center gap-1.5"
          >
            <Blocks className="w-4 h-4" />{" "}
            {t("前往「扩展模块」一键下载", "Open Modules to download")}
          </button>
        </div>
      ) : (
        <div className="space-y-5">
          <button
            onClick={pickImage}
            className="w-full h-44 rounded-2xl border-2 border-dashed border-slate-300 dark:border-zinc-700 hover:border-violet-500 flex flex-col items-center justify-center gap-2 text-slate-500"
          >
            <ImageIcon className="w-8 h-8" />
            <span className="text-sm">
              {imagePath
                ? t(`已选择: ${imagePath}`, `Selected: ${imagePath}`)
                : t("点击选择需要去背景的图片", "Click to choose an image")}
            </span>
          </button>

          <button
            disabled={!imagePath || busy}
            onClick={handleRun}
            className="px-8 py-3 rounded-xl bg-violet-600 hover:bg-violet-500 disabled:opacity-40 text-white font-semibold text-sm"
          >
            {busy ? t("AI 推理中...", "Running...") : t("开始离线抠图", "Remove background")}
          </button>

          {status && <p className="text-sm text-slate-600 dark:text-zinc-300 break-all">{status}</p>}
        </div>
      )}
    </div>
  );
};
