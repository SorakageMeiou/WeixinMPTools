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

    // 1. 优先从 og:image meta 标签提取
    {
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

    // 2. 回退至微信内置 var msg_cdn_url 正则
    if img_url.is_none() {
        let re = Regex::new(r#"var\s+msg_cdn_url\s*=\s*["']([^"']+)["']"#)
            .map_err(|e| AppError::InvalidInput(e.to_string()))?;
        if let Some(cap) = re.captures(&html) {
            img_url = cap.get(1).map(|m| m.as_str().to_string());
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
