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

#[derive(Debug, Clone, Copy, Deserialize, PartialEq)]
#[serde(rename_all = "lowercase")]
pub enum WmKind {
    Text,
    Image,
}

impl Default for WmKind {
    fn default() -> Self {
        WmKind::Text
    }
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WatermarkRequest {
    pub input_path: String,
    pub output_path: String,
    /// text | image
    #[serde(default)]
    pub kind: WmKind,
    #[serde(default)]
    pub text: String,
    pub font_size: f32,
    pub opacity: f32,
    /// "top-left"|"top-center"|"top-right"|"center-left"|"center"|"center-right"
    /// |"bottom-left"|"bottom-center"|"bottom-right"|"tile"
    #[serde(default = "default_wm_position")]
    pub position: String,
    /// 十六进制颜色，例如 "#ffffff"
    #[serde(default = "default_wm_color")]
    pub color: String,
    pub font_path: Option<String>,
    /// 字体族名：微软雅黑 / 宋体 / 黑体 / Arial / Times New Roman
    #[serde(default)]
    pub font_family: Option<String>,
    /// 图片水印路径
    #[serde(default)]
    pub image_path: Option<String>,
    /// 图片水印宽度占原图比例（0.02~1.0）
    #[serde(default)]
    pub image_scale: Option<f32>,
    /// 旋转角度（0~360，顺时针）
    #[serde(default)]
    pub rotation: Option<f32>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CropBatchRequest {
    pub dir: String,
    /// free | 1:1 | 4:3 | 16:9 | 3:2 | 2:3 | 9:16 | 2.35:1 | custom
    pub ratio: String,
    #[serde(default)]
    pub custom_w: Option<u32>,
    #[serde(default)]
    pub custom_h: Option<u32>,
    #[serde(default)]
    pub recursive: Option<bool>,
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

pub fn convert_batch(files: &[PathBuf], target_ext: &str, quality: u8) -> BatchResult {
    let succeeded = AtomicUsize::new(0);
    let failed = AtomicUsize::new(0);
    let lower = target_ext.to_ascii_lowercase();
    let q = quality.clamp(1, 100);

    files.par_iter().for_each(|path| {
        let res = (|| -> Result<(), String> {
            let img = image::open(path).map_err(|e| e.to_string())?;
            let out_path = path.with_extension(&lower);
            match lower.as_str() {
                "jpg" | "jpeg" => {
                    let rgb = flatten_to_rgb(&img);
                    let mut buf = Vec::new();
                    let mut enc = image::codecs::jpeg::JpegEncoder::new_with_quality(&mut buf, q);
                    enc.encode_image(&rgb).map_err(|e| e.to_string())?;
                    fs::write(&out_path, buf).map_err(|e| e.to_string())?;
                }
                "webp" => {
                    let rgb = flatten_to_rgb(&img);
                    let (w, h) = rgb.dimensions();
                    let encoded = webp::Encoder::from_rgb(rgb.as_raw(), w, h).encode(q as f32);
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

fn font_family_candidates(family: &str) -> Vec<PathBuf> {
    let f = family.trim().to_ascii_lowercase();
    let names: Vec<&str> = if f.contains("雅黑") || f.contains("yahei") {
        vec!["msyh.ttc", "msyhbd.ttc"]
    } else if f.contains("宋") || f.contains("sung") {
        vec!["simsun.ttc", "simsunb.ttf"]
    } else if f.contains("黑") || f.contains("hei") {
        vec!["simhei.ttf", "msyh.ttc"]
    } else if f.contains("楷") || f.contains("kai") {
        vec!["simkai.ttf", "msyh.ttc"]
    } else if f.contains("times") {
        vec!["times.ttf", "timesbd.ttf"]
    } else if f.contains("arial") {
        vec!["arial.ttf", "arialbd.ttf"]
    } else {
        vec!["msyh.ttc"]
    };
    names
        .into_iter()
        .map(|n| PathBuf::from(format!("C:\\Windows\\Fonts\\{n}")))
        .collect()
}

fn find_system_font(custom: &Option<String>, family: &Option<String>) -> Result<Vec<u8>, String> {
    let mut candidates: Vec<PathBuf> = Vec::new();
    if let Some(p) = custom {
        candidates.push(PathBuf::from(p));
    }
    if let Some(fam) = family {
        candidates.extend(font_family_candidates(fam));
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

/// 生成文字水印图章（透明底），由调用方负责旋转与叠加
fn text_stamp(
    text: &str,
    font_data: &[u8],
    font_size: f32,
    color: Rgba<u8>,
) -> Result<RgbaImage, String> {
    let font = FontRef::try_from_slice(font_data).map_err(|e| format!("字体解析失败: {e}"))?;
    let scale = PxScale::from(font_size.clamp(8.0, 240.0));
    let (tw, th) = text_size(scale, &font, text);
    if tw == 0 || th == 0 {
        return Err("水印文字为空".to_string());
    }
    let pad = 4u32;
    let mut stamp = RgbaImage::from_pixel(tw + pad * 2, th + pad * 2, Rgba([0, 0, 0, 0]));
    draw_text_mut(&mut stamp, color, pad as i32, pad as i32, scale, &font, text);
    Ok(stamp)
}

/// 生成图片水印图章：按原图宽度比例缩放，并整体施加透明度
fn image_stamp(
    path: &str,
    base_width: u32,
    image_scale: f32,
    opacity: f32,
) -> Result<RgbaImage, String> {
    let src = image::open(Path::new(path))
        .map_err(|e| format!("水印图片读取失败: {e}"))?
        .to_rgba8();
    let (sw, sh) = src.dimensions();
    if sw == 0 || sh == 0 {
        return Err("水印图片尺寸无效".to_string());
    }
    let target_w = ((base_width as f32) * image_scale.clamp(0.02, 1.0))
        .round()
        .max(1.0) as u32;
    let target_h = ((sh as f64) * (target_w as f64) / (sw as f64)).round().max(1.0) as u32;
    let mut resized = resize_lanczos3(src, target_w, target_h)?;
    let a = opacity.clamp(0.02, 1.0);
    for px in resized.pixels_mut() {
        px[3] = ((px[3] as f32) * a).round() as u8;
    }
    Ok(resized)
}

fn rotate_stamp(stamp: RgbaImage, degrees: f32) -> RgbaImage {
    let deg = degrees.rem_euclid(360.0);
    if deg < 0.5 {
        return stamp;
    }
    let rad = deg.to_radians();
    imageproc::geometric_transformations::rotate_about_center(
        &stamp,
        rad,
        imageproc::geometric_transformations::Interpolation::Bilinear,
        Rgba([0, 0, 0, 0]),
    )
}

fn overlay_stamp(base: &mut RgbaImage, stamp: &RgbaImage, position: &str) {
    let (w, h) = base.dimensions();
    let (sw, sh) = stamp.dimensions();
    let pad: i64 = 24;

    if position == "tile" {
        let step_x = (sw as i64 + 120).max(160);
        let step_y = (sh as i64 + 110).max(120);
        let mut row = 0;
        let mut y = pad;
        while y < h as i64 {
            let offset = if row % 2 == 1 { step_x / 2 } else { 0 };
            let mut x = pad - offset;
            while x < w as i64 {
                imageops::overlay(base, stamp, x, y);
                x += step_x;
            }
            y += step_y;
            row += 1;
        }
        return;
    }

    let (x, y) = match position {
        "top-left" => (pad, pad),
        "top-center" => (((w as i64 - sw as i64) / 2).max(0), pad),
        "top-right" => ((w as i64 - sw as i64 - pad).max(0), pad),
        "center-left" => (pad, ((h as i64 - sh as i64) / 2).max(0)),
        "center-right" => ((w as i64 - sw as i64 - pad).max(0), ((h as i64 - sh as i64) / 2).max(0)),
        "bottom-left" => (pad, (h as i64 - sh as i64 - pad).max(0)),
        "bottom-center" => (
            ((w as i64 - sw as i64) / 2).max(0),
            (h as i64 - sh as i64 - pad).max(0),
        ),
        "bottom-right" => (
            (w as i64 - sw as i64 - pad).max(0),
            (h as i64 - sh as i64 - pad).max(0),
        ),
        _ => (((w as i64 - sw as i64) / 2).max(0), ((h as i64 - sh as i64) / 2).max(0)),
    };
    imageops::overlay(base, stamp, x, y);
}

pub fn apply_watermark(req: &WatermarkRequest) -> Result<String, String> {
    let mut base = image::open(Path::new(&req.input_path))
        .map_err(|e| e.to_string())?
        .to_rgba8();

    let stamp = match req.kind {
        WmKind::Image => {
            let path = req
                .image_path
                .as_deref()
                .ok_or_else(|| "请先选择水印图片".to_string())?;
            image_stamp(
                path,
                base.width(),
                req.image_scale.unwrap_or(0.22),
                req.opacity.clamp(0.05, 1.0),
            )?
        }
        WmKind::Text => {
            if req.text.trim().is_empty() {
                return Err("水印文字不能为空".to_string());
            }
            let font_data = find_system_font(&req.font_path, &req.font_family)?;
            let [r, g, b] = parse_hex_rgb(&req.color);
            let alpha = (req.opacity.clamp(0.05, 1.0) * 255.0).round() as u8;
            text_stamp(&req.text, &font_data, req.font_size, Rgba([r, g, b, alpha]))?
        }
    };

    let stamp = rotate_stamp(stamp, req.rotation.unwrap_or(0.0));
    overlay_stamp(&mut base, &stamp, &req.position);

    base.save(Path::new(&req.output_path))
        .map_err(|e| e.to_string())?;
    Ok(req.output_path.clone())
}

/// 按固定比例批量居中裁剪：输出到 `cropped` 子目录
pub fn crop_batch(req: &CropBatchRequest) -> Result<BatchResult, String> {
    let (rw, rh) = match req.ratio.as_str() {
        "free" => (0.0, 0.0),
        "1:1" => (1.0, 1.0),
        "4:3" => (4.0, 3.0),
        "16:9" => (16.0, 9.0),
        "3:2" => (3.0, 2.0),
        "2:3" => (2.0, 3.0),
        "9:16" => (9.0, 16.0),
        "2.35:1" => (2.35, 1.0),
        "custom" => (
            req.custom_w.unwrap_or(16).max(1) as f64,
            req.custom_h.unwrap_or(9).max(1) as f64,
        ),
        other => return Err(format!("不支持的裁剪比例: {other}")),
    };
    if rw <= 0.0 || rh <= 0.0 {
        return Err("批量裁剪需要选择具体比例".to_string());
    }
    let target = rw / rh;

    let dir_path = Path::new(&req.dir);
    let mut files = list_supported_images(dir_path)?;
    if req.recursive.unwrap_or(false) {
        collect_images_recursive(dir_path, &mut files)?;
    }
    if files.is_empty() {
        return Err("所选文件夹中没有可用图片".to_string());
    }

    let out_dir = dir_path.join("cropped");
    fs::create_dir_all(&out_dir).map_err(|e| e.to_string())?;

    let succeeded = AtomicUsize::new(0);
    let failed = AtomicUsize::new(0);

    files.par_iter().for_each(|path| {
        let res = (|| -> Result<(), String> {
            let img = image::open(path).map_err(|e| e.to_string())?;
            let (w, h) = (img.width() as f64, img.height() as f64);
            let (cw, ch) = if w / h > target {
                ((h * target).round().max(1.0), h)
            } else {
                (w, (w / target).round().max(1.0))
            };
            let x = (((w - cw) / 2.0).round().max(0.0)) as u32;
            let y = (((h - ch) / 2.0).round().max(0.0)) as u32;
            let sub = img.crop_imm(x, y, cw as u32, ch as u32).to_rgba8();
            let fname = path.file_name().ok_or("无效文件名")?;
            sub.save(out_dir.join(fname)).map_err(|e| e.to_string())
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

/// 递归收集图片（用于「包含子目录」）
pub fn collect_images_recursive(dir: &Path, out: &mut Vec<PathBuf>) -> Result<(), String> {
    let entries = fs::read_dir(dir).map_err(|e| e.to_string())?;
    for entry in entries.flatten() {
        let p = entry.path();
        if p.is_dir() {
            collect_images_recursive(&p, out)?;
        } else if let Some(ext) = p.extension().and_then(|s| s.to_str()) {
            if matches!(
                ext.to_ascii_lowercase().as_str(),
                "jpg" | "jpeg" | "png" | "webp" | "bmp"
            ) {
                out.push(p);
            }
        }
    }
    Ok(())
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
