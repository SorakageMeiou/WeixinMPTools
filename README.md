# WeixinMP Tools Pro

公众号内容工具集 · 桌面版（Tauri v2 + React），当前版本 **2.0.0**。

## 下载

见 [Releases](https://github.com/SorakageMeiou/WeixinMPTools/releases/latest)：
- `WeixinMP-Tools-Pro_2.0.0_x64-setup.exe` — 安装版（支持自动更新）
- 免安装单文件版随 Release 提供

## 功能

图片压缩 / 格式转换 / 长图拼接 / 长图切图 / 加水印 / 裁剪 / 分割 / 卡片生成 / 封面提取 / 链接检测 / 图片美化 / 原创度检测 / AI 智能抠图。

## 可选模块（AI 智能抠图）

AI 抠图依赖两个可选模块，首次使用前在应用内「模块中心」刷新并安装即可（无需重装程序）：

| 模块 | 文件 | 来源 |
| --- | --- | --- |
| AI 运行时 | `onnxruntime.dll` | [runtime-1.31](https://github.com/SorakageMeiou/WeixinMPTools/releases/tag/runtime-1.31) |
| 抠图模型 | `u2netp.onnx` | [models-v1](https://github.com/SorakageMeiou/WeixinMPTools/releases/tag/models-v1) |

模块索引地址（仓库根目录）：[manifest.json](manifest.json)

## 自动更新

应用从 `releases/latest/download/latest.json` 检查更新，安装包使用 minisign 签名校验，签名公钥内置于应用。

## 历史版本

v1.x 及更早的 Python 版本（含源码、安装脚本、网页版）已归档至 [history/](history/)。
