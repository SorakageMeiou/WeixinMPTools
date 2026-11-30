use crate::error::{AppError, AppResult};
use crate::loader::manifest::{module_storage_path, ModuleEntry};
use crate::loader::verify::verify_file_sha256;
use futures_util::StreamExt;
use reqwest::header::RANGE;
use serde::Serialize;
use std::path::{Path, PathBuf};
use tokio::fs::{self, OpenOptions};
use tokio::io::AsyncWriteExt;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DownloadProgress {
    pub module_id: String,
    pub downloaded_bytes: u64,
    pub total_bytes: u64,
    pub stage: String, // "downloading" | "verifying" | "done"
}

/// 支持 HTTP Range 断点续传、实时进度回调、SHA-256 校验与原子落盘的下载器
pub async fn download_and_install_module<F>(
    base_dir: &Path,
    entry: &ModuleEntry,
    on_progress: F,
) -> AppResult<PathBuf>
where
    F: Fn(DownloadProgress) + Send + Sync,
{
    let final_path = module_storage_path(base_dir, entry);
    if let Some(parent) = final_path.parent() {
        fs::create_dir_all(parent).await?;
    }

    let part_path = final_path.with_extension("part");
    let existing_len = match fs::metadata(&part_path).await {
        Ok(meta) => meta.len(),
        Err(_) => 0,
    };

    let client = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(300))
        .build()
        .map_err(|e| AppError::Network(e.to_string()))?;

    let mut req = client.get(&entry.download_url);
    if existing_len > 0 && existing_len < entry.size_bytes {
        req = req.header(RANGE, format!("bytes={existing_len}-"));
    }

    let resp = req
        .send()
        .await
        .map_err(|e| AppError::Network(e.to_string()))?
        .error_for_status()
        .map_err(|e| AppError::Network(e.to_string()))?;

    let is_partial = resp.status() == reqwest::StatusCode::PARTIAL_CONTENT;
    let mut downloaded = if is_partial { existing_len } else { 0 };
    let total = resp
        .content_length()
        .map(|len| if is_partial { existing_len + len } else { len })
        .unwrap_or(entry.size_bytes);

    let mut file = if is_partial {
        OpenOptions::new().append(true).open(&part_path).await?
    } else {
        OpenOptions::new()
            .create(true)
            .write(true)
            .truncate(true)
            .open(&part_path)
            .await?
    };

    let mut stream = resp.bytes_stream();
    while let Some(chunk) = stream.next().await {
        let bytes = chunk.map_err(|e| AppError::Network(e.to_string()))?;
        file.write_all(&bytes).await?;
        downloaded += bytes.len() as u64;
        on_progress(DownloadProgress {
            module_id: entry.id.clone(),
            downloaded_bytes: downloaded,
            total_bytes: total,
            stage: "downloading".into(),
        });
    }
    file.flush().await?;
    drop(file);

    on_progress(DownloadProgress {
        module_id: entry.id.clone(),
        downloaded_bytes: downloaded,
        total_bytes: total,
        stage: "verifying".into(),
    });

    // 若清单提供了真实 SHA-256（非占位符），强制执行完整性校验
    if entry.sha256.len() == 64 && !entry.sha256.starts_with("REPLACE_") {
        let part_clone = part_path.clone();
        let expected = entry.sha256.clone();
        let verify_res =
            tokio::task::spawn_blocking(move || verify_file_sha256(&part_clone, &expected))
                .await
                .map_err(|e| AppError::Security(e.to_string()))?;

        if let Err(err) = verify_res {
            let _ = fs::remove_file(&part_path).await;
            return Err(err);
        }
    }

    // 原子替换至正式缓存目录
    fs::rename(&part_path, &final_path).await?;

    on_progress(DownloadProgress {
        module_id: entry.id.clone(),
        downloaded_bytes: total,
        total_bytes: total,
        stage: "done".into(),
    });

    Ok(final_path)
}
