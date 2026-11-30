use fast_image_resize::{
    images::Image as FirImage, FilterType, PixelType, ResizeAlg, ResizeOptions, Resizer,
};
use image::{imageops, RgbaImage};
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
    pub spacing: u32,
    pub output_path: String,
}

#[derive(Debug, Clone, Copy, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum WidthMode {
    Max,
    Min,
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
    };

    let h1 = ((w as f64) / 2.35).round().max(1.0) as u32;
    let h2 = w.max(1);
    let total_h = h1 + h2 + req.spacing;

    let (top_scaled, bot_scaled) = rayon::join(
        || resize_lanczos3(top_raw, w, h1),
        || resize_lanczos3(bot_raw, w, h2),
    );
    let top_img = top_scaled?;
    let bot_img = bot_scaled?;

    let mut canvas = RgbaImage::new(w, total_h);
    imageops::replace(&mut canvas, &top_img, 0, 0);
    imageops::replace(&mut canvas, &bot_img, 0, (h1 + req.spacing) as i64);

    canvas
        .save(Path::new(&req.output_path))
        .map_err(|e| e.to_string())?;

    Ok(StitchResult {
        width: w,
        height: total_h,
        low_width_warning: w < 200,
        output_path: req.output_path.clone(),
    })
}
