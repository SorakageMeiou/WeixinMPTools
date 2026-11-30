import React, { useMemo, useState } from "react";
import { save } from "@tauri-apps/plugin-dialog";
import { writeTextFile } from "@tauri-apps/plugin-fs";
import { writeText } from "@tauri-apps/plugin-clipboard-manager";
import { FileText, Link2, Download, Wand2, Copy, Eraser } from "lucide-react";
import { checkArticleLinks, type LinkCheckItem } from "../api/tauri";

/** 盘古之白：自动在中文与英文/数字之间插入空格 */
function addCjkSpacing(text: string): string {
  return text
    .replace(/([\u4e00-\u9fa5])([A-Za-z0-9])/g, "$1 $2")
    .replace(/([A-Za-z0-9])([\u4e00-\u9fa5])/g, "$1 $2");
}

/** 清理多余空行与行尾空格，统一公众号段落间距 */
function cleanParagraphs(text: string): string {
  return text
    .split(/\r?\n/)
    .map((line) => line.trimEnd())
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export const ArticlePage: React.FC = () => {
  const [content, setContent] = useState("");
  const [checking, setChecking] = useState(false);
  const [links, setLinks] = useState<LinkCheckItem[]>([]);
  const [notice, setNotice] = useState("");

  const stats = useMemo(() => {
    const trimmed = content.trim();
    const total = trimmed.length;
    const noSpace = trimmed.replace(/\s+/g, "").length;
    const paragraphs = trimmed
      ? trimmed.split("\n").filter((line) => line.trim().length > 0).length
      : 0;
    const readMinutes = Math.max(1, Math.round(noSpace / 400));
    return { total, noSpace, paragraphs, readMinutes };
  }, [content]);

  const handlePangu = () => {
    setContent((prev) => addCjkSpacing(prev));
    setNotice("已完成中英文与数字自动加空格");
  };

  const handleCleanLines = () => {
    setContent((prev) => cleanParagraphs(prev));
    setNotice("已清理多余空行与行尾空格");
  };

  const handleCopyAll = async () => {
    await writeText(content).catch(() => navigator.clipboard.writeText(content));
    setNotice("正文已复制到剪贴板");
  };

  const handleCheckLinks = async () => {
    setChecking(true);
    setNotice("");
    try {
      const res = await checkArticleLinks(content);
      setLinks(res);
      if (res.length === 0) setNotice("正文中未检测到 HTTP/HTTPS 链接");
    } catch (e) {
      setNotice(`检测失败: ${String(e)}`);
    } finally {
      setChecking(false);
    }
  };

  const handleExport = async (ext: "md" | "txt") => {
    const path = await save({
      defaultPath: `article.${ext}`,
      filters: [{ name: ext.toUpperCase(), extensions: [ext] }],
    });
    if (!path) return;
    await writeTextFile(path, content);
    setNotice(`已导出至: ${path}`);
  };

  return (
    <div className="h-full flex flex-col gap-4 max-w-5xl mx-auto">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <h2 className="text-2xl font-bold flex items-center gap-2">
          <FileText className="w-6 h-6 text-emerald-600" /> 文章辅助工具
        </h2>
        <div className="flex gap-4 text-xs text-slate-500 font-mono bg-white dark:bg-zinc-900 px-4 py-2 rounded-xl border border-slate-200 dark:border-zinc-800">
          <span>字符: {stats.total}</span>
          <span>去空: {stats.noSpace}</span>
          <span>段落: {stats.paragraphs}</span>
          <span>预计阅读: {stats.readMinutes} 分钟</span>
        </div>
      </div>

      <div className="flex items-center gap-2 flex-wrap">
        <button
          disabled={!content.trim()}
          onClick={handlePangu}
          className="px-3.5 py-2 rounded-xl bg-indigo-50 hover:bg-indigo-100 dark:bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 disabled:opacity-40 text-xs font-semibold flex items-center gap-1.5"
        >
          <Wand2 className="w-3.5 h-3.5" /> 中英文自动加空格
        </button>
        <button
          disabled={!content.trim()}
          onClick={handleCleanLines}
          className="px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-zinc-800 disabled:opacity-40 text-xs font-semibold flex items-center gap-1.5"
        >
          <Eraser className="w-3.5 h-3.5" /> 清理多余空行
        </button>
        <button
          disabled={!content.trim()}
          onClick={handleCopyAll}
          className="px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-zinc-800 disabled:opacity-40 text-xs font-semibold flex items-center gap-1.5"
        >
          <Copy className="w-3.5 h-3.5" /> 复制全文
        </button>
      </div>

      <textarea
        value={content}
        onChange={(e) => setContent(e.target.value)}
        placeholder="在此粘贴或撰写公众号文章内容..."
        className="flex-1 min-h-[240px] p-4 rounded-2xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 font-mono text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 resize-none"
      />

      <div className="flex items-center gap-3 flex-wrap">
        <button
          disabled={checking || !content.trim()}
          onClick={handleCheckLinks}
          className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white text-sm font-semibold flex items-center gap-1.5"
        >
          <Link2 className="w-4 h-4" /> {checking ? "并发检测中..." : "死链检测"}
        </button>
        <button
          onClick={() => handleExport("md")}
          className="px-4 py-2.5 rounded-xl bg-slate-200 dark:bg-zinc-800 text-sm font-medium flex items-center gap-1.5"
        >
          <Download className="w-4 h-4" /> 导出 Markdown
        </button>
        <button
          onClick={() => handleExport("txt")}
          className="px-4 py-2.5 rounded-xl bg-slate-200 dark:bg-zinc-800 text-sm font-medium flex items-center gap-1.5"
        >
          <Download className="w-4 h-4" /> 导出 TXT
        </button>
        {notice && <span className="text-xs text-slate-500 ml-2">{notice}</span>}
      </div>

      {links.length > 0 && (
        <div className="max-h-48 overflow-y-auto rounded-xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-3 space-y-1.5 font-mono text-xs">
          {links.map((item) => (
            <div key={item.url} className="flex items-center gap-2">
              <span
                className={`px-2 py-0.5 rounded font-semibold ${
                  item.ok
                    ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300"
                    : "bg-red-100 text-red-700 dark:bg-red-500/20 dark:text-red-300"
                }`}
              >
                {item.status ?? "ERR"}
              </span>
              <span className="truncate flex-1">{item.url}</span>
              {item.error && <span className="text-red-500">{item.error}</span>}
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
