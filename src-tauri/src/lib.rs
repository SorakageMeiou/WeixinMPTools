pub mod commands;
pub mod core;
pub mod error;
pub mod loader;

use commands::image_ops::{
    cancel_compress_task, list_images_in_dir, list_images_recursive, run_beautify_card,
    run_compress_batch, run_convert_batch, run_crop_batch, run_crop_save, run_resize_batch,
    run_split_image, run_stitch, run_watermark, AppTaskState,
};
use commands::module_mgr::{
    fetch_remote_manifest, install_optional_module, list_installed_modules, run_ai_matting,
    run_wasm_image_plugin, uninstall_optional_module,
};
use commands::net_ops::{check_article_links, extract_wechat_cover, fetch_article_content};
use std::sync::{atomic::AtomicBool, Arc};

/// 旧版本的标识符为 com.weixinmptools.pro，新版改为 com.weixinmptools.app。
/// 首次启动时把旧数据目录整体搬过来，用户配置与已下载的可选模块不会丢。
fn migrate_legacy_data_dir() {
    fn copy_dir(from: &std::path::Path, to: &std::path::Path) -> std::io::Result<()> {
        std::fs::create_dir_all(to)?;
        for entry in std::fs::read_dir(from)? {
            let entry = entry?;
            let target = to.join(entry.file_name());
            if entry.file_type()?.is_dir() {
                copy_dir(&entry.path(), &target)?;
            } else {
                std::fs::copy(entry.path(), &target)?;
            }
        }
        Ok(())
    }

    for var in ["APPDATA", "LOCALAPPDATA"] {
        let Ok(base) = std::env::var(var) else {
            continue;
        };
        let old = std::path::Path::new(&base).join("com.weixinmptools.pro");
        let new = std::path::Path::new(&base).join("com.weixinmptools.app");
        if old.is_dir() && !new.exists() {
            if std::fs::rename(&old, &new).is_err() {
                let _ = copy_dir(&old, &new);
            }
        }
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    migrate_legacy_data_dir();
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_clipboard_manager::init())
        .plugin(tauri_plugin_store::Builder::default().build())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .manage(AppTaskState {
            cancel_compress: Arc::new(AtomicBool::new(false)),
        })
        .invoke_handler(tauri::generate_handler![
            run_compress_batch,
            cancel_compress_task,
            run_stitch,
            run_convert_batch,
            run_resize_batch,
            run_watermark,
            run_crop_save,
            run_crop_batch,
            run_split_image,
            run_beautify_card,
            list_images_in_dir,
            list_images_recursive,
            extract_wechat_cover,
            fetch_article_content,
            check_article_links,
            fetch_remote_manifest,
            install_optional_module,
            uninstall_optional_module,
            list_installed_modules,
            run_ai_matting,
            run_wasm_image_plugin,
        ])
        .run(tauri::generate_context!())
        .expect("error while running WeixinMP Tools");
}
