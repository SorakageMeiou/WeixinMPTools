import React, { useState } from "react";
import { writeText } from "@tauri-apps/plugin-clipboard-manager";
import { Link2, Download, Trash2 } from "lucide-react";
import { extractWechatCover } from "../api/tauri";
import { useT } from "../i18n";

export const ExtractPage: React.FC = () => {
  const t = useT();
  const [url, setUrl] = useState("");
  const [logs, setLogs] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);

  const appendLog = (msg: string) => {
    setLogs((prev) => [...prev, `[${new Date().toLocaleTimeString()}] ${msg}`]);
  };

  const handleExtract = async () => {
    const trimmed = url.trim();
    if (!trimmed) return;
    setLoading(true);
    appendLog(t("正在解析公众号文章页面...", "Parsing the article page..."));
    try {
      const res = await extractWechatCover(trimmed);
      await writeText(res.coverUrl).catch(() => {});
      appendLog(t(`封面链接已复制到剪贴板: ${res.coverUrl}`, `Cover URL copied: ${res.coverUrl}`));
      appendLog(t(`下载成功，已保存至: ${res.savedPath}`, `Downloaded to: ${res.savedPath}`));
    } catch (e) {
      appendLog(t(`提取失败: ${String(e)}`, `Extract failed: ${String(e)}`));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="max-w-3xl mx-auto space-y-6 pt-4">
      <div>
        <h2 className="text-2xl font-bold flex items-center gap-2">
          <Link2 className="w-6 h-6 text-emerald-600" />{" "}
          {t("公众号封面提取", "WeChat cover extractor")}
        </h2>
        <p className="text-sm text-slate-500 mt-1">
          {t(
            "自动解析 og:image 与 msg_cdn_url，复制原图链接并下载至桌面",
            "Parses og:image and msg_cdn_url, copies the original link and downloads to Desktop",
          )}
        </p>
      </div>

      <div className="flex gap-3">
        <input
          type="url"
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          placeholder={t(
            "在此粘贴微信文章链接 (https://mp.weixin.qq.com/s/...)",
            "Paste a WeChat article link (https://mp.weixin.qq.com/s/...)",
          )}
          className="flex-1 px-4 py-3 rounded-xl border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
        />
        <button
          disabled={loading || !url.trim()}
          onClick={handleExtract}
          className="px-5 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white text-sm font-semibold flex items-center gap-1.5"
        >
          <Download className="w-4 h-4" /> {loading ? t("提取中...", "Extracting...") : t("一键提取", "Extract")}
        </button>
        <button
          onClick={() => setUrl("")}
          className="px-4 py-3 rounded-xl bg-slate-200 dark:bg-zinc-800 text-sm flex items-center gap-1"
        >
          <Trash2 className="w-4 h-4" /> {t("清空", "Clear")}
        </button>
      </div>

      <div className="bg-zinc-900 text-zinc-200 rounded-2xl p-4 h-80 overflow-y-auto font-mono text-xs space-y-1.5 border border-zinc-800">
        {logs.length === 0 ? (
          <p className="text-zinc-500">{t("等待输入文章链接...", "Waiting for an article link...")}</p>
        ) : (
          logs.map((line, i) => <div key={i}>{line}</div>)
        )}
      </div>
    </div>
  );
};
