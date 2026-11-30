use serde::Serialize;
use thiserror::Error;

#[derive(Debug, Error)]
pub enum AppError {
    #[error("IO 错误: {0}")]
    Io(#[from] std::io::Error),
    #[error("图像处理错误: {0}")]
    Image(String),
    #[error("网络请求错误: {0}")]
    Network(String),
    #[error("安全校验失败: {0}")]
    Security(String),
    #[error("模块未安装或不可用: {0}")]
    ModuleUnavailable(String),
    #[error("参数无效: {0}")]
    InvalidInput(String),
    #[error("沙箱执行错误: {0}")]
    Sandbox(String),
}

impl Serialize for AppError {
    fn serialize<S>(&self, serializer: S) -> Result<S::Ok, S::Error>
    where
        S: serde::Serializer,
    {
        serializer.serialize_str(&self.to_string())
    }
}

pub type AppResult<T> = Result<T, AppError>;
