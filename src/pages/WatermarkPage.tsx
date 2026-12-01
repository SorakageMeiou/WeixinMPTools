import React, { useState } from "react";
import { open, save } from "@tauri-apps/plugin-dialog";
import { revealItemInDir } from "@tauri-apps/plugin-opener";
import { convertFileSrc } from "@tauri-apps/api/core";
import { join } from "@tauri-apps/api/path";
import { Droplets, FolderOpen, Save, Image as ImageIcon, Type, Layers } from "lucide-react";
import { runWatermark, type WatermarkKind, type WatermarkPosition } from "../api/tauri";
import { useSettingsStore } from "../stores/useSettingsStore";
import { useT } from "../i18n";

const FONTS = ["微软雅黑", "宋体", "黑体", "Arial", "Times New Roman"];
const PRESET_COLORS = ["#ffffff", "#000000", "#e2e8f0", "#ef4444", "#f59e0b"];

const fileStem = (p: string) => {
  const base = p.split(/[\\/]/).pop() ?? "image";
  return base.replace(/\.[^.]+$/, "");
};

export const WatermarkPage: React.FC = () => {
  const t = useT();
  const { watermarkText, watermarkSize, watermarkOpacity, update } = useSettingsStore();
  const [kind, setKind] = useState<WatermarkKind>("text");
  const [position, setPosition] = useState<WatermarkPosition>("bottom-right");
  const [color, setColor] = useState("#ffffff");
  const [fontFamily, setFontFamily] = useState(FONTS[0]);
  const [rotation, setRotation] = useState(0);
  const [imageScale, setImageScale] = useState(0.2);
  const [imagePath, setImagePath] = useState<string | null>(null);
  const [logoPath, setLogoPath] = useState<string | null>(null);
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);

  const POSITIONS: { key: WatermarkPosition; label: string }[] = [
    { key: "top-left", label: t("左上", "Top left") },
    { key: "top-center", label: t("上中", "Top center") },
    { key: "top-right", label: t("右上", "Top right") },
    { key: "center-left", label: t("左中", "Middle left") },
    { key: "center", label: t("居中", "Center") },
    { key: "center-right", label: t("右中", "Middle right") },
    { key: "bottom-left", label: t("左下", "Bottom left") },
    { key: "bottom-center", label: t("下中", "Bottom center") },
    { key: "bottom-right", label: t("右下", "Bottom right") },
    { key: "tile", label: t("满屏平铺", "Tile") },
  ];

  const pickImage = async () => {
    const selected = await open({
      multiple: false,
      filters: [{ name: t("图片", "Images"), extensions: ["jpg", "jpeg", "png", "webp"] }],
    });
    if (typeof selected === "string") setImagePath(selected);
  };

  const pickLogo = async () => {
    const selected = await open({
      multiple: false,
      filters: [{ name: t("水印图片", "Watermark image"), extensions: ["png", "jpg", "jpeg", "webp"] }],
    });
    if (typeof selected === "string") setLogoPath(selected);
  };

  const baseRequest = (input: string, output: string) => ({
    inputPath: input,
    outputPath: output,
    kind,
    text: watermarkText,
    fontSize: watermarkSize,
    opacity: watermarkOpacity,
    position,
    color,
    fontFamily,
    imagePath: kind === "image" ? logoPath : null,
    imageScale,
    rotation,
  });

  const handleExport = async () => {
    if (!imagePath) return;
    const ext = "png";
    const outPath = await save({
      defaultPath: `${fileStem(imagePath)}_watermarked.${ext}`,
      filters: [{ name: t("PNG 图片", "PNG image"), extensions: [ext] }],
    });
    if (!outPath) return;
    setBusy(true);
    try {
      const saved = await runWatermark(baseRequest(imagePath, outPath));
      setStatus(t(`水印导出成功: ${saved}`, `Watermark saved: ${saved}`));
    } catch (e) {
      setStatus(t(`导出失败: ${String(e)}`, `Export failed: ${String(e)}`));
    } finally {
      setBusy(false);
    }
  };

  const handleBatch = async () => {
    const files = await open({
      multiple: true,
      filters: [{ name: t("图片", "Images"), extensions: ["jpg", "jpeg", "png", "webp"] }],
    });
    const list = Array.isArray(files) ? files : typeof files === "string" ? [files] : [];
    if (list.length === 0) return;
    const dir = await open({
      directory: true,
      title: t("选择批量输出文件夹", "Choose output folder"),
    });
    if (typeof dir !== "string") return;
    setBusy(true);
    setStatus(t(`批量处理中 0 / ${list.length}`, `Processing 0 / ${list.length}`));
    let ok = 0;
    try {
      for (let i = 0; i < list.length; i += 1) {
        const out = await join(dir, `${fileStem(list[i])}_watermarked.png`);
        await runWatermark(baseRequest(list[i], out));
        ok += 1;
        setStatus(t(`批量处理中 ${ok} / ${list.length}`, `Processing ${ok} / ${list.length}`));
      }
      setStatus(
        t(
          `批量水印完成：${ok} / ${list.length} 张 → ${dir}`,
          `Batch done: ${ok} / ${list.length} → ${dir}`,
        ),
      );
    } catch (e) {
      setStatus(
        t(
          `批量处理中断（已成功 ${ok} 张）: ${String(e)}`,
          `Batch interrupted (${ok} done): ${String(e)}`,
        ),
      );
    } finally {
      setBusy(false);
    }
  };

  const previewPositionClass: Record<Exclude<WatermarkPosition, "tile">, string> = {
    "top-left": "items-start justify-start p-5",
    "top-center": "items-start justify-center p-5",
    "top-right": "items-start justify-end p-5",
    "center-left": "items-center justify-start p-5",
    center: "items-center justify-center",
    "center-right": "items-center justify-end p-5",
    "bottom-left": "items-end justify-start p-5",
    "bottom-center": "items-end justify-center p-5",
    "bottom-right": "items-end justify-end p-5",
  };

  return (
    <div className="h-full flex gap-5">
      <div className="w-[21rem] shrink-0 bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-2xl p-5 space-y-3.5 overflow-y-auto">
        <h2 className="text-lg font-bold flex items-center gap-2">
          <Droplets className="w-5 h-5 text-sky-500" /> {t("添加水印", "Watermark")}
        </h2>

        {/* 水印类型 */}
        <div className="grid grid-cols-2 gap-2">
          {(
            [
              ["text", t("文字水印", "Text"), Type],
              ["image", t("图片水印", "Image"), ImageIcon],
            ] as const
          ).map(([v, label, Icon]) => (
            <button
              key={v}
              onClick={() => setKind(v)}
              className={`py-2 rounded-lg text-xs font-medium border flex items-center justify-center gap-1.5 ${
                kind === v
                  ? "border-sky-500 bg-sky-50 text-sky-700 dark:bg-sky-500/15 dark:text-sky-300"
                  : "border-slate-200 dark:border-zinc-700"
              }`}
            >
              <Icon className="w-3.5 h-3.5" /> {label}
            </button>
          ))}
        </div>

        {kind === "text" ? (
          <>
            <div>
              <label className="text-xs font-medium block mb-1">{t("水印文字", "Watermark text")}</label>
              <input
                value={watermarkText}
                onChange={(e) => update("watermarkText", e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-zinc-700 bg-transparent text-sm"
              />
            </div>

            <div>
              <label className="text-xs font-medium block mb-1">{t("字体", "Font")}</label>
              <select
                value={fontFamily}
                onChange={(e) => setFontFamily(e.target.value)}
                className="w-full px-2 py-2 rounded-lg border border-slate-300 dark:border-zinc-700 bg-transparent text-xs"
              >
                {FONTS.map((f) => (
                  <option key={f} value={f}>
                    {f}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="text-xs font-medium block mb-1.5">{t("文字颜色", "Text color")}</label>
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
                <span>{t("字号", "Font size")}</span>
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
          </>
        ) : (
          <>
            <button
              onClick={() => void pickLogo()}
              className="w-full py-2 rounded-lg border border-dashed border-slate-300 dark:border-zinc-700 text-xs flex items-center justify-center gap-1.5"
            >
              <ImageIcon className="w-3.5 h-3.5" />
              {logoPath
                ? fileStem(logoPath)
                : t("选择水印图片 (建议透明 PNG)", "Choose watermark image (transparent PNG)")}
            </button>
            <div>
              <div className="flex justify-between text-xs mb-1">
                <span>{t("相对原图宽度", "Relative to image width")}</span>
                <span>{Math.round(imageScale * 100)}%</span>
              </div>
              <input
                type="range"
                min={0.05}
                max={1}
                step={0.01}
                value={imageScale}
                onChange={(e) => setImageScale(Number(e.target.value))}
                className="w-full accent-sky-500"
              />
            </div>
          </>
        )}

        <div>
          <label className="text-xs font-medium block mb-1.5">{t("水印位置", "Position")}</label>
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
          <div className="flex justify-between text-xs mb-1">
            <span>{t("旋转角度", "Rotation")}</span>
            <span>{rotation}°</span>
          </div>
          <input
            type="range"
            min={0}
            max={360}
            step={5}
            value={rotation}
            onChange={(e) => setRotation(Number(e.target.value))}
            className="w-full accent-sky-500"
          />
        </div>

        <div>
          <div className="flex justify-between text-xs mb-1">
            <span>{t("不透明度", "Opacity")}</span>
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
          onClick={() => void pickImage()}
          className="w-full py-2.5 rounded-xl bg-slate-900 text-white dark:bg-zinc-100 dark:text-zinc-900 text-sm font-medium flex items-center justify-center gap-1.5"
        >
          <FolderOpen className="w-4 h-4" />{" "}
          {imagePath ? t("重新选择图片", "Choose another image") : t("选择图片", "Choose image")}
        </button>

        <button
          disabled={!imagePath || busy || (kind === "image" && !logoPath)}
          onClick={() => void handleExport()}
          className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white text-sm font-semibold flex items-center justify-center gap-1.5"
        >
          <Save className="w-4 h-4" />{" "}
          {busy ? t("处理中...", "Processing...") : t("处理并保存", "Apply and save")}
        </button>

        <button
          disabled={busy || (kind === "image" && !logoPath)}
          onClick={() => void handleBatch()}
          className="w-full py-2.5 rounded-xl border border-dashed border-slate-300 dark:border-zinc-700 hover:border-emerald-500 disabled:opacity-40 text-xs font-medium flex items-center justify-center gap-1.5"
        >
          <Layers className="w-4 h-4" /> {t("批量添加水印", "Batch watermark")}
        </button>

        {imagePath && (
          <button
            onClick={() => void revealItemInDir(imagePath)}
            className="w-full text-[11px] text-slate-500 hover:text-sky-600"
          >
            {t("在资源管理器中打开原图", "Reveal original in Explorer")}
          </button>
        )}

        {status && <p className="text-xs text-slate-500 break-all">{status}</p>}
      </div>

      <div className="flex-1 bg-slate-200/70 dark:bg-zinc-900/70 border border-slate-200 dark:border-zinc-800 rounded-2xl flex items-center justify-center p-6 overflow-hidden">
        {imagePath ? (
          <div className="relative inline-block max-h-full overflow-hidden rounded shadow-lg">
            <img
              src={convertFileSrc(imagePath)}
              alt={t("水印预览", "Preview")}
              className="max-h-[75vh] w-auto block"
            />
            {position === "tile" ? (
              <div
                className="pointer-events-none absolute inset-0 grid grid-cols-3 grid-rows-3 place-items-center select-none font-bold"
                style={{
                  fontSize: `${Math.max(14, watermarkSize * 0.6)}px`,
                  color,
                  opacity: watermarkOpacity,
                  fontFamily,
                }}
              >
                {Array.from({ length: 9 }).map((_, idx) => (
                  <span key={idx} style={{ transform: `rotate(${rotation}deg)` }}>
                    {kind === "text" ? watermarkText : "LOGO"}
                  </span>
                ))}
              </div>
            ) : (
              <div
                className={`pointer-events-none absolute inset-0 flex font-bold select-none ${previewPositionClass[position]}`}
                style={{
                  fontSize: `${watermarkSize}px`,
                  color,
                  opacity: watermarkOpacity,
                  fontFamily,
                }}
              >
                <span style={{ transform: `rotate(${rotation}deg)` }}>
                  {kind === "text" ? watermarkText : "LOGO"}
                </span>
              </div>
            )}
          </div>
        ) : (
          <p className="text-sm text-slate-400">
            {t("选择图片以实时预览水印效果", "Choose an image to preview the watermark")}
          </p>
        )}
      </div>
    </div>
  );
};
