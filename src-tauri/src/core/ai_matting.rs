use crate::core::stitch::resize_lanczos3;
use crate::error::{AppError, AppResult};
use image::{GrayImage, Luma, RgbaImage};
use ort::session::{builder::GraphOptimizationLevel, Session};
use ort::value::Tensor;
use std::ffi::CStr;
use std::path::{Path, PathBuf};

/// ort 2.0.0-rc.15 绑定的是 ONNX Runtime 1.31 的 C API
const REQUIRED_ORT_MINOR: u32 = 31;

#[repr(C)]
struct OrtApiBase {
    get_api: unsafe extern "C" fn(u32) -> *const core::ffi::c_void,
    get_version_string: unsafe extern "C" fn() -> *const core::ffi::c_char,
}

/// 决定本次推理使用哪个 onnxruntime.dll：优先用「扩展模块」下载的副本，
/// 其次回退到可执行文件同目录（安装包内置时的位置）
fn resolve_runtime_dll(runtime_dll: Option<&Path>) -> AppResult<PathBuf> {
    let candidate = match runtime_dll {
        Some(p) => p.to_path_buf(),
        None => std::env::current_exe()
            .ok()
            .and_then(|p| p.parent().map(|dir| dir.join("onnxruntime.dll")))
            .unwrap_or_default(),
    };
    if candidate.as_os_str().is_empty() || !candidate.exists() {
        return Err(AppError::ModuleUnavailable(
            "AI 运行时（onnxruntime.dll）尚未安装，请先在「扩展模块」下载 ONNX Runtime 运行时".into(),
        ));
    }
    Ok(candidate)
}

/// 预先探测运行时版本：版本不满足时 ort 内部会 panic，而 release 构建是
/// panic=abort，会直接杀掉整个进程，所以必须在进入 ort 之前拦下来
fn probe_runtime_version(dll: &Path) -> AppResult<()> {
    unsafe {
        let lib = libloading::Library::new(dll)
            .map_err(|e| AppError::Sandbox(format!("加载 ONNX Runtime 失败: {e}")))?;
        let getter: libloading::Symbol<unsafe extern "C" fn() -> *const OrtApiBase> = lib
            .get(b"OrtGetApiBase")
            .map_err(|e| AppError::Sandbox(format!("ONNX Runtime 缺少 OrtGetApiBase 导出: {e}")))?;
        let base = getter();
        if base.is_null() {
            return Err(AppError::Sandbox(
                "ONNX Runtime 初始化失败：OrtGetApiBase 返回空指针".into(),
            ));
        }
        let version_ptr = ((*base).get_version_string)();
        if version_ptr.is_null() {
            return Err(AppError::Sandbox(
                "ONNX Runtime 初始化失败：无法读取版本号".into(),
            ));
        }
        let version = CStr::from_ptr(version_ptr).to_string_lossy().into_owned();
        let minor = version
            .split('.')
            .nth(1)
            .and_then(|s| s.parse::<u32>().ok())
            .unwrap_or(0);
        if minor < REQUIRED_ORT_MINOR {
            return Err(AppError::ModuleUnavailable(format!(
                "ONNX Runtime 版本过低（当前 {version}，需要 1.{REQUIRED_ORT_MINOR}+），请在「扩展模块」重新下载运行时"
            )));
        }
    }
    Ok(())
}

