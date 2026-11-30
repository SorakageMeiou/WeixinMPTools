//! 功能回归测试：覆盖本轮补齐的图片工具链与文章抓取解析。
//! 运行：`cargo test --test functional -- --nocapture`

use std::path::{Path, PathBuf};
use std::sync::atomic::AtomicBool;
use std::sync::Arc;

use image::{DynamicImage, Rgba, RgbaImage};
use weixin_mp_tools_lib::core::compress::{
    compress_batch, CompressConfig, PngStrategy, TargetFormat,
};
use weixin_mp_tools_lib::core::image_utils::{
    apply_watermark, convert_batch, crop_batch, CropBatchRequest, WmKind, WatermarkRequest,
};
use weixin_mp_tools_lib::core::net_tools::parse_article_html;
use weixin_mp_tools_lib::core::stitch::{
    stitch_images, Align, Bg, StitchInput, WidthMode,
};

fn work_dir(name: &str) -> PathBuf {
    let dir = std::env::temp_dir().join(format!("wxmpt_test_{name}"));
    let _ = std::fs::remove_dir_all(&dir);
    std::fs::create_dir_all(&dir).unwrap();
    dir
}

fn make_image(path: &Path, w: u32, h: u32, color: Rgba<u8>) {
    let mut img = RgbaImage::new(w, h);
    for (x, y, px) in img.enumerate_pixels_mut() {
        let shade = ((x + y) % 32) as u8;
        *px = Rgba([color[0], color[1], color[2], 255 - shade.min(20)]);
    }
    DynamicImage::ImageRgba8(img).save(path).unwrap();
}

#[test]
fn stitch_custom_width_align_and_jpeg() {
    let dir = work_dir("stitch");
    let top = dir.join("top.png");
    let bot = dir.join("bot.png");
    make_image(&top, 1200, 510, Rgba([220, 60, 60, 255]));
    make_image(&bot, 800, 800, Rgba([60, 120, 220, 255]));

    let out = dir.join("out.jpg");
    let req = StitchInput {
        top_path: top.to_string_lossy().into_owned(),
        top_crop: None,
        bot_path: bot.to_string_lossy().into_owned(),
        bot_crop: None,
        width_mode: WidthMode::Custom,
        custom_width: Some(1080),
        spacing: 8,
        align: Align::Left,
        bg: Bg::White,
        output_path: out.to_string_lossy().into_owned(),
    };
    let res = stitch_images(&req).expect("stitch failed");
    assert_eq!(res.width, 1080, "自定义宽度应生效");
    // 上方图按 2.35:1 缩放、下方图不放大保持 800×800
    let h1 = (1080f64 / 2.35).round() as u32;
    assert_eq!(res.height, h1 + 8 + 800, "高度应为上图 + 间距 + 下图");
    assert!(out.exists());
    let saved = image::open(&out).expect("jpg 应可读取");
    assert_eq!(saved.width(), 1080);
    // 背景白色：左对齐后右侧留白应接近白色
    let px = saved.to_rgb8().get_pixel(1070, h1 + 8 + 400).0;
    assert!(px[0] > 200 && px[1] > 200 && px[2] > 200, "背景应为白色");
    println!("[stitch] {res:?}");
}

#[test]
fn watermark_text_rotation_and_positions() {
    let dir = work_dir("wm_text");
    let src = dir.join("src.png");
    make_image(&src, 900, 600, Rgba([90, 90, 90, 255]));

    for pos in ["top-center", "center-left", "bottom-center", "tile"] {
        let out = dir.join(format!("out_{pos}.png"));
        let req = WatermarkRequest {
            input_path: src.to_string_lossy().into_owned(),
            output_path: out.to_string_lossy().into_owned(),
            kind: WmKind::Text,
            text: "@测试水印 2026".into(),
            font_size: 40.0,
            opacity: 0.6,
            position: pos.to_string(),
            color: "#ffffff".into(),
            font_path: None,
            font_family: Some("微软雅黑".into()),
            image_path: None,
            image_scale: None,
            rotation: Some(35.0),
        };
        let saved = apply_watermark(&req).unwrap_or_else(|e| panic!("{pos} 失败: {e}"));
        assert!(Path::new(&saved).exists());
    }
}

#[test]
fn watermark_image_scaled() {
    let dir = work_dir("wm_img");
    let src = dir.join("src.png");
    let logo = dir.join("logo.png");
    make_image(&src, 1000, 700, Rgba([30, 30, 30, 255]));
    make_image(&logo, 200, 200, Rgba([255, 255, 255, 255]));

    let out = dir.join("out.png");
    let req = WatermarkRequest {
        input_path: src.to_string_lossy().into_owned(),
        output_path: out.to_string_lossy().into_owned(),
        kind: WmKind::Image,
        text: String::new(),
        font_size: 40.0,
        opacity: 0.8,
        position: "bottom-right".into(),
        color: "#ffffff".into(),
        font_path: None,
        font_family: None,
        image_path: Some(logo.to_string_lossy().into_owned()),
        image_scale: Some(0.2),
        rotation: Some(0.0),
    };
    let saved = apply_watermark(&req).expect("图片水印失败");
    assert!(Path::new(&saved).exists());
}

