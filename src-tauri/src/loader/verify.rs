use crate::error::{AppError, AppResult};
use ed25519_dalek::{Signature, Verifier, VerifyingKey};
use sha2::{Digest, Sha256};
use std::fs::File;
use std::io::Read;
use std::path::Path;

/// 发布者 Ed25519 公钥（32 字节 = 64 位十六进制字符串）
/// 发布生产版本前请替换为自己的真实公钥
pub const PUBLISHER_PUBLIC_KEY_HEX: &str =
    "0000000000000000000000000000000000000000000000000000000000000000";

/// 使用内置公钥校验远端 Manifest 的 Ed25519 数字签名
pub fn verify_manifest_signature(payload: &[u8], signature_hex: &str) -> AppResult<()> {
    let pub_bytes = hex::decode(PUBLISHER_PUBLIC_KEY_HEX)
        .map_err(|e| AppError::Security(format!("内置公钥格式无效: {e}")))?;
    let pub_arr: [u8; 32] = pub_bytes
        .try_into()
        .map_err(|_| AppError::Security("内置公钥长度必须为 32 字节".into()))?;
    let verifying_key = VerifyingKey::from_bytes(&pub_arr)
        .map_err(|e| AppError::Security(format!("构造验证公钥失败: {e}")))?;

    let sig_bytes = hex::decode(signature_hex)
        .map_err(|e| AppError::Security(format!("签名十六进制解码失败: {e}")))?;
    let sig_arr: [u8; 64] = sig_bytes
        .try_into()
        .map_err(|_| AppError::Security("Ed25519 签名长度必须为 64 字节".into()))?;
    let signature = Signature::from_bytes(&sig_arr);

    verifying_key
        .verify(payload, &signature)
        .map_err(|_| AppError::Security("Manifest Ed25519 签名验证未通过，已拒绝加载".into()))
}

/// 流式计算本地文件 SHA-256 并与期望哈希比对
pub fn verify_file_sha256(path: &Path, expected_hex: &str) -> AppResult<()> {
    let mut file = File::open(path)?;
    let mut hasher = Sha256::new();
    let mut buffer = [0u8; 65536];

    loop {
        let n = file.read(&mut buffer)?;
        if n == 0 {
            break;
        }
        hasher.update(&buffer[..n]);
    }

    let actual = hex::encode(hasher.finalize());
    if !actual.eq_ignore_ascii_case(expected_hex.trim()) {
        return Err(AppError::Security(format!(
            "SHA-256 校验不匹配: 期望 {}, 实际 {}",
            expected_hex, actual
        )));
    }
    Ok(())
}
