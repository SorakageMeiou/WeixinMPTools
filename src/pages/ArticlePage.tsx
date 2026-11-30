import React, { useMemo, useState } from "react";
import { save } from "@tauri-apps/plugin-dialog";
import { writeTextFile } from "@tauri-apps/plugin-fs";
import { writeText } from "@tauri-apps/plugin-clipboard-manager";
import {
  FileText,
  Link2,
  Download,
  Wand2,
  Copy,
  Eraser,
  Globe,
  Sparkles,
  Loader2,
} from "lucide-react";
import {
  checkArticleLinks,
  fetchArticleContent,
  type ArticleContent,
  type LinkCheckItem,
} from "../api/tauri";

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

/** 中英文混合字数统计：汉字逐字计 + 连续英文/数字按单词计 */
export function countWords(text: string) {
  const cjk = (text.match(/[\u4e00-\u9fa5]/g) ?? []).length;
  const words = (text.match(/[A-Za-z0-9][A-Za-z0-9'’._-]*/g) ?? []).length;
  return { cjk, words, total: cjk + words };
}

type Tab = "extract" | "writer";

export const ArticlePage: React.FC = () => {
  const [tab, setTab] = useState<Tab>("extract");
  const [content, setContent] = useState("");
  const [checking, setChecking] = useState(false);
  const [links, setLinks] = useState<LinkCheckItem[]>([]);
  const [notice, setNotice] = useState("");

  // 文章抓取
  const [url, setUrl] = useState("");
  const [article, setArticle] = useState<ArticleContent | null>(null);
  const [fetching, setFetching] = useState(false);
  const [fetchError, setFetchError] = useState("");

  const stats = useMemo(() => {
    const trimmed = content.trim();
    const total = trimmed.length;
    const noSpace = trimmed.replace(/\s+/g, "").length;
    const paragraphs = trimmed
      ? trimmed.split("\n").filter((line) => line.trim().length > 0).length
      : 0;
    const readMinutes = Math.max(1, Math.round(noSpace / 400));
    const wc = countWords(trimmed);
    return { total, noSpace, paragraphs, readMinutes, wc };
  }, [content]);

  const handleFetch = async () => {
    const trimmed = url.trim();
    if (!trimmed) return;
    if (!/^https?:\/\//i.test(trimmed)) {
      setFetchError("请输入以 http(s):// 开头的公众号文章链接");
      return;
    }
    setFetching(true);
    setFetchError("");
    setArticle(null);
    try {
      const res = await fetchArticleContent(trimmed);
      setArticle(res);
      setContent(res.contentText);
      setNotice("正文抓取成功，可直接编辑或导出");
    } catch (e) {
      setFetchError(String(e));
    } finally {
      setFetching(false);
    }
  };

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

  const buildMarkdown = () => {
    const lines: string[] = [];
    if (article?.title) lines.push(`# ${article.title}`, "");
    if (article?.account) lines.push(`> 公众号：${article.account}`);
    if (article?.publishTime) lines.push(`> 发布时间：${article.publishTime}`);
    if (article?.account || article?.publishTime) lines.push("");
    if (url.trim()) lines.push(`原文链接：${url.trim()}`, "");
    lines.push(content);
    return lines.join("\n");
  };

  const buildHtml = () => {
    const title = article?.title || "公众号文章";
    const meta = [article?.account, article?.publishTime].filter(Boolean).join(" · ");
    const body =
      article?.contentHtml ||
      content
        .split(/\n{2,}/)
        .map((p) => `<p>${p.replace(/&/g, "&amp;").replace(/</g, "&lt;")}</p>`)
        .join("\n");
    return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${title}</title>
<style>
  body { max-width: 720px; margin: 40px auto; padding: 0 20px; font-family: -apple-system, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif; line-height: 1.8; color: #222; }
  h1 { font-size: 24px; line-height: 1.4; }
  .meta { color: #888; font-size: 13px; margin-bottom: 24px; }
  img { max-width: 100%; height: auto; }
</style>
</head>
<body>
<h1>${title}</h1>
<div class="meta">${meta}</div>
${body}
</body>
</html>`;
  };

  const handleExport = async (ext: "md" | "txt" | "html") => {
    const payload = ext === "md" ? buildMarkdown() : ext === "html" ? buildHtml() : content;
    const path = await save({
      defaultPath: `${article?.title?.slice(0, 24) || "article"}.${ext}`,
      filters: [{ name: ext.toUpperCase(), extensions: [ext] }],
    });
    if (!path) return;
    await writeTextFile(path, payload);
    setNotice(`已导出至: ${path}`);
  };

  const tabBtn = (key: Tab, label: string, Icon: typeof Globe) => (
    <button
      onClick={() => setTab(key)}
      className={`px-4 py-2 rounded-xl text-sm font-semibold flex items-center gap-1.5 transition ${
        tab === key
          ? "bg-white dark:bg-zinc-900 text-emerald-600 shadow"
          : "text-slate-600 dark:text-zinc-400"
      }`}
    >
      <Icon className="w-4 h-4" /> {label}
    </button>
  );

  return (
    <div className="h-full flex flex-col gap-4 max-w-5xl mx-auto">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <h2 className="text-2xl font-bold flex items-center gap-2">
          <FileText className="w-6 h-6 text-emerald-600" /> 文章助手
        </h2>
        <div className="inline-flex p-1 rounded-2xl bg-slate-200/70 dark:bg-zinc-800 gap-1">
          {tabBtn("extract", "内容提取", Globe)}
          {tabBtn("writer", "排版工具", Sparkles)}
        </div>
      </div>

      {tab === "extract" && (
        <div className="rounded-2xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4 space-y-3">
          <div className="flex gap-2">
            <input
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") void handleFetch();
              }}
              placeholder="粘贴公众号文章链接 https://mp.weixin.qq.com/s/..."
              className="flex-1 px-3 py-2 rounded-xl border border-slate-300 dark:border-zinc-700 bg-transparent text-sm font-mono focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
            <button
              disabled={fetching || !url.trim()}
              onClick={() => void handleFetch()}
              className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white text-sm font-semibold flex items-center gap-1.5 shrink-0"
            >
              {fetching ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Download className="w-4 h-4" />
              )}
              {fetching ? "抓取中..." : "抓取正文"}
            </button>
          </div>

          {fetchError && <p className="text-xs text-red-500 break-all">{fetchError}</p>}

          {article && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
              <div className="sm:col-span-3 px-3 py-2 rounded-lg bg-slate-50 dark:bg-zinc-950">
                <span className="text-slate-400">标题</span>
                <div className="font-semibold text-sm mt-0.5 break-all">{article.title || "—"}</div>
              </div>
              <div className="px-3 py-2 rounded-lg bg-slate-50 dark:bg-zinc-950">
                <span className="text-slate-400">公众号</span>
                <div className="mt-0.5 break-all">{article.account || "—"}</div>
              </div>
              <div className="px-3 py-2 rounded-lg bg-slate-50 dark:bg-zinc-950">
                <span className="text-slate-400">发布时间</span>
                <div className="mt-0.5">{article.publishTime || "—"}</div>
              </div>
              <div className="px-3 py-2 rounded-lg bg-slate-50 dark:bg-zinc-950">
                <span className="text-slate-400">字数</span>
                <div className="mt-0.5">
                  {countWords(article.contentText).total} 字
                  <span className="text-slate-400">
                    （中文 {countWords(article.contentText).cjk} / 英文词{" "}
                    {countWords(article.contentText).words}）
                  </span>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      <div className="flex gap-4 text-xs text-slate-500 font-mono bg-white dark:bg-zinc-900 px-4 py-2 rounded-xl border border-slate-200 dark:border-zinc-800 flex-wrap">
        <span>字符: {stats.total}</span>
        <span>去空: {stats.noSpace}</span>
        <span>段落: {stats.paragraphs}</span>
        <span>字数: {stats.wc.total}</span>
        <span>预计阅读: {stats.readMinutes} 分钟</span>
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
          onClick={() => void handleCopyAll()}
          className="px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-zinc-800 disabled:opacity-40 text-xs font-semibold flex items-center gap-1.5"
        >
          <Copy className="w-3.5 h-3.5" /> 复制全文
        </button>
        {tab === "writer" && (
          <button
            disabled={checking || !content.trim()}
            onClick={() => void handleCheckLinks()}
            className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white text-xs font-semibold flex items-center gap-1.5"
          >
            <Link2 className="w-3.5 h-3.5" /> {checking ? "并发检测中..." : "死链检测"}
          </button>
        )}
      </div>

      <textarea
        value={content}
        onChange={(e) => setContent(e.target.value)}
        placeholder="在此粘贴或撰写公众号文章内容，也可在上方填入文章链接自动抓取..."
        className="flex-1 min-h-[200px] p-4 rounded-2xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 font-mono text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 resize-none"
      />

      <div className="flex items-center gap-3 flex-wrap">
        <button
          disabled={!content.trim()}
          onClick={() => void handleExport("md")}
          className="px-4 py-2.5 rounded-xl bg-slate-200 dark:bg-zinc-800 disabled:opacity-40 text-sm font-medium flex items-center gap-1.5"
        >
          <Download className="w-4 h-4" /> 导出 Markdown
        </button>
        <button
          disabled={!content.trim()}
          onClick={() => void handleExport("html")}
          className="px-4 py-2.5 rounded-xl bg-slate-200 dark:bg-zinc-800 disabled:opacity-40 text-sm font-medium flex items-center gap-1.5"
        >
          <Download className="w-4 h-4" /> 导出 HTML
        </button>
        <button
          disabled={!content.trim()}
          onClick={() => void handleExport("txt")}
          className="px-4 py-2.5 rounded-xl bg-slate-200 dark:bg-zinc-800 disabled:opacity-40 text-sm font-medium flex items-center gap-1.5"
        >
          <Download className="w-4 h-4" /> 导出 TXT
        </button>
        {notice && <span className="text-xs text-slate-500 ml-2 break-all">{notice}</span>}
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
