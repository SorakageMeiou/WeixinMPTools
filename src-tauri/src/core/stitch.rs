use fast_image_resize::{
    images::Image as FirImage, FilterType, PixelType, ResizeAlg, ResizeOptions, Resizer,
};
use image::{imageops, RgbImage, Rgba, RgbaImage};
use serde::{Deserialize, Serialize};
use std::path::Path;

#[derive(Debug, Clone, Deserialize)]
pub struct CropRect {
    pub x: u32,
    pub y: u32,
    pub width: u32,
    pub height: u32,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StitchInput {
    pub top_path: String,
    pub top_crop: Option<CropRect>,
    pub bot_path: String,
    pub bot_crop: Option<CropRect>,
    pub width_mode: WidthMode,
    /// width_mode 为 custom 时生效
    #[serde(default)]
    pub custom_width: Option<u32>,
    pub spacing: u32,
    /// 下方图水平对齐：center | left | right
    #[serde(default)]
    pub align: Align,
    /// 背景填充：white | black | transparent
    #[serde(default)]
    pub bg: Bg,
    pub output_path: String,
}

#[derive(Debug, Clone, Copy, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum WidthMode {
    Max,
    Min,
    Custom,
}

#[derive(Debug, Clone, Copy, Deserialize, PartialEq)]
#[serde(rename_all = "lowercase")]
pub enum Align {
    Center,
    Left,
    Right,
}

impl Default for Align {
    fn default() -> Self {
        Align::Center
    }
}

#[derive(Debug, Clone, Copy, Deserialize, PartialEq)]
#[serde(rename_all = "lowercase")]
pub enum Bg {
    White,
    Black,
    Transparent,
}

