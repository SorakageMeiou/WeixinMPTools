use crate::core::net_tools::{
    check_dead_links, extract_article, extract_cover, ArticleContent, CoverExtractResult,
    LinkCheckItem,
};
use crate::error::AppResult;
use std::path::PathBuf;
use tauri::{AppHandle, Manager};

#[tauri::command]
pub async fn fetch_article_content(article_url: String) -> AppResult<ArticleContent> {
    extract_article(&article_url).await
}

#[tauri::command]
pub async fn extract_wechat_cover(
    app: AppHandle,
    article_url: String,
    save_dir: Option<String>,
) -> AppResult<CoverExtractResult> {
    let dir = match save_dir {
        Some(d) if !d.trim().is_empty() => PathBuf::from(d),
        _ => app
            .path()
            .desktop_dir()
            .or_else(|_| app.path().download_dir())
            .unwrap_or_else(|_| PathBuf::from(".")),
    };
    extract_cover(&article_url, dir).await
}

#[tauri::command]
pub async fn check_article_links(text: String) -> AppResult<Vec<LinkCheckItem>> {
    check_dead_links(&text).await
}
