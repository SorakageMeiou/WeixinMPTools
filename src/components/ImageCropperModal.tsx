import React, { useEffect, useRef, useState } from "react";
import { convertFileSrc } from "@tauri-apps/api/core";
import { Check, X } from "lucide-react";
import type { CropRect } from "../api/tauri";
import { useT } from "../i18n";

interface ImageCropperModalProps {
  imagePath: string;
  targetRatio: number | null; // null 表示自由比例
  title?: string;
  onConfirm: (crop: CropRect) => void;
  onCancel: () => void;
}

export const ImageCropperModal: React.FC<ImageCropperModalProps> = ({
  imagePath,
  targetRatio,
  title,
  onConfirm,
  onCancel,
}) => {
  const t = useT();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const [naturalSize, setNaturalSize] = useState({ w: 0, h: 0 });
  const [rect, setRect] = useState({ x: 0, y: 0, w: 200, h: 200 });
  const [layout, setLayout] = useState({ offX: 0, offY: 0, scale: 1, dispW: 0, dispH: 0 });
  const dragMode = useRef<"move" | "resize" | null>(null);
  const lastPos = useRef({ x: 0, y: 0 });

  useEffect(() => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      imgRef.current = img;
      setNaturalSize({ w: img.naturalWidth, h: img.naturalHeight });
      initCanvas(img);
    };
    img.src = convertFileSrc(imagePath);
  }, [imagePath, targetRatio]);

  const initCanvas = (img: HTMLImageElement) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const cw = canvas.clientWidth || 900;
    const ch = canvas.clientHeight || 620;
    canvas.width = cw;
    canvas.height = ch;

    const scale = Math.min((cw * 0.92) / img.naturalWidth, (ch * 0.92) / img.naturalHeight, 1);
    const dispW = img.naturalWidth * scale;
    const dispH = img.naturalHeight * scale;
    const offX = (cw - dispW) / 2;
    const offY = (ch - dispH) / 2;

    let rw = dispW * 0.8;
    let rh = targetRatio ? rw / targetRatio : dispH * 0.8;
    if (targetRatio && rh > dispH * 0.8) {
      rh = dispH * 0.8;
      rw = rh * targetRatio;
    }

    setLayout({ offX, offY, scale, dispW, dispH });
    setRect({ x: offX + (dispW - rw) / 2, y: offY + (dispH - rh) / 2, w: rw, h: rh });
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    const img = imgRef.current;
    if (!canvas || !img) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const { width: cw, height: ch } = canvas;
    ctx.clearRect(0, 0, cw, ch);
    ctx.fillStyle = "#18181b";
    ctx.fillRect(0, 0, cw, ch);

    ctx.drawImage(img, layout.offX, layout.offY, layout.dispW, layout.dispH);

    // 暗色遮罩
    ctx.fillStyle = "rgba(0, 0, 0, 0.55)";
    ctx.fillRect(0, 0, cw, rect.y);
    ctx.fillRect(0, rect.y + rect.h, cw, ch - (rect.y + rect.h));
    ctx.fillRect(0, rect.y, rect.x, rect.h);
    ctx.fillRect(rect.x + rect.w, rect.y, cw - (rect.x + rect.w), rect.h);

    // 裁剪框与右下角缩放手柄
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 2;
    ctx.strokeRect(rect.x, rect.y, rect.w, rect.h);

    ctx.fillStyle = "#ef4444";
    ctx.beginPath();
    ctx.arc(rect.x + rect.w, rect.y + rect.h, 9, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // 尺寸标签
    const realW = Math.round(rect.w / layout.scale);
    const realH = Math.round(rect.h / layout.scale);
    const label = `${realW} × ${realH} ${targetRatio ? `(${targetRatio}:1)` : t("(自由)", "(free)")}`;
    ctx.font = "bold 13px sans-serif";
    ctx.fillStyle = "#ffffff";
    ctx.fillText(label, rect.x + 6, Math.max(18, rect.y - 8));
  }, [rect, layout, targetRatio]);

  const getPointer = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    return { x: e.clientX - box.left, y: e.clientY - box.top };
  };

  const onMouseDown = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const p = getPointer(e);
    const hitResize =
      Math.hypot(p.x - (rect.x + rect.w), p.y - (rect.y + rect.h)) <= 18;
    const hitMove =
      p.x >= rect.x && p.x <= rect.x + rect.w && p.y >= rect.y && p.y <= rect.y + rect.h;

    if (hitResize) dragMode.current = "resize";
    else if (hitMove) dragMode.current = "move";
    else dragMode.current = null;
    lastPos.current = p;
  };

  const onMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!dragMode.current) return;
    const p = getPointer(e);
    const dx = p.x - lastPos.current.x;
    const dy = p.y - lastPos.current.y;
    lastPos.current = p;

    setRect((prev) => {
      if (dragMode.current === "move") {
        const nx = Math.max(layout.offX, Math.min(prev.x + dx, layout.offX + layout.dispW - prev.w));
        const ny = Math.max(layout.offY, Math.min(prev.y + dy, layout.offY + layout.dispH - prev.h));
        return { ...prev, x: nx, y: ny };
      } else {
        const nw = Math.max(40, prev.w + dx);
        const nh = targetRatio ? nw / targetRatio : Math.max(40, prev.h + dy);
        if (prev.x + nw <= layout.offX + layout.dispW && prev.y + nh <= layout.offY + layout.dispH) {
          return { ...prev, w: nw, h: nh };
        }
        return prev;
      }
    });
  };

  const handleConfirm = () => {
    const crop: CropRect = {
      x: Math.max(0, Math.round((rect.x - layout.offX) / layout.scale)),
      y: Math.max(0, Math.round((rect.y - layout.offY) / layout.scale)),
      width: Math.min(naturalSize.w, Math.max(1, Math.round(rect.w / layout.scale))),
      height: Math.min(naturalSize.h, Math.max(1, Math.round(rect.h / layout.scale))),
    };
    onConfirm(crop);
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-6">
      <div className="bg-zinc-900 border border-zinc-700 rounded-2xl w-full max-w-5xl h-[85vh] flex flex-col overflow-hidden shadow-2xl">
        <div className="px-5 py-3.5 border-b border-zinc-800 flex items-center justify-between text-white">
          <div>
            <h3 className="font-semibold">{title ?? t("图片裁剪", "Crop image")}</h3>
            <p className="text-xs text-zinc-400">
              {t("拖动方框移动位置 · 拖动右下角红点缩放", "Drag the box to move, drag the red handle to resize")}{" "}
              {targetRatio ? `(${targetRatio}:1)` : t("(自由比例)", "(free ratio)")}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={onCancel}
              className="px-3 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-sm flex items-center gap-1"
            >
              <X className="w-4 h-4" /> {t("取消", "Cancel")}
            </button>
            <button
              onClick={handleConfirm}
              className="px-4 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-sm font-medium flex items-center gap-1"
            >
              <Check className="w-4 h-4" /> {t("确认裁剪", "Crop")}
            </button>
          </div>
        </div>
        <div className="flex-1 relative">
          <canvas
            ref={canvasRef}
            onMouseDown={onMouseDown}
            onMouseMove={onMouseMove}
            onMouseUp={() => (dragMode.current = null)}
            onMouseLeave={() => (dragMode.current = null)}
            className="w-full h-full cursor-move block"
          />
        </div>
      </div>
    </div>
  );
};
