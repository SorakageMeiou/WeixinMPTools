use crate::core::ai_matting::run_u2net_matting;
use crate::error::{AppError, AppResult};
use crate::loader::downloader::{download_and_install_module, DownloadProgress};
use crate::loader::manifest::{
    fetch_and_verify_manifest, is_compatible, module_storage_path, ModuleEntry, ModuleStatusView,
};
use crate::loader::wasm_host::run_rgba_wasm_plugin;
use std::path::{Path, PathBuf};
use tauri::{ipc::Channel, AppHandle, Manager};

fn modules_root_dir(app: &AppHandle) -> AppResult<PathBuf> {
    let base = app
        .path()
        .app_data_dir()
        .map_err(|e| AppError::Io(std::io::Error::new(std::io::ErrorKind::Other, e.to_string())))?;
    Ok(base.join("optional_modules"))
}

#[tauri::command]
pub async fn fetch_remote_manifest(
    app: AppHandle,
    manifest_url: Option<String>,
    strict_signature: Option<bool>,
) -> AppResult<Vec<ModuleStatusView>> {
    let root = modules_root_dir(&app)?;
    let manifest =
        fetch_and_verify_manifest(manifest_url.as_deref(), strict_signature.unwrap_or(false))
            .await?;

    let views = manifest
        .modules
        .into_iter()
        .map(|entry| {
            let path = module_storage_path(&root, &entry);
            let installed = path.exists();
            let compatible = is_compatible(&entry.min_app_version);
            ModuleStatusView {
                entry,
                installed,
                compatible,
                local_path: if installed {
                    Some(path.to_string_lossy().into_owned())
                } else {
                    None
                },
            }
        })
        .collect();

    Ok(views)
}

#[tauri::command]
pub async fn install_optional_module(
    app: AppHandle,
    entry: ModuleEntry,
    on_progress: Channel<DownloadProgress>,
) -> AppResult<String> {
    let root = modules_root_dir(&app)?;
    let saved = download_and_install_module(&root, &entry, move |prog| {
        let _ = on_progress.send(prog);
    })
    .await?;
    Ok(saved.to_string_lossy().into_owned())
}

#[tauri::command]
pub async fn uninstall_optional_module(app: AppHandle, entry: ModuleEntry) -> AppResult<()> {
    let root = modules_root_dir(&app)?;
    let path = module_storage_path(&root, &entry);
    if path.exists() {
        tokio::fs::remove_file(path).await?;
    }
    Ok(())
}

#[tauri::command]
pub fn list_installed_modules(app: AppHandle) -> AppResult<Vec<String>> {
    let root = modules_root_dir(&app)?;
    let mut installed = Vec::new();
    for sub in ["models", "plugins", "runtime"] {
        let dir = root.join(sub);
        if let Ok(entries) = std::fs::read_dir(dir) {
            for e in entries.flatten() {
                if e.path().is_file() {
                    if let Some(name) = e.file_name().to_str() {
                        installed.push(name.to_string());
                    }
                }
            }
        }
    }
    Ok(installed)
}

#[tauri::command]
pub async fn run_ai_matting(
    app: AppHandle,
    input_path: String,
    model_file_name: Option<String>,
) -> AppResult<String> {
    let root = modules_root_dir(&app)?;
    let model_name = model_file_name.unwrap_or_else(|| "u2netp.onnx".to_string());
    let model_path = root.join("models").join(model_name);
    let runtime_path = root.join("runtime").join("onnxruntime.dll");
    let runtime_dll = if runtime_path.exists() {
        Some(runtime_path)
    } else {
        None
    };

    let in_path = PathBuf::from(&input_path);
    let stem = in_path
        .file_stem()
        .and_then(|s| s.to_str())
        .unwrap_or("output");
    let out_path = in_path
        .parent()
        .unwrap_or_else(|| Path::new("."))
        .join(format!("{stem}_nobg.png"));

    tokio::task::spawn_blocking(move || {
        run_u2net_matting(&model_path, runtime_dll.as_deref(), &in_path, &out_path)
    })
    .await
    .map_err(|e| AppError::Sandbox(e.to_string()))?
}

#[tauri::command]
pub async fn run_wasm_image_plugin(
    app: AppHandle,
    plugin_file_name: String,
    input_path: String,
    output_path: String,
) -> AppResult<String> {
    let root = modules_root_dir(&app)?;
    let wasm_path = root.join("plugins").join(plugin_file_name);

    tokio::task::spawn_blocking(move || {
        let mut rgba = image::open(Path::new(&input_path))
            .map_err(|e| AppError::Image(e.to_string()))?
            .to_rgba8();
        let (w, h) = rgba.dimensions();
        run_rgba_wasm_plugin(&wasm_path, rgba.as_mut(), w, h)?;
        rgba.save(Path::new(&output_path))
            .map_err(|e| AppError::Image(e.to_string()))?;
        Ok(output_path)
    })
    .await
    .map_err(|e| AppError::Sandbox(e.to_string()))?
}
