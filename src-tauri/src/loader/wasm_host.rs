use crate::error::{AppError, AppResult};
use std::path::Path;
use wasmtime::{Config, Engine, Instance, Module, Store};

/// 在 Wasmtime 强隔离沙箱中运行可选的 .wasm 图像处理插件
/// 插件约定导出 ABI:
/// - `memory`: 线性内存
/// - `alloc(len: i32) -> i32`: 在插件内存分配输入缓冲区
/// - `process_rgba(ptr: i32, width: i32, height: i32) -> i32`: 原地处理 RGBA 像素（返回 0 表示成功）
pub fn run_rgba_wasm_plugin(
    wasm_path: &Path,
    rgba_pixels: &mut [u8],
    width: u32,
    height: u32,
) -> AppResult<()> {
    if !wasm_path.exists() {
        return Err(AppError::ModuleUnavailable(format!(
            "WASM 插件不存在: {}",
            wasm_path.display()
        )));
    }

    let mut cfg = Config::new();
    cfg.consume_fuel(true); // 限制指令执行预算，防止恶意或死循环插件卡死主程序

    let engine = Engine::new(&cfg).map_err(|e| AppError::Sandbox(e.to_string()))?;
    let module = Module::from_file(&engine, wasm_path)
        .map_err(|e| AppError::Sandbox(format!("加载 WASM 模块失败: {e}")))?;

    let mut store = Store::new(&engine, ());
    store
        .set_fuel(500_000_000)
        .map_err(|e| AppError::Sandbox(e.to_string()))?;

    // 不注入任何 WASI 文件系统/网络主机函数，确保零外部权限
    let instance = Instance::new(&mut store, &module, &[])
        .map_err(|e| AppError::Sandbox(format!("实例化 WASM 失败: {e}")))?;

    let memory = instance
        .get_memory(&mut store, "memory")
        .ok_or_else(|| AppError::Sandbox("插件未导出 memory".into()))?;
    let alloc = instance
        .get_typed_func::<i32, i32>(&mut store, "alloc")
        .map_err(|e| AppError::Sandbox(format!("插件缺少 alloc 导出: {e}")))?;
    let process = instance
        .get_typed_func::<(i32, i32, i32), i32>(&mut store, "process_rgba")
        .map_err(|e| AppError::Sandbox(format!("插件缺少 process_rgba 导出: {e}")))?;

    let len = rgba_pixels.len() as i32;
    let ptr = alloc
        .call(&mut store, len)
        .map_err(|e| AppError::Sandbox(e.to_string()))?;

    memory
        .write(&mut store, ptr as usize, rgba_pixels)
        .map_err(|e| AppError::Sandbox(e.to_string()))?;

    let code = process
        .call(&mut store, (ptr, width as i32, height as i32))
        .map_err(|e| AppError::Sandbox(format!("WASM 执行异常或超出 Fuel 预算: {e}")))?;
    if code != 0 {
        return Err(AppError::Sandbox(format!("WASM 插件返回非零错误码: {code}")));
    }

    memory
        .read(&store, ptr as usize, rgba_pixels)
        .map_err(|e| AppError::Sandbox(e.to_string()))?;

    Ok(())
}