#[test]
fn crop_batch_recursive_and_ratios() {
    let dir = work_dir("crop");
    make_image(&dir.join("a.png"), 1600, 900, Rgba([10, 10, 10, 255]));
    let sub = dir.join("sub");
    std::fs::create_dir_all(&sub).unwrap();
    make_image(&sub.join("b.jpg"), 800, 800, Rgba([200, 200, 200, 255]));

    for ratio in ["1:1", "16:9", "3:2", "9:16", "2.35:1"] {
        let req = CropBatchRequest {
            dir: dir.to_string_lossy().into_owned(),
            ratio: ratio.to_string(),
            custom_w: None,
            custom_h: None,
            recursive: Some(true),
        };
        let res = crop_batch(&req).unwrap_or_else(|e| panic!("{ratio} 失败: {e}"));
        assert!(res.succeeded >= 2, "应处理 2 张，实际 {}", res.succeeded);
        let out_dir = PathBuf::from(res.output_dir.clone().unwrap());
        assert!(out_dir.exists());
        let _ = std::fs::remove_dir_all(&out_dir);
    }

    // 自定义比例
    let req = CropBatchRequest {
        dir: dir.to_string_lossy().into_owned(),
        ratio: "custom".into(),
        custom_w: Some(4),
        custom_h: Some(5),
        recursive: Some(false),
    };
    let res = crop_batch(&req).expect("自定义比例失败");
    assert_eq!(res.succeeded, 1);
}

#[test]
fn compress_png_strategy_auto_converts_to_jpeg() {
    let dir = work_dir("compress");
    let png = dir.join("p.png");
    make_image(&png, 600, 400, Rgba([120, 30, 200, 255]));

    let cfg = CompressConfig {
        quality: 80,
        max_mb: 5.0,
        format: TargetFormat::Original,
        strip_exif: true,
        keep_hd_1080: false,
        png_strategy: PngStrategy::Auto,
    };
    let summary = compress_batch(
        &[png.clone()],
        &cfg,
        Arc::new(AtomicBool::new(false)),
        |_p| {},
    );
    assert_eq!(summary.succeeded, 1, "{summary:?}");
    let out_dir = PathBuf::from(summary.last_output_dir.clone().unwrap());
    let jpg = out_dir.join("p.jpg");
    assert!(jpg.exists(), "PNG + auto 策略应输出 JPEG：{out_dir:?}");

    // keep 策略应保留 PNG
    let cfg_keep = CompressConfig {
        png_strategy: PngStrategy::Keep,
        ..cfg
    };
    let summary2 = compress_batch(
        &[png],
        &cfg_keep,
        Arc::new(AtomicBool::new(false)),
        |_p| {},
    );
    assert_eq!(summary2.succeeded, 1);
    let out_dir2 = PathBuf::from(summary2.last_output_dir.clone().unwrap());
    assert!(out_dir2.join("p.png").exists(), "keep 策略应保留 PNG");
}

#[test]
fn convert_batch_quality_parameter() {
    let dir = work_dir("convert");
    let a = dir.join("q95");
    let b = dir.join("q20");
    std::fs::create_dir_all(&a).unwrap();
    std::fs::create_dir_all(&b).unwrap();
    let src_a = a.join("a.png");
    let src_b = b.join("a.png");
    make_image(&src_a, 500, 500, Rgba([90, 200, 120, 255]));
    std::fs::copy(&src_a, &src_b).unwrap();

    let q95 = convert_batch(&[src_a], "jpg", 95);
    assert_eq!(q95.succeeded, 1);
    let q20 = convert_batch(&[src_b], "jpg", 20);
    assert_eq!(q20.succeeded, 1);

    let size = |p: &Path| std::fs::metadata(p).map(|m| m.len()).unwrap_or(0);
    let s95 = size(&a.join("a.jpg"));
    let s20 = size(&b.join("a.jpg"));
    assert!(s95 > 0 && s20 > 0);
    assert!(s20 < s95, "低质量体积应更小: q95={s95} q20={s20}");
}

#[test]
fn parse_wechat_article_html() {
    let html = r#"
    <html><head><meta property="og:title" content="备用标题"/></head><body>
      <h1 id="activity-name">  测试文章标题  </h1>
      <a id="js_name">某某公众号</a>
      <em id="publish_time">2026-11-30 10:00</em>
      <div id="js_content">
        <p>第一段内容，包含中文 English 混排。</p>
        <section><p>第二段内容。</p></section>
        <p>   </p>
      </div>
    </body></html>"#;

    let art = parse_article_html(html).expect("解析失败");
    assert_eq!(art.title, "测试文章标题");
    assert_eq!(art.account, "某某公众号");
    assert_eq!(art.publish_time, "2026-11-30 10:00");
    assert!(art.content_text.contains("第一段内容"));
    assert!(art.content_text.contains("第二段内容"));
    assert!(art.content_text.contains("\n\n"), "段落之间应以空行分隔");
    assert!(art.content_html.contains("<p>"));

    // 无正文页面应报错
    let err = parse_article_html("<html><body><p>hello</p></body></html>");
    assert!(err.is_err());
}
