//! 网络与 AI 抠图相关回归测试。
//! AI 测试依赖本机已有的模型/运行库文件，找不到时自动跳过（不视为失败）。
//! 运行：`cargo test --test network_ai -- --nocapture --test-threads=1`

use std::path::PathBuf;

use weixin_mp_tools_lib::core::ai_matting::run_u2net_matting;
use weixin_mp_tools_lib::loader::manifest::fetch_and_verify_manifest;

fn project_test_dir() -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR"))
        .parent()
        .unwrap()
        .join("_test")
}

#[test]
fn ai_matting_runs_with_local_assets() {
    let base = project_test_dir();
    let model = base.join("u2netp.onnx");
    let dll = base
        .join("ort131")
        .join("runtimes")
        .join("win-x64")
        .join("native")
        .join("onnxruntime.dll");

    if !model.exists() || !dll.exists() {
        println!("[skip] 本地缺少模型或运行库，跳过 AI 抠图测试");
        return;
    }

    let input = base.join("ai_input.png");
    let img = image::RgbaImage::from_fn(320, 320, |x, y| {
        // 中间白色圆形主体 + 深色背景
        let dx = x as f32 - 160.0;
        let dy = y as f32 - 160.0;
        if dx * dx + dy * dy < 90.0 * 90.0 {
            image::Rgba([245, 245, 245, 255])
        } else {
            image::Rgba([20, 20, 20, 255])
        }
    });
    image::DynamicImage::ImageRgba8(img).save(&input).unwrap();

    let out = base.join("ai_output.png");
    let _ = std::fs::remove_file(&out);

    let res = run_u2net_matting(&model, Some(&dll), &input, &out);
    match res {
        Ok(path) => {
            let img = image::open(&path).expect("输出应可读取");
            let rgba = img.to_rgba8();
            assert_eq!((rgba.width(), rgba.height()), (320, 320));
            // 中心（主体）应不透明，四角（背景）应接近全透明
            let center = rgba.get_pixel(160, 160).0[3];
            let corner = rgba.get_pixel(2, 2).0[3];
            println!("[ai] center alpha={center} corner alpha={corner}");
            assert!(center > 100, "主体应保留，实际 alpha={center}");
            assert!(corner < 80, "背景应被抠掉，实际 alpha={corner}");
        }
        Err(e) => panic!("AI 抠图失败: {e}"),
    }
}

#[test]
fn remote_manifest_is_reachable_and_assets_exist() {
    let rt = tokio::runtime::Builder::new_current_thread()
        .enable_all()
        .build()
        .unwrap();

    let manifest = rt.block_on(async {
        let override_url = std::env::var("WXMP_MANIFEST_URL").ok();
        fetch_and_verify_manifest(override_url.as_deref(), false)
            .await
            .expect("拉取 manifest 失败")
    });

    assert!(!manifest.modules.is_empty(), "manifest 应包含可选模块");
    for m in &manifest.modules {
        println!(
            "[manifest] {} kind={:?} size={} sha256={} url={}",
            m.file_name,
            m.kind,
            m.size_bytes,
            &m.sha256[..m.sha256.len().min(12)],
            m.download_url
        );
    }

    // 逐个检查下载地址是否可用（HEAD 请求，跟随重定向）
    let client = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(30))
        .build()
        .unwrap();
    let mut bad = Vec::new();
    for m in &manifest.modules {
        let resp = rt.block_on(async { client.head(&m.download_url).send().await });
        match resp {
            Ok(r) if r.status().is_success() => {
                println!("[ok] {} -> {}", m.file_name, r.status());
            }
            Ok(r) => {
                println!("[bad] {} -> {}", m.file_name, r.status());
                bad.push(format!("{} -> HTTP {}", m.file_name, r.status()));
            }
            Err(e) => {
                println!("[bad] {} -> {e}", m.file_name);
                bad.push(format!("{} -> {}", m.file_name, e));
            }
        }
    }
    assert!(bad.is_empty(), "存在不可下载的模块资源: {bad:?}");
}

#[test]
fn fetch_article_content_from_live_url() {
    let url = match std::env::var("WXMP_TEST_ARTICLE_URL") {
        Ok(u) if !u.trim().is_empty() => u,
        _ => {
            println!("[skip] 未提供 WXMP_TEST_ARTICLE_URL，跳过在线抓取测试");
            return;
        }
    };

    let rt = tokio::runtime::Builder::new_current_thread()
        .enable_all()
        .build()
        .unwrap();
    let art = rt
        .block_on(weixin_mp_tools_lib::core::net_tools::extract_article(&url))
        .expect("在线抓取公众号文章失败");
    println!(
        "[article] title={} account={} time={} chars={}",
        art.title,
        art.account,
        art.publish_time,
        art.content_text.chars().count()
    );
    assert!(!art.content_text.trim().is_empty(), "正文不应为空");
}

#[test]
fn updater_latest_json_is_valid() {
    let rt = tokio::runtime::Builder::new_current_thread()
        .enable_all()
        .build()
        .unwrap();
    let client = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(30))
        .build()
        .unwrap();
    let text = rt
        .block_on(async {
            client
                .get("https://github.com/SorakageMeiou/WeixinMPTools/releases/latest/download/latest.json")
                .send()
                .await?
                .error_for_status()?
                .text()
                .await
        })
        .expect("拉取 latest.json 失败");

    let v: serde_json::Value = serde_json::from_str(&text).expect("latest.json 不是合法 JSON");
    println!("[updater] {text}");
    assert!(v.get("version").is_some(), "缺少 version 字段");
    assert!(v.get("platforms").is_some(), "缺少 platforms 字段");
    let sig = v["platforms"]["windows-x86_64"]["signature"]
        .as_str()
        .unwrap_or("");
    assert!(!sig.is_empty(), "缺少签名");
}
