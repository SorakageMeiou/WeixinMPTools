import React, { useState } from "react";
import { open, save } from "@tauri-apps/plugin-dialog";
import { Crop, FolderOpen } from "lucide-react";
import { ImageCropperModal } from "../components/ImageCropperModal";
import { runCropSave } from "../api/tauri";

const RATIOS: { label: string; value: number | null }[] = [
  { label: "自由比例", value: null },
  { label: "1:1 (正方形)", value: 1.0 },
  { label: "4:3", value: 4 / 3 },
  { label: "16:9", value: 16 / 9 },
  { label: "2.35:1 (公众号头图)", value: 2.35 },
];

export const CropPage: React.FC = () => {
  const [ratio, setRatio] = useState<number | null>(null);
  const [activePath, setActivePath] = useState<string | null>(null);
  const [status, setStatus] = useState("");

  const handleOpen = async () => {
    const selected = await open({
      multiple: false,
      filters: [{ name: "图片", extensions: ["jpg", "jpeg", "png", "bmp", "webp"] }],
    });
    if (typeof selected === "string") {
      setActivePath(selected);
    }
  };

  return (
    <div className="max-w-2xl mx-auto pt-8 text-center space-y-6">
      <h2 className="text-2xl font-bold inline-flex items-center gap-2">
        <Crop className="w-6 h-6 text-emerald-600" /> 自由与定比裁剪
      </h2>

      <div className="flex flex-wrap justify-center gap-2">
        {RATIOS.map((r) => (
          <button
            key={r.label}
            onClick={() => setRatio(r.value)}
            className={`px-4 py-2 rounded-xl text-sm border ${
              ratio === r.value
                ? "border-emerald-500 bg-emerald-50 text-emerald-700 font-semibold dark:bg-emerald-500/15 dark:text-emerald-300"
                : "border-slate-200 dark:border-zinc-700"
            }`}
          >
            {r.label}
          </button>
        ))}
      </div>

      <button
        onClick={handleOpen}
        className="px-8 py-4 rounded-2xl bg-emerald-600 hover:bg-emerald-500 text-white font-semibold inline-flex items-center gap-2 shadow-lg"
      >
        <FolderOpen className="w-5 h-5" /> 打开图片开始裁剪
      </button>

      {status && <p className="text-sm text-slate-500 break-all">{status}</p>}

      {activePath && (
        <ImageCropperModal
          imagePath={activePath}
          targetRatio={ratio}
          onCancel={() => setActivePath(null)}
          onConfirm={async (crop) => {
            const input = activePath;
            setActivePath(null);
            const outPath = await save({
              defaultPath: "cropped.png",
              filters: [{ name: "PNG 图片", extensions: ["png"] }],
            });
            if (!outPath) return;
            try {
              const saved = await runCropSave(input, crop, outPath);
              setStatus(`裁剪完成，已保存至: ${saved}`);
            } catch (e) {
              setStatus(`裁剪失败: ${String(e)}`);
            }
          }}
        />
      )}
    </div>
  );
};
