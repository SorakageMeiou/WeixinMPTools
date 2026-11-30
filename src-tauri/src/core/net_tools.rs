use crate::error::{AppError, AppResult};
use futures_util::stream::{self, StreamExt};
use regex::Regex;
use reqwest::Client;
use scraper::{Html, Selector};
use serde::Serialize;
use std::path::PathBuf;
use std::time::{Duration, SystemTime, UNIX_EPOCH};

const UA: &str = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36";

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CoverExtractResult {
    pub cover_url: String,
    pub saved_path: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LinkCheckItem {
    pub url: String,
    pub status: Option<u16>,
    pub ok: bool,
    pub error: Option<String>,
}

fn build_client(timeout_secs: u64) -> AppResult<Client> {
    Client::builder()
        .user_agent(UA)
        .timeout(Duration::from_secs(timeout_secs))
        .build()
        .map_err(|e| AppError::Network(e.to_string()))
}

pub async fn extract_cover(article_url: &str, save_dir: PathBuf) -> AppResult<CoverExtractResult> {
    let client = build_client(12)?;
    let html = client
        .get(article_url)
        .send()
        .await
        .map_err(|e| AppError::Network(e.to_string()))?
        .error_for_status()
        .map_err(|e| AppError::Network(e.to_string()))?
        .text()
        .await
        .map_err(|e| AppError::Network(e.to_string()))?;

    let mut img_url: Option<String> = None;

    // 1. 优先微信内置 var msg_cdn_url —— 这是文章真正使用的封面
    {
        let re = Regex::new(r#"var\s+msg_cdn_url\s*=\s*["']([^"']+)["']"#)
            .map_err(|e| AppError::InvalidInput(e.to_string()))?;
        if let Some(cap) = re.captures(&html) {
            if let Some(m) = cap.get(1) {
                if !m.as_str().trim().is_empty() {
                    img_url = Some(m.as_str().trim().to_string());
                }
            }
        }
    }

    // 2. 回退至 og:image meta 标签
    if img_url.is_none() {
        let doc = Html::parse_document(&html);
        if let Ok(selector) = Selector::parse("meta[property='og:image']") {
            if let Some(el) = doc.select(&selector).next() {
                if let Some(content) = el.value().attr("content") {
                    if !content.trim().is_empty() {
                        img_url = Some(content.trim().to_string());
                    }
                }
            }
        }
    }

    let cover_url = img_url.ok_or_else(|| AppError::Network("未在页面中找到封面图片链接".into()))?;

    let bytes = client
        .get(&cover_url)
        .send()
        .await
        .map_err(|e| AppError::Network(e.to_string()))?
        .error_for_status()
        .map_err(|e| AppError::Network(e.to_string()))?
        .bytes()
        .await
        .map_err(|e| AppError::Network(e.to_string()))?;

    let ts = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_secs();
    let file_path = save_dir.join(format!("cover_{ts}.jpg"));
    tokio::fs::write(&file_path, &bytes).await?;

    Ok(CoverExtractResult {
        cover_url,
        saved_path: file_path.to_string_lossy().into_owned(),
    })
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ArticleContent {
    pub title: String,
    pub account: String,
    pub publish_time: String,
    pub content_text: String,
    pub content_html: String,
}

fn pick_text(doc: &Html, selectors: &[&str]) -> String {
    for s in selectors {
        if let Ok(sel) = Selector::parse(s) {
            if let Some(el) = doc.select(&sel).next() {
                let t = el.text().collect::<Vec<_>>().join("").trim().to_string();
                if !t.is_empty() {
                    return t;
                }
            }
        }
    }
    String::new()
}

/// 抓取公众号文章：标题 / 公众号 / 发布时间 / 正文（纯文本 + 原始 HTML 片段）
pub async fn extract_article(article_url: &str) -> AppResult<ArticleContent> {
    let client = build_client(15)?;
    let html = client
        .get(article_url)
        .send()
        .await
        .map_err(|e| AppError::Network(e.to_string()))?
        .error_for_status()
        .map_err(|e| AppError::Network(e.to_string()))?
        .text()
        .await
        .map_err(|e| AppError::Network(e.to_string()))?;

    parse_article_html(&html)
}

/// 从已下载的公众号文章 HTML 中解析结构化正文（便于离线测试与复用）
pub fn parse_article_html(html: &str) -> AppResult<ArticleContent> {
    let doc = Html::parse_document(html);

    let title = pick_text(
        &doc,
        &[
            "h1#activity-name",
            "h1.rich_media_title",
            "meta[property='og:title']",
        ],
    );
    let account = pick_text(
        &doc,
        &["#js_name", "a#js_name", "strong.rich_media_meta_nickname"],
    );
    let publish_time = pick_text(&doc, &["em#publish_time", "em#post-date"]);

    let content_sel = Selector::parse("#js_content, div.rich_media_content")
        .map_err(|e| AppError::InvalidInput(e.to_string()))?;
    let mut content_text = String::new();
    let mut content_html = String::new();

    if let Some(node) = doc.select(&content_sel).next() {
        content_html = node.inner_html();
        let p_sel = Selector::parse("p, section").map_err(|e| AppError::InvalidInput(e.to_string()))?;
        let paras: Vec<String> = node
            .select(&p_sel)
            .map(|p| {
                p.text()
                    .collect::<Vec<_>>()
                    .join("")
                    .replace('\u{200b}', "")
                    .replace('\u{00a0}', " ")
                    .trim()
                    .to_string()
            })
            .filter(|s| !s.is_empty())
            .collect();
        content_text = if paras.is_empty() {
            node.text()
                .collect::<Vec<_>>()
                .join("\n")
                .replace('\u{200b}', "")
                .trim()
                .to_string()
        } else {
            paras.join("\n\n")
        };
    }

    if content_text.is_empty() && content_html.is_empty() {
        return Err(AppError::Network(
            "未在页面中找到正文，可能链接失效或该页面不是公众号文章".into(),
        ));
    }

    Ok(ArticleContent {
        title: if title.is_empty() {
            "未找到标题".to_string()
        } else {
            title
        },
        account: if account.is_empty() {
            "未找到公众号信息".to_string()
        } else {
            account
        },
        publish_time: if publish_time.is_empty() {
            "未找到发布时间".to_string()
        } else {
            publish_time
        },
        content_text,
        content_html,
    })
}

pub async fn check_dead_links(text: &str) -> AppResult<Vec<LinkCheckItem>> {
    let re = Regex::new(r#"https?://[^\s<>"')\]\u{3000}-\u{303F}\u{FF00}-\u{FFEF}]+"#)
        .map_err(|e| AppError::InvalidInput(e.to_string()))?;

    let mut urls: Vec<String> = re.find_iter(text).map(|m| m.as_str().to_string()).collect();
    urls.sort();
    urls.dedup();

    if urls.is_empty() {
        return Ok(vec![]);
    }

    let client = build_client(6)?;
    let results: Vec<LinkCheckItem> = stream::iter(urls)
        .map(|url| {
            let cli = client.clone();
            async move {
                match cli.head(&url).send().await {
                    Ok(resp) => {
                        let code = resp.status().as_u16();
                        LinkCheckItem {
                            url,
                            status: Some(code),
                            ok: resp.status().is_success() || resp.status().is_redirection(),
                            error: None,
                        }
                    }
                    Err(e) => LinkCheckItem {
                        url,
                        status: None,
                        ok: false,
                        error: Some(e.to_string()),
                    },
                }
            }
        })
        .buffer_unordered(8) // 并发上限 8，兼顾速度与防封禁
        .collect()
        .await;

    Ok(results)
}