/// 使用已按需下载并验签的 U2Net/U2NetP ONNX 模型在本地离线执行 AI 抠图
pub fn run_u2net_matting(
    model_path: &Path,
    runtime_dll: Option<&Path>,
    input_path: &Path,
    output_path: &Path,
) -> AppResult<String> {
    if !model_path.exists() {
        return Err(AppError::ModuleUnavailable(
            "AI 抠图模型尚未下载，请先在「扩展模块」下载 u2netp.onnx".into(),
        ));
    }

    let runtime = resolve_runtime_dll(runtime_dll)?;
    probe_runtime_version(&runtime)?;

    // 让 ort 的 load-dynamic 从模块目录加载运行时，而不是依赖系统 PATH
    if std::env::var_os("ORT_DYLIB_PATH").is_none() {
        std::env::set_var("ORT_DYLIB_PATH", &runtime);
    }

    let orig = image::open(input_path)
        .map_err(|e| AppError::Image(e.to_string()))?
        .to_rgba8();
    let (orig_w, orig_h) = orig.dimensions();

    let resized = resize_lanczos3(orig.clone(), 320, 320).map_err(AppError::Image)?;
    let mut input_data = vec![0.0f32; 3 * 320 * 320];
    let mean = [0.485f32, 0.456, 0.406];
    let std = [0.229f32, 0.224, 0.225];

    for y in 0..320usize {
        for x in 0..320usize {
            let px = resized.get_pixel(x as u32, y as u32);
            let idx = y * 320 + x;
            input_data[idx] = (px[0] as f32 / 255.0 - mean[0]) / std[0];
            input_data[320 * 320 + idx] = (px[1] as f32 / 255.0 - mean[1]) / std[1];
            input_data[2 * 320 * 320 + idx] = (px[2] as f32 / 255.0 - mean[2]) / std[2];
        }
    }

    let env = ort::init()
        .build()
        .map_err(|e| AppError::Sandbox(format!("初始化 ONNX 环境失败: {e}")))?;

    let mut session = Session::builder(&env)
        .map_err(|e| AppError::Sandbox(format!("初始化 ONNX Runtime 失败: {e}")))?
        .with_optimization_level(GraphOptimizationLevel::Level3)
        .map_err(|e| AppError::Sandbox(e.to_string()))?
        .with_intra_threads(4)
        .map_err(|e| AppError::Sandbox(e.to_string()))?
        .commit_from_file(model_path)
        .map_err(|e| AppError::Sandbox(format!("加载 ONNX 模型失败: {e}")))?;

    let input_tensor = Tensor::from_array(([1usize, 3, 320, 320], input_data))
        .map_err(|e| AppError::Sandbox(e.to_string()))?;

    let outputs = session
        .run(ort::inputs![input_tensor])
        .map_err(|e| AppError::Sandbox(format!("模型推理失败: {e}")))?;

    let (_, mask_slice) = outputs[0]
        .try_extract_tensor::<f32>()
        .map_err(|e| AppError::Sandbox(format!("解析输出掩码失败: {e}")))?;

    let mut min_v = f32::INFINITY;
    let mut max_v = f32::NEG_INFINITY;
    for &v in mask_slice.iter().take(320 * 320) {
        if v < min_v {
            min_v = v;
        }
        if v > max_v {
            max_v = v;
        }
    }
    let range = (max_v - min_v).max(1e-6);

    let mut mask_rgba = RgbaImage::new(320, 320);
    for y in 0..320u32 {
        for x in 0..320u32 {
            let v = mask_slice[(y * 320 + x) as usize];
            let norm = (((v - min_v) / range).clamp(0.0, 1.0) * 255.0).round() as u8;
            mask_rgba.put_pixel(x, y, image::Rgba([norm, norm, norm, 255]));
        }
    }

    let full_mask_rgba = resize_lanczos3(mask_rgba, orig_w, orig_h).map_err(AppError::Image)?;
    let mut alpha_mask = GrayImage::new(orig_w, orig_h);
    for (x, y, px) in full_mask_rgba.enumerate_pixels() {
        alpha_mask.put_pixel(x, y, Luma([px[0]]));
    }

    let mut result = orig;
    for (x, y, px) in result.enumerate_pixels_mut() {
        let m = alpha_mask.get_pixel(x, y)[0];
        px[3] = ((px[3] as u16 * m as u16) / 255) as u8;
    }

    result
        .save(output_path)
        .map_err(|e| AppError::Image(e.to_string()))?;

    Ok(output_path.to_string_lossy().into_owned())
}
