use crate::core::stitch::resize_lanczos3;
use image::{codecs::jpeg::JpegEncoder, DynamicImage, ImageFormat, RgbImage};
use rayon::prelude::*;
use serde::{Deserialize, Serialize};
use std::fs;
use std::io::Cursor;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, AtomicU64, AtomicUsize, Ordering};
use std::sync::Arc;

#[derive(Debug, Clone, Copy, Deserialize, PartialEq)]
#[serde(rename_all = "lowercase")]
pub enum PngStrategy {
    /// 自动转为 JPEG（体积更小，透明度丢失）
    Auto,
    /// 保持 PNG（保留透明度）
    Keep,
}

impl Default for PngStrategy {
    fn default() -> Self {
        PngStrategy::Keep
    }
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CompressConfig {
    pub quality: u8,
    pub max_mb: f64,
    pub format: TargetFormat,
    pub strip_exif: bool,
    /// 公众号高清大图优化：若宽度超过 1080px，按 Lanczos3 等比缩放到 1080px 宽，避免微信后台二次暴力压缩
    #[serde(default)]
    pub keep_hd_1080: bool,
    /// 原格式为 PNG 时的策略
    #[serde(default)]
    pub png_strategy: PngStrategy,
}

#[derive(Debug, Clone, Copy, Deserialize, PartialEq)]
pub enum TargetFormat {
    Original,
    Jpg,
    WebP,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CompressProgress {
    pub completed: usize,
    pub total: usize,
    pub current_file: String,
    pub ok: bool,
    pub error: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CompressSummary {
    pub succeeded: usize,
    pub failed: usize,
    pub cancelled: bool,
    pub total_input_bytes: u64,
    pub total_output_bytes: u64,
    pub last_output_dir: Option<String>,
}

pub fn flatten_to_rgb(img: &DynamicImage) -> RgbImage {
    let rgba = img.to_rgba8();
    let (w, h) = rgba.dimensions();
    let mut rgb = RgbImage::new(w, h);
    for (x, y, px) in rgba.enumerate_pixels() {
        let a = px[3] as f32 / 255.0;
        let inv = 1.0 - a;
        let r = (px[0] as f32 * a + 255.0 * inv).round() as u8;
        let g = (px[1] as f32 * a + 255.0 * inv).round() as u8;
        let b = (px[2] as f32 * a + 255.0 * inv).round() as u8;
        rgb.put_pixel(x, y, image::Rgb([r, g, b]));
    }
    rgb
}

fn encode_image(img: &DynamicImage, fmt: ImageFormat, quality: u8) -> Result<Vec<u8>, String> {
    match fmt {
        ImageFormat::Jpeg => {
            let rgb = flatten_to_rgb(img);
            let mut buf = Vec::new();
            let mut enc = JpegEncoder::new_with_quality(&mut buf, quality);
            enc.encode_image(&rgb).map_err(|e| e.to_string())?;
            Ok(buf)
        }
        ImageFormat::WebP => {
            let rgb = flatten_to_rgb(img);
            let (w, h) = rgb.dimensions();
            let encoded = webp::Encoder::from_rgb(rgb.as_raw(), w, h).encode(quality as f32);
            Ok(encoded.to_vec())
        }
        other => {
            let mut buf = Cursor::new(Vec::new());
            img.write_to(&mut buf, other).map_err(|e| e.to_string())?;
            Ok(buf.into_inner())
        }
    }
}

fn compress_one(path: &Path, cfg: &CompressConfig) -> Result<(PathBuf, u64, u64), String> {
    let input_size = fs::metadata(path).map(|m| m.len()).unwrap_or(0);
    let reader = image::ImageReader::open(path).map_err(|e| e.to_string())?;
    let detected_fmt = reader.format().unwrap_or(ImageFormat::Png);
    let mut img = reader.decode().map_err(|e| e.to_string())?;

    // 公众号高清大图优化：限制最大宽度 1080px，等比例高质量缩放
    if cfg.keep_hd_1080 && img.width() > 1080 {
        let orig_w = img.width();
        let orig_h = img.height();
        let target_w = 1080u32;
        let target_h = ((orig_h as f64) * (target_w as f64) / (orig_w as f64))
            .round()
            .max(1.0) as u32;
        let scaled = resize_lanczos3(img.to_rgba8(), target_w, target_h)?;
        img = DynamicImage::ImageRgba8(scaled);
    }

    let (target_fmt, ext) = match cfg.format {
        TargetFormat::Jpg => (ImageFormat::Jpeg, "jpg".to_string()),
        TargetFormat::WebP => (ImageFormat::WebP, "webp".to_string()),
        TargetFormat::Original => {
            let e = path
                .extension()
                .and_then(|s| s.to_str())
                .unwrap_or("png")
                .to_ascii_lowercase();
            // PNG 策略：auto 时转 JPEG 换体积，keep 时保留 PNG 与透明度
            if detected_fmt == ImageFormat::Png && cfg.png_strategy == PngStrategy::Auto {
                (ImageFormat::Jpeg, "jpg".to_string())
            } else {
                (detected_fmt, e)
            }
        }
    };

    let limit_bytes = (cfg.max_mb.max(0.05) * 1024.0 * 1024.0) as usize;
    let init_q = cfg.quality.clamp(10, 100);
    let mut best_bytes = encode_image(&img, target_fmt, init_q)?;

    if best_bytes.len() > limit_bytes
        && matches!(target_fmt, ImageFormat::Jpeg | ImageFormat::WebP)
    {
        let mut low: u8 = 10;
        let mut high: u8 = init_q.saturating_sub(1);
        let mut candidate: Option<Vec<u8>> = None;

        while low <= high {
            let mid = low + (high - low) / 2;
            let bytes = encode_image(&img, target_fmt, mid)?;
            if bytes.len() <= limit_bytes {
                candidate = Some(bytes);
                low = mid + 1;
            } else {
                if mid <= 10 {
                    candidate.get_or_insert(bytes);
                    break;
                }
                high = mid - 1;
            }
        }
        if let Some(bytes) = candidate {
            best_bytes = bytes;
        }
    }

    let out_size = best_bytes.len() as u64;
    let parent = path.parent().unwrap_or_else(|| Path::new("."));
    let out_dir = parent.join("compressed");
    fs::create_dir_all(&out_dir).map_err(|e| e.to_string())?;

    let stem = path
        .file_stem()
        .and_then(|s| s.to_str())
        .unwrap_or("output");
    let out_path = out_dir.join(format!("{stem}.{ext}"));
    fs::write(&out_path, best_bytes).map_err(|e| e.to_string())?;

    Ok((out_dir, input_size, out_size))
}

pub fn compress_batch<F>(
    files: &[PathBuf],
    cfg: &CompressConfig,
    cancel: Arc<AtomicBool>,
    on_progress: F,
) -> CompressSummary
where
    F: Fn(CompressProgress) + Send + Sync,
{
    let total = files.len();
    let completed = AtomicUsize::new(0);
    let succeeded = AtomicUsize::new(0);
    let failed = AtomicUsize::new(0);
    let total_in = AtomicU64::new(0);
    let total_out = AtomicU64::new(0);

    let last_dir = files
        .par_iter()
        .filter_map(|path| {
            if cancel.load(Ordering::Relaxed) {
                return None;
            }
            let file_name = path
                .file_name()
                .and_then(|s| s.to_str())
                .unwrap_or_default()
                .to_string();

            let res = compress_one(path, cfg);
            let done = completed.fetch_add(1, Ordering::Relaxed) + 1;

            match res {
                Ok((dir, in_b, out_b)) => {
                    succeeded.fetch_add(1, Ordering::Relaxed);
                    total_in.fetch_add(in_b, Ordering::Relaxed);
                    total_out.fetch_add(out_b, Ordering::Relaxed);
                    on_progress(CompressProgress {
                        completed: done,
                        total,
                        current_file: file_name,
                        ok: true,
                        error: None,
                    });
                    Some(dir)
                }
                Err(err) => {
                    failed.fetch_add(1, Ordering::Relaxed);
                    on_progress(CompressProgress {
                        completed: done,
                        total,
                        current_file: file_name,
                        ok: false,
                        error: Some(err),
                    });
                    None
                }
            }
        })
        .find_any(|_| true);

    CompressSummary {
        succeeded: succeeded.load(Ordering::Relaxed),
        failed: failed.load(Ordering::Relaxed),
        cancelled: cancel.load(Ordering::Relaxed),
        total_input_bytes: total_in.load(Ordering::Relaxed),
        total_output_bytes: total_out.load(Ordering::Relaxed),
        last_output_dir: last_dir.map(|p| p.to_string_lossy().into_owned()),
    }
}
