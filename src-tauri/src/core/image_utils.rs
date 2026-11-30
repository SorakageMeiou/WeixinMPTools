use crate::core::compress::flatten_to_rgb;
use crate::core::stitch::{load_and_crop, resize_lanczos3, CropRect};
use ab_glyph::{FontRef, PxScale};
use image::{imageops, DynamicImage, ImageFormat, Rgba, RgbaImage};
use imageproc::drawing::{draw_text_mut, text_size};
use rayon::prelude::*;
use serde::{Deserialize, Serialize};
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicUsize, Ordering};

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BatchResult {
    pub succeeded: usize,
    pub failed: usize,
    pub output_dir: Option<String>,
}

#[derive(Debug, Clone, Copy, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum ResizeMode {
    Pct,
    Fixed,
    Max,
    Min,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ResizeRequest {
    pub dir: String,
    pub mode: ResizeMode,
    pub value1: f64,
    pub value2: Option<f64>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WatermarkRequest {
    pub input_path: String,
    pub output_path: String,
    pub text: String,
    pub font_size: f32,
    pub opacity: f32,
    /// "center" | "top-left" | "top-right" | "bottom-left" | "bottom-right" | "tile"
    #[serde(default = "default_wm_position")]
    pub position: String,
    /// 十六进制颜色，例如 "#ffffff"
    #[serde(default = "default_wm_color")]
    pub color: String,
    pub font_path: Option<String>,
}

fn default_wm_position() -> String {
    "center".to_string()
}

fn default_wm_color() -> String {
    "#ffffff".to_string()
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SplitImageRequest {
    pub input_path: String,
    /// "height" (按每段高度 px) | "count" (按等分份数)
    pub mode: String,
    pub value: u32,
    /// "png" | "jpg"
    pub format: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SplitImageResult {
    pub count: usize,
    pub output_dir: String,
    pub files: Vec<String>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BeautifyCardRequest {
    pub input_path: String,
    pub output_path: String,
    pub padding: u32,
    pub border_radius: u32,
    pub bg_start: String, // e.g. "#667eea"
    pub bg_end: String,   // e.g. "#764ba2"
    pub shadow_alpha: u8, // 0..=180
}

fn parse_hex_rgb(hex_str: &str) -> [u8; 3] {
    let cleaned = hex_str.trim().trim_start_matches('#');
    if cleaned.len() == 6 {
        let r = u8::from_str_radix(&cleaned[0..2], 16).unwrap_or(255);
        let g = u8::from_str_radix(&cleaned[2..4], 16).unwrap_or(255);
        let b = u8::from_str_radix(&cleaned[4..6], 16).unwrap_or(255);
        return [r, g, b];
    }
    [255, 255, 255]
}

pub fn list_supported_images(dir: &Path) -> Result<Vec<PathBuf>, String> {
    let mut result = Vec::new();
    let entries = fs::read_dir(dir).map_err(|e| e.to_string())?;
    for entry in entries.flatten() {
        let p = entry.path();
        if p.is_file() {
            if let Some(ext) = p.extension().and_then(|s| s.to_str()) {
                let lower = ext.to_ascii_lowercase();
                if matches!(lower.as_str(), "jpg" | "jpeg" | "png" | "webp" | "bmp") {
                    result.push(p);
                }
            }
        }
    }
    Ok(result)
}

pub fn convert_batch(files: &[PathBuf], target_ext: &str) -> BatchResult {
    let succeeded = AtomicUsize::new(0);
    let failed = AtomicUsize::new(0);
    let lower = target_ext.to_ascii_lowercase();

    files.par_iter().for_each(|path| {
        let res = (|| -> Result<(), String> {
            let img = image::open(path).map_err(|e| e.to_string())?;
            let out_path = path.with_extension(&lower);
            match lower.as_str() {
                "jpg" | "jpeg" => {
                    let rgb = flatten_to_rgb(&img);
                    rgb.save_with_format(&out_path, ImageFormat::Jpeg)
                        .map_err(|e| e.to_string())?;
                }
                "webp" => {
                    let rgb = flatten_to_rgb(&img);
                    let (w, h) = rgb.dimensions();
                    let encoded = webp::Encoder::from_rgb(rgb.as_raw(), w, h).encode(90.0);
                    fs::write(&out_path, &*encoded).map_err(|e| e.to_string())?;
                }
                "bmp" => {
                    flatten_to_rgb(&img)
                        .save_with_format(&out_path, ImageFormat::Bmp)
                        .map_err(|e| e.to_string())?;
                }
                _ => {
                    img.save_with_format(&out_path, ImageFormat::Png)
                        .map_err(|e| e.to_string())?;
                }
            }
            Ok(())
        })();

        if res.is_ok() {
            succeeded.fetch_add(1, Ordering::Relaxed);
        } else {
            failed.fetch_add(1, Ordering::Relaxed);
        }
    });

    BatchResult {
        succeeded: succeeded.load(Ordering::Relaxed),
        failed: failed.load(Ordering::Relaxed),
        output_dir: files
            .first()
            .and_then(|p| p.parent())
            .map(|p| p.to_string_lossy().into_owned()),
    }
}

pub fn resize_batch(req: &ResizeRequest) -> Result<BatchResult, String> {
    if req.value1 <= 0.0 {
        return Err("尺寸数值必须大于 0".to_string());
    }
    let dir_path = Path::new(&req.dir);
    let files = list_supported_images(dir_path)?;
    let out_dir = dir_path.join("resized");
    fs::create_dir_all(&out_dir).map_err(|e| e.to_string())?;

    let succeeded = AtomicUsize::new(0);
    let failed = AtomicUsize::new(0);

    files.par_iter().for_each(|path| {
        let res = (|| -> Result<(), String> {
            let img = image::open(path).map_err(|e| e.to_string())?.to_rgba8();
            let (w, h) = img.dimensions();
            let (nw, nh) = match req.mode {
                ResizeMode::Pct => (
                    ((w as f64) * req.value1 / 100.0).round() as u32,
                    ((h as f64) * req.value1 / 100.0).round() as u32,
                ),
                ResizeMode::Fixed => {
                    let target_w = req.value1.round().max(1.0) as u32;
                    let target_h = match req.value2 {
                        Some(v2) if v2 > 0.0 => v2.round() as u32,
                        _ => ((target_w as f64) * (h as f64) / (w as f64)).round() as u32,
                    };
                    (target_w, target_h)
                }
                ResizeMode::Max => {
                    let ratio = req.value1 / (w.max(h) as f64);
                    (
                        ((w as f64) * ratio).round() as u32,
                        ((h as f64) * ratio).round() as u32,
                    )
                }
                ResizeMode::Min => {
                    let ratio = req.value1 / (w.min(h) as f64);
                    (
                        ((w as f64) * ratio).round() as u32,
                        ((h as f64) * ratio).round() as u32,
                    )
                }
            };
            let resized = resize_lanczos3(img, nw.max(1), nh.max(1))?;
            let fname = path.file_name().ok_or("无效文件名")?;
            let out_file = out_dir.join(fname);
            let is_jpg = path
                .extension()
                .and_then(|s| s.to_str())
                .map(|s| matches!(s.to_ascii_lowercase().as_str(), "jpg" | "jpeg"))
                .unwrap_or(false);
            if is_jpg {
                DynamicImage::ImageRgba8(resized)
                    .to_rgb8()
                    .save(&out_file)
                    .map_err(|e| e.to_string())?;
            } else {
                resized.save(&out_file).map_err(|e| e.to_string())?;
            }
            Ok(())
        })();

        if res.is_ok() {
            succeeded.fetch_add(1, Ordering::Relaxed);
        } else {
            failed.fetch_add(1, Ordering::Relaxed);
        }
    });

    Ok(BatchResult {
        succeeded: succeeded.load(Ordering::Relaxed),
        failed: failed.load(Ordering::Relaxed),
        output_dir: Some(out_dir.to_string_lossy().into_owned()),
    })
}

fn find_system_font(custom: &Option<String>) -> Result<Vec<u8>, String> {
    let mut candidates: Vec<PathBuf> = Vec::new();
    if let Some(p) = custom {
        candidates.push(PathBuf::from(p));
    }
    candidates.extend([
        PathBuf::from("C:\\Windows\\Fonts\\msyh.ttc"),
        PathBuf::from("C:\\Windows\\Fonts\\arial.ttf"),
        PathBuf::from("/System/Library/Fonts/PingFang.ttc"),
        PathBuf::from("/System/Library/Fonts/Helvetica.ttc"),
        PathBuf::from("/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc"),
        PathBuf::from("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"),
        PathBuf::from("/system/fonts/NotoSansCJK-Regular.ttc"),
    ]);

    for p in candidates {
        if p.exists() {
            if let Ok(bytes) = fs::read(&p) {
                return Ok(bytes);
            }
        }
    }
    Err("未找到可用的系统字体文件，请在水印设置中指定 .ttf/.otf 字体路径".to_string())
}

pub fn apply_watermark(req: &WatermarkRequest) -> Result<String, String> {
    let mut base = image::open(Path::new(&req.input_path))
        .map_err(|e| e.to_string())?
        .to_rgba8();

    let font_data = find_system_font(&req.font_path)?;
    let font = FontRef::try_from_slice(&font_data).map_err(|e| format!("字体解析失败: {e}"))?;
    let scale = PxScale::from(req.font_size.clamp(12.0, 240.0));

    let (tw, th) = text_size(scale, &font, &req.text);
    let [r, g, b] = parse_hex_rgb(&req.color);
    let alpha = (req.opacity.clamp(0.05, 1.0) * 255.0).round() as u8;
    let color = Rgba([r, g, b, alpha]);

    let w = base.width() as i32;
    let h = base.height() as i32;
    let tw_i = tw as i32;
    let th_i = th as i32;
    let pad = 28i32;

    if req.position == "tile" {
        let step_x = (tw_i + 120).max(160);
        let step_y = (th_i + 110).max(120);
        let mut row = 0;
        let mut y = pad;
        while y < h {
            let offset = if row % 2 == 1 { step_x / 2 } else { 0 };
            let mut x = pad - offset;
            while x < w {
                draw_text_mut(&mut base, color, x, y, scale, &font, &req.text);
                x += step_x;
            }
            y += step_y;
            row += 1;
        }
    } else {
        let (x, y) = match req.position.as_str() {
            "top-left" => (pad, pad),
            "top-right" => ((w - tw_i - pad).max(0), pad),
            "bottom-left" => (pad, (h - th_i - pad).max(0)),
            "bottom-right" => ((w - tw_i - pad).max(0), (h - th_i - pad).max(0)),
            _ => ((w - tw_i) / 2, (h - th_i) / 2),
        };
        draw_text_mut(&mut base, color, x, y, scale, &font, &req.text);
    }

    base.save(Path::new(&req.output_path))
        .map_err(|e| e.to_string())?;
    Ok(req.output_path.clone())
}

pub fn crop_and_save(
    input_path: &str,
    crop: &CropRect,
    output_path: &str,
) -> Result<String, String> {
    let cropped = load_and_crop(input_path, &Some(crop.clone()))?;
    cropped
        .save(Path::new(output_path))
        .map_err(|e| e.to_string())?;
    Ok(output_path.to_string())
}

/// 公众号超长图无损分段切图（避免单张长图上传公众号被二次压糊）
pub fn split_long_image(req: &SplitImageRequest) -> Result<SplitImageResult, String> {
    if req.value == 0 {
        return Err("切分参数必须大于 0".to_string());
    }
    let src_path = Path::new(&req.input_path);
    let img = image::open(src_path).map_err(|e| e.to_string())?;
    let (w, h) = (img.width(), img.height());

    let slice_h = if req.mode == "count" {
        ((h as f64) / (req.value as f64)).ceil().max(1.0) as u32
    } else {
        req.value.max(100)
    };

    let parent = src_path.parent().unwrap_or_else(|| Path::new("."));
    let stem = src_path
        .file_stem()
        .and_then(|s| s.to_str())
        .unwrap_or("slice");
    let out_dir = parent.join(format!("{stem}_slices"));
    fs::create_dir_all(&out_dir).map_err(|e| e.to_string())?;

    let ext = if req.format.eq_ignore_ascii_case("jpg") {
        "jpg"
    } else {
        "png"
    };

    let mut files = Vec::new();
    let mut y = 0u32;
    let mut idx = 1usize;

    while y < h {
        let cur_h = slice_h.min(h - y);
        let sub = img.crop_imm(0, y, w, cur_h);
        let file_path = out_dir.join(format!("{stem}_{idx:02}.{ext}"));
        if ext == "jpg" {
            flatten_to_rgb(&sub)
                .save_with_format(&file_path, ImageFormat::Jpeg)
                .map_err(|e| e.to_string())?;
        } else {
            sub.save_with_format(&file_path, ImageFormat::Png)
                .map_err(|e| e.to_string())?;
        }
        files.push(file_path.to_string_lossy().into_owned());
        y += cur_h;
        idx += 1;
    }

    Ok(SplitImageResult {
        count: files.len(),
        output_dir: out_dir.to_string_lossy().into_owned(),
        files,
    })
}

/// 公众号配图美化：渐变背景 + 留白 + 圆角 + 柔和投影
pub fn beautify_card(req: &BeautifyCardRequest) -> Result<String, String> {
    let mut fg = image::open(Path::new(&req.input_path))
        .map_err(|e| e.to_string())?
        .to_rgba8();
    let (fw, fh) = fg.dimensions();

    // 圆角抗锯齿蒙版
    let r = req.border_radius.min(fw / 2).min(fh / 2) as f32;
    if r > 0.0 {
        for (x, y, px) in fg.enumerate_pixels_mut() {
            let fx = x as f32 + 0.5;
            let fy = y as f32 + 0.5;
            let cx = if fx < r {
                Some(r)
            } else if fx > fw as f32 - r {
                Some(fw as f32 - r)
            } else {
                None
            };
            let cy = if fy < r {
                Some(r)
            } else if fy > fh as f32 - r {
                Some(fh as f32 - r)
            } else {
                None
            };
            if let (Some(cx), Some(cy)) = (cx, cy) {
                let dist = ((fx - cx).powi(2) + (fy - cy).powi(2)).sqrt();
                if dist > r + 0.5 {
                    px[3] = 0;
                } else if dist > r - 0.5 {
                    let cov = (r + 0.5 - dist).clamp(0.0, 1.0);
                    px[3] = ((px[3] as f32) * cov).round() as u8;
                }
            }
        }
    }

    let pad = req.padding.min(400);
    let cw = fw + pad * 2;
    let ch = fh + pad * 2;
    let mut canvas = RgbaImage::new(cw, ch);

    // 45° 对角线性渐变背景
    let c1 = parse_hex_rgb(&req.bg_start);
    let c2 = parse_hex_rgb(&req.bg_end);
    let denom = ((cw + ch).max(1)) as f32;
    for (x, y, px) in canvas.enumerate_pixels_mut() {
        let t = ((x + y) as f32 / denom).clamp(0.0, 1.0);
        let rr = (c1[0] as f32 * (1.0 - t) + c2[0] as f32 * t).round() as u8;
        let gg = (c1[1] as f32 * (1.0 - t) + c2[1] as f32 * t).round() as u8;
        let bb = (c1[2] as f32 * (1.0 - t) + c2[2] as f32 * t).round() as u8;
        *px = Rgba([rr, gg, bb, 255]);
    }

    // 轻量柔和投影
    if req.shadow_alpha > 0 && pad >= 12 {
        let shadow_y = (pad + 12) as i32;
        let shadow_x = pad as i32;
        let spread = 16i32;
        for y in (shadow_y - spread).max(0)..(shadow_y + fh as i32 + spread).min(ch as i32) {
            for x in (shadow_x - spread).max(0)..(shadow_x + fw as i32 + spread).min(cw as i32) {
                let dx = if x < shadow_x {
                    shadow_x - x
                } else if x >= shadow_x + fw as i32 {
                    x - (shadow_x + fw as i32 - 1)
                } else {
                    0
                };
                let dy = if y < shadow_y {
                    shadow_y - y
                } else if y >= shadow_y + fh as i32 {
                    y - (shadow_y + fh as i32 - 1)
                } else {
                    0
                };
                let d = ((dx * dx + dy * dy) as f32).sqrt();
                if d < spread as f32 {
                    let factor = 1.0 - d / (spread as f32);
                    let a = (req.shadow_alpha as f32 * factor * factor) / 255.0;
                    let bg = canvas.get_pixel_mut(x as u32, y as u32);
                    bg[0] = ((bg[0] as f32) * (1.0 - a)).round() as u8;
                    bg[1] = ((bg[1] as f32) * (1.0 - a)).round() as u8;
                    bg[2] = ((bg[2] as f32) * (1.0 - a)).round() as u8;
                }
            }
        }
    }

    imageops::overlay(&mut canvas, &fg, pad as i64, pad as i64);
    canvas
        .save(Path::new(&req.output_path))
        .map_err(|e| e.to_string())?;
    Ok(req.output_path.clone())
}
