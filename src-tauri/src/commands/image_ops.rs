use crate::core::compress::{compress_batch, CompressConfig, CompressProgress, CompressSummary};
use crate::core::image_utils::{
    apply_watermark, beautify_card, collect_images_recursive, convert_batch, crop_and_save,
    crop_batch, list_supported_images, resize_batch, split_long_image, BatchResult,
    BeautifyCardRequest, CropBatchRequest, ResizeRequest, SplitImageRequest, SplitImageResult,
    WatermarkRequest,
};
use crate::core::stitch::{stitch_images, CropRect, StitchInput, StitchResult};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use tauri::{ipc::Channel, State};

pub struct AppTaskState {
    pub cancel_compress: Arc<AtomicBool>,
}

#[tauri::command]
pub async fn run_compress_batch(
    files: Vec<String>,
    config: CompressConfig,
    on_progress: Channel<CompressProgress>,
    state: State<'_, AppTaskState>,
) -> Result<CompressSummary, String> {
    let cancel = state.cancel_compress.clone();
    cancel.store(false, Ordering::Relaxed);
    let paths: Vec<PathBuf> = files.into_iter().map(PathBuf::from).collect();

    tokio::task::spawn_blocking(move || {
        compress_batch(&paths, &config, cancel, move |prog| {
            let _ = on_progress.send(prog);
        })
    })
    .await
    .map_err(|e| format!("压缩任务异常: {e}"))
}

#[tauri::command]
pub fn cancel_compress_task(state: State<'_, AppTaskState>) {
    state.cancel_compress.store(true, Ordering::Relaxed);
}

#[tauri::command]
pub async fn run_stitch(input: StitchInput) -> Result<StitchResult, String> {
    tokio::task::spawn_blocking(move || stitch_images(&input))
        .await
        .map_err(|e| format!("拼接线程异常: {e}"))?
}

#[tauri::command]
pub async fn run_convert_batch(
    files: Vec<String>,
    target_ext: String,
    quality: Option<u8>,
) -> Result<BatchResult, String> {
    let paths: Vec<PathBuf> = files.into_iter().map(PathBuf::from).collect();
    tokio::task::spawn_blocking(move || convert_batch(&paths, &target_ext, quality.unwrap_or(90)))
        .await
        .map_err(|e| format!("格式转换异常: {e}"))
}

#[tauri::command]
pub async fn run_crop_batch(request: CropBatchRequest) -> Result<BatchResult, String> {
    tokio::task::spawn_blocking(move || crop_batch(&request))
        .await
        .map_err(|e| format!("批量裁剪异常: {e}"))?
}

#[tauri::command]
pub fn list_images_recursive(dir: String) -> Result<Vec<String>, String> {
    let mut out = Vec::new();
    collect_images_recursive(Path::new(&dir), &mut out)?;
    Ok(out
        .into_iter()
        .map(|p| p.to_string_lossy().into_owned())
        .collect())
}

#[tauri::command]
pub async fn run_resize_batch(request: ResizeRequest) -> Result<BatchResult, String> {
    tokio::task::spawn_blocking(move || resize_batch(&request))
        .await
        .map_err(|e| format!("批量缩放异常: {e}"))?
}

#[tauri::command]
pub async fn run_watermark(request: WatermarkRequest) -> Result<String, String> {
    tokio::task::spawn_blocking(move || apply_watermark(&request))
        .await
        .map_err(|e| format!("水印处理异常: {e}"))?
}

#[tauri::command]
pub async fn run_crop_save(
    input_path: String,
    crop: CropRect,
    output_path: String,
) -> Result<String, String> {
    tokio::task::spawn_blocking(move || crop_and_save(&input_path, &crop, &output_path))
        .await
        .map_err(|e| format!("裁剪保存异常: {e}"))?
}

#[tauri::command]
pub async fn run_split_image(request: SplitImageRequest) -> Result<SplitImageResult, String> {
    tokio::task::spawn_blocking(move || split_long_image(&request))
        .await
        .map_err(|e| format!("长图切分异常: {e}"))?
}

#[tauri::command]
pub async fn run_beautify_card(request: BeautifyCardRequest) -> Result<String, String> {
    tokio::task::spawn_blocking(move || beautify_card(&request))
        .await
        .map_err(|e| format!("配图美化异常: {e}"))?
}

#[tauri::command]
pub fn list_images_in_dir(dir: String) -> Result<Vec<String>, String> {
    let list = list_supported_images(Path::new(&dir))?;
    Ok(list
        .into_iter()
        .map(|p| p.to_string_lossy().into_owned())
        .collect())
}
