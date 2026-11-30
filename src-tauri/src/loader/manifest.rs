use crate::error::{AppError, AppResult};
use crate::loader::verify::verify_manifest_signature;
use semver::Version;
use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};

/// 远端可选功能清单默认地址（可替换为自有 CDN 或 GitHub Release）
pub const DEFAULT_MANIFEST_URL: &str =
    "https://raw.githubusercontent.com/SorakageMeiou/WeixinMPTools/main/manifest.json";

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum ModuleKind {
    OnnxModel,
    WasmPlugin,
    OnnxRuntime,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ModuleEntry {
    pub id: String,
    pub name: String,
    pub description: String,
    pub version: String,
    pub min_app_version: String,
    pub kind: ModuleKind,
    pub file_name: String,
    pub size_bytes: u64,
    pub sha256: String,
    pub download_url: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RemoteManifest {
    pub schema_version: u32,
    pub updated_at: String,
    pub signature_hex: String,
    pub modules: Vec<ModuleEntry>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ModuleStatusView {
    pub entry: ModuleEntry,
    pub installed: bool,
    pub compatible: bool,
    pub local_path: Option<String>,
}

pub fn module_storage_path(base_dir: &Path, entry: &ModuleEntry) -> PathBuf {
    let sub = match entry.kind {
        ModuleKind::OnnxModel => "models",
        ModuleKind::WasmPlugin => "plugins",
        ModuleKind::OnnxRuntime => "runtime",
    };
    base_dir.join(sub).join(&entry.file_name)
}

pub fn is_compatible(min_app_version: &str) -> bool {
    let current = Version::parse(env!("CARGO_PKG_VERSION")).ok();
    let required = Version::parse(min_app_version).ok();
    match (current, required) {
        (Some(c), Some(r)) => c >= r,
        _ => true,
    }
}

pub async fn fetch_and_verify_manifest(
    url: Option<&str>,
    strict_signature: bool,
) -> AppResult<RemoteManifest> {
    let target = url.unwrap_or(DEFAULT_MANIFEST_URL);
    let client = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(12))
        .build()
        .map_err(|e| AppError::Network(e.to_string()))?;

    let manifest: RemoteManifest = client
        .get(target)
        .send()
        .await
        .map_err(|e| AppError::Network(e.to_string()))?
        .error_for_status()
        .map_err(|e| AppError::Network(e.to_string()))?
        .json()
        .await
        .map_err(|e| AppError::Network(format!("Manifest JSON 解析失败: {e}")))?;

    if strict_signature {
        let canonical = serde_json::to_vec(&manifest.modules)
            .map_err(|e| AppError::Security(e.to_string()))?;
        verify_manifest_signature(&canonical, &manifest.signature_hex)?;
    }

    Ok(manifest)
}
