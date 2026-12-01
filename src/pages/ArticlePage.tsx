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
import { useT } from "../i18n";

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
  const t = useT();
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
      setFetchError(t("请输入以 http(s):// 开头的公众号文章链接", "Please enter an article URL starting with http(s)://"));
      return;
    }
    setFetching(true);
    setFetchError("");
    setArticle(null);
    try {
      const res = await fetchArticleContent(trimmed);
      setArticle(res);
      setContent(res.contentText);
      setNotice(t("正文抓取成功，可直接编辑或导出", "Fetched. You can edit or export now"));
    } catch (e) {
      setFetchError(String(e));
    } finally {
      setFetching(false);
    }
  };

  const handlePangu = () => {
    setContent((prev) => addCjkSpacing(prev));
    setNotice(t("已完成中英文与数字自动加空格", "Spacing between CJK and Latin added"));
  };

  const handleCleanLines = () => {
    setContent((prev) => cleanParagraphs(prev));
    setNotice(t("已清理多余空行与行尾空格", "Extra blank lines removed"));
  };

  const handleCopyAll = async () => {
    await writeText(content).catch(() => navigator.clipboard.writeText(content));
    setNotice(t("正文已复制到剪贴板", "Copied to clipboard"));
  };

  const handleCheckLinks = async () => {
    setChecking(true);
    setNotice("");
    try {
      const res = await checkArticleLinks(content);
      setLinks(res);
      if (res.length === 0) setNotice(t("正文中未检测到 HTTP/HTTPS 链接", "No HTTP/HTTPS links found"));
    } catch (e) {
      setNotice(t(`检测失败: ${String(e)}`, `Check failed: ${String(e)}`));
    } finally {
      setChecking(false);
    }
  };

  const buildMarkdown = () => {
    const lines: string[] = [];
    if (article?.title) lines.push(`# ${article.title}`, "");
    if (article?.account) lines.push(`> ${t("公众号", "Account")}: ${article.account}`);
    if (article?.publishTime) lines.push(`> ${t("发布时间", "Published")}: ${article.publishTime}`);
    if (article?.account || article?.publishTime) lines.push("");
    if (url.trim()) lines.push(`${t("原文链接", "Source")}: ${url.trim()}`, "");
    lines.push(content);
    return lines.join("\n");
  };

  const buildHtml = () => {
    const title = article?.title || t("公众号文章", "WeChat article");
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
    setNotice(t(`已导出至: ${path}`, `Exported to: ${path}`));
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

  const wc = article ? countWords(article.contentText) : null;

  return (
    <div className="h-full flex flex-col gap-4 max-w-5xl mx-auto">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <h2 className="text-2xl font-bold flex items-center gap-2">
          <FileText className="w-6 h-6 text-emerald-600" /> {t("文章助手", "Article assistant")}
        </h2>
        <div className="inline-flex p-1 rounded-2xl bg-slate-200/70 dark:bg-zinc-800 gap-1">
          {tabBtn("extract", t("内容提取", "Extract"), Globe)}
          {tabBtn("writer", t("排版工具", "Formatting"), Sparkles)}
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
              placeholder={t(
                "粘贴公众号文章链接 https://mp.weixin.qq.com/s/...",
                "Paste article URL https://mp.weixin.qq.com/s/...",
              )}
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
              {fetching ? t("抓取中...", "Fetching...") : t("抓取正文", "Fetch")}
            </button>
          </div>

          {fetchError && <p className="text-xs text-red-500 break-all">{fetchError}</p>}

          {article && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
              <div className="sm:col-span-3 px-3 py-2 rounded-lg bg-slate-50 dark:bg-zinc-950">
                <span className="text-slate-400">{t("标题", "Title")}</span>
                <div className="font-semibold text-sm mt-0.5 break-all">{article.title || "—"}</div>
              </div>
              <div className="px-3 py-2 rounded-lg bg-slate-50 dark:bg-zinc-950">
                <span className="text-slate-400">{t("公众号", "Account")}</span>
                <div className="mt-0.5 break-all">{article.account || "—"}</div>
              </div>
              <div className="px-3 py-2 rounded-lg bg-slate-50 dark:bg-zinc-950">
                <span className="text-slate-400">{t("发布时间", "Published")}</span>
                <div className="mt-0.5">{article.publishTime || "—"}</div>
              </div>
              <div className="px-3 py-2 rounded-lg bg-slate-50 dark:bg-zinc-950">
                <span className="text-slate-400">{t("字数", "Words")}</span>
                <div className="mt-0.5">
                  {wc?.total} {t("字", "words")}
                  <span className="text-slate-400">
                    {t(`（中文 ${wc?.cjk} / 英文词 ${wc?.words}）`, `(CJK ${wc?.cjk} / Latin ${wc?.words})`)}
                  </span>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      <div className="flex gap-4 text-xs text-slate-500 font-mono bg-white dark:bg-zinc-900 px-4 py-2 rounded-xl border border-slate-200 dark:border-zinc-800 flex-wrap">
        <span>{t("字符", "Chars")}: {stats.total}</span>
        <span>{t("去空", "No space")}: {stats.noSpace}</span>
        <span>{t("段落", "Paras")}: {stats.paragraphs}</span>
        <span>{t("字数", "Words")}: {stats.wc.total}</span>
        <span>{t(`预计阅读: ${stats.readMinutes} 分钟`, `Read time: ${stats.readMinutes} min`)}</span>
      </div>

      <div className="flex items-center gap-2 flex-wrap">
        <button
          disabled={!content.trim()}
          onClick={handlePangu}
          className="px-3.5 py-2 rounded-xl bg-indigo-50 hover:bg-indigo-100 dark:bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 disabled:opacity-40 text-xs font-semibold flex items-center gap-1.5"
        >
          <Wand2 className="w-3.5 h-3.5" /> {t("中英文自动加空格", "Add CJK spacing")}
        </button>
        <button
          disabled={!content.trim()}
          onClick={handleCleanLines}
          className="px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-zinc-800 disabled:opacity-40 text-xs font-semibold flex items-center gap-1.5"
        >
          <Eraser className="w-3.5 h-3.5" /> {t("清理多余空行", "Clean blank lines")}
        </button>
        <button
          disabled={!content.trim()}
          onClick={() => void handleCopyAll()}
          className="px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-zinc-800 disabled:opacity-40 text-xs font-semibold flex items-center gap-1.5"
        >
          <Copy className="w-3.5 h-3.5" /> {t("复制全文", "Copy all")}
        </button>
        {tab === "writer" && (
          <button
            disabled={checking || !content.trim()}
            onClick={() => void handleCheckLinks()}
            className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white text-xs font-semibold flex items-center gap-1.5"
          >
            <Link2 className="w-3.5 h-3.5" /> {checking ? t("并发检测中...", "Checking...") : t("死链检测", "Check dead links")}
          </button>
        )}
      </div>

      <textarea
        value={content}
        onChange={(e) => setContent(e.target.value)}
        placeholder={t(
          "在此粘贴或撰写公众号文章内容，也可在上方填入文章链接自动抓取...",
          "Paste or write article content, or fetch it from a URL above...",
        )}
        className="flex-1 min-h-[200px] p-4 rounded-2xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 font-mono text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 resize-none"
      />

      <div className="flex items-center gap-3 flex-wrap">
        <button
          disabled={!content.trim()}
          onClick={() => void handleExport("md")}
          className="px-4 py-2.5 rounded-xl bg-slate-200 dark:bg-zinc-800 disabled:opacity-40 text-sm font-medium flex items-center gap-1.5"
        >
          <Download className="w-4 h-4" /> {t("导出 Markdown", "Export Markdown")}
        </button>
        <button
          disabled={!content.trim()}
          onClick={() => void handleExport("html")}
          className="px-4 py-2.5 rounded-xl bg-slate-200 dark:bg-zinc-800 disabled:opacity-40 text-sm font-medium flex items-center gap-1.5"
        >
          <Download className="w-4 h-4" /> {t("导出 HTML", "Export HTML")}
        </button>
        <button
          disabled={!content.trim()}
          onClick={() => void handleExport("txt")}
          className="px-4 py-2.5 rounded-xl bg-slate-200 dark:bg-zinc-800 disabled:opacity-40 text-sm font-medium flex items-center gap-1.5"
        >
          <Download className="w-4 h-4" /> {t("导出 TXT", "Export TXT")}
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