impl Default for Bg {
    fn default() -> Self {
        Bg::White
    }
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct StitchResult {
    pub width: u32,
    pub height: u32,
    pub low_width_warning: bool,
    pub output_path: String,
}

pub fn load_and_crop(path: &str, crop: &Option<CropRect>) -> Result<RgbaImage, String> {
    let mut img = image::open(Path::new(path)).map_err(|e| e.to_string())?;
    if let Some(r) = crop {
        let max_w = img.width().saturating_sub(r.x);
        let max_h = img.height().saturating_sub(r.y);
        let cw = r.width.min(max_w).max(1);
        let ch = r.height.min(max_h).max(1);
        img = img.crop_imm(r.x, r.y, cw, ch);
    }
    Ok(img.to_rgba8())
}

pub fn resize_lanczos3(src_img: RgbaImage, dst_w: u32, dst_h: u32) -> Result<RgbaImage, String> {
    let dst_w = dst_w.max(1);
    let dst_h = dst_h.max(1);
    let (src_w, src_h) = src_img.dimensions();
    if src_w == dst_w && src_h == dst_h {
        return Ok(src_img);
    }

    let src = FirImage::from_vec_u8(src_w, src_h, src_img.into_raw(), PixelType::U8x4)
        .map_err(|e| e.to_string())?;
    let mut dst = FirImage::new(dst_w, dst_h, PixelType::U8x4);

    let mut resizer = Resizer::new();
    let opts = ResizeOptions::new().resize_alg(ResizeAlg::Convolution(FilterType::Lanczos3));
    resizer
        .resize(&src, &mut dst, Some(&opts))
        .map_err(|e| e.to_string())?;

    RgbaImage::from_raw(dst_w, dst_h, dst.into_vec())
        .ok_or_else(|| "缩放后构建 RGBA 缓冲失败".to_string())
}

/// 把 RGBA 图片按目标扩展名保存：png 保留透明度，jpg/jpeg 摊平到背景色后按 quality 编码
pub fn save_by_extension(img: &RgbaImage, output_path: &str, bg: Bg) -> Result<(), String> {
    let lower = Path::new(output_path)
        .extension()
        .and_then(|s| s.to_str())
        .unwrap_or("png")
        .to_ascii_lowercase();

    if matches!(lower.as_str(), "jpg" | "jpeg") {
        let (w, h) = img.dimensions();
        let mut rgb = RgbImage::new(w, h);
        let (br, bgc, bb) = match bg {
            Bg::Black => (0u8, 0u8, 0u8),
            Bg::White | Bg::Transparent => (255u8, 255u8, 255u8),
        };
        for (x, y, px) in img.enumerate_pixels() {
            if px[3] == 255 {
                rgb.put_pixel(x, y, image::Rgb([px[0], px[1], px[2]]));
            } else {
                let a = px[3] as f32 / 255.0;
                let r = (px[0] as f32 * a + br as f32 * (1.0 - a)).round() as u8;
                let g = (px[1] as f32 * a + bgc as f32 * (1.0 - a)).round() as u8;
                let b = (px[2] as f32 * a + bb as f32 * (1.0 - a)).round() as u8;
                rgb.put_pixel(x, y, image::Rgb([r, g, b]));
            }
        }
        let mut buf = Vec::new();
        let mut enc = image::codecs::jpeg::JpegEncoder::new_with_quality(&mut buf, 95);
        enc.encode_image(&rgb).map_err(|e| e.to_string())?;
        std::fs::write(output_path, buf).map_err(|e| e.to_string())
    } else {
        img.save(Path::new(output_path)).map_err(|e| e.to_string())
    }
}

pub fn stitch_images(req: &StitchInput) -> Result<StitchResult, String> {
    let (top_res, bot_res) = rayon::join(
        || load_and_crop(&req.top_path, &req.top_crop),
        || load_and_crop(&req.bot_path, &req.bot_crop),
    );
    let top_raw = top_res?;
    let bot_raw = bot_res?;

    let w = match req.width_mode {
        WidthMode::Max => top_raw.width().max(bot_raw.width()),
        WidthMode::Min => top_raw.width().min(bot_raw.width()),
        WidthMode::Custom => req.custom_width.unwrap_or(1080).max(1),
    }
    .max(1);

    let h1 = ((w as f64) / 2.35).round().max(1.0) as u32;

    // 下方图：仅在超宽时等比缩到画布宽度，否则保持原始尺寸（避免放大损失画质），
    // 再按 align 在填充背景上左右摆放。
    let (bot_w, bot_h) = if bot_raw.width() > w {
        let scaled_h = ((bot_raw.height() as f64) * (w as f64 / bot_raw.width() as f64))
            .round()
            .max(1.0) as u32;
        (w, scaled_h)
    } else {
        (bot_raw.width().max(1), bot_raw.height().max(1))
    };
    let h2 = bot_h;
    let total_h = h1 + h2 + req.spacing;

    let (top_scaled, bot_scaled) = rayon::join(
        || resize_lanczos3(top_raw, w, h1),
        || resize_lanczos3(bot_raw, bot_w, bot_h),
    );
    let top_img = top_scaled?;
    let bot_img = bot_scaled?;

    let fill = match req.bg {
        Bg::White => Rgba([255u8, 255, 255, 255]),
        Bg::Black => Rgba([0u8, 0, 0, 255]),
        Bg::Transparent => Rgba([0u8, 0, 0, 0]),
    };
    let mut canvas = RgbaImage::from_pixel(w, total_h, fill);

    imageops::replace(&mut canvas, &top_img, 0, 0);

    let bottom_x = match req.align {
        Align::Center => ((w as i64 - bot_img.width() as i64) / 2).max(0),
        Align::Left => 0,
        Align::Right => (w as i64 - bot_img.width() as i64).max(0),
    };
    imageops::replace(&mut canvas, &bot_img, bottom_x, (h1 + req.spacing) as i64);

    save_by_extension(&canvas, &req.output_path, req.bg)?;

    Ok(StitchResult {
        width: w,
        height: total_h,
        low_width_warning: w < 200,
        output_path: req.output_path.clone(),
    })
}
