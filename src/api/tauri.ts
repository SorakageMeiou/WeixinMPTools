import { Channel, invoke } from "@tauri-apps/api/core";

export interface CropRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface CompressConfig {
  quality: number;
  maxMb: number;
  format: "Original" | "Jpg" | "WebP";
  stripExif: boolean;
  keepHd1080: boolean;
}

export interface CompressProgress {
  completed: number;
  total: number;
  currentFile: string;
  ok: boolean;
  error?: string | null;
}

export interface CompressSummary {
  succeeded: number;
  failed: number;
  cancelled: boolean;
  totalInputBytes: number;
  totalOutputBytes: number;
  lastOutputDir?: string | null;
}

export interface StitchInput {
  topPath: string;
  topCrop?: CropRect | null;
  botPath: string;
  botCrop?: CropRect | null;
  widthMode: "max" | "min";
  spacing: number;
  outputPath: string;
}

export interface StitchResult {
  width: number;
  height: number;
  lowWidthWarning: boolean;
  outputPath: string;
}

export interface BatchResult {
  succeeded: number;
  failed: number;
  outputDir?: string | null;
}

export interface ResizeRequest {
  dir: string;
  mode: "pct" | "fixed" | "max" | "min";
  value1: number;
  value2?: number | null;
}

export type WatermarkPosition =
  | "center"
  | "top-left"
  | "top-right"
  | "bottom-left"
  | "bottom-right"
  | "tile";

export interface WatermarkRequest {
  inputPath: string;
  outputPath: string;
  text: string;
  fontSize: number;
  opacity: number;
  position: WatermarkPosition;
  color: string;
  fontPath?: string | null;
}

export interface SplitImageRequest {
  inputPath: string;
  mode: "height" | "count";
  value: number;
  format: "png" | "jpg";
}

export interface SplitImageResult {
  count: number;
  outputDir: string;
  files: string[];
}

export interface BeautifyCardRequest {
  inputPath: string;
  outputPath: string;
  padding: number;
  borderRadius: number;
  bgStart: string;
  bgEnd: string;
  shadowAlpha: number;
}

export interface CoverExtractResult {
  coverUrl: string;
  savedPath: string;
}

export interface LinkCheckItem {
  url: string;
  status?: number | null;
  ok: boolean;
  error?: string | null;
}

export interface ModuleEntry {
  id: string;
  name: string;
  description: string;
  version: string;
  minAppVersion: string;
  kind: "onnx_model" | "wasm_plugin" | "onnx_runtime";
  fileName: string;
  sizeBytes: number;
  sha256: string;
  downloadUrl: string;
}

export interface ModuleStatusView {
  entry: ModuleEntry;
  installed: boolean;
  compatible: boolean;
  localPath?: string | null;
}

export interface DownloadProgress {
  moduleId: string;
  downloadedBytes: number;
  totalBytes: number;
  stage: "downloading" | "verifying" | "done";
}

export async function runCompressBatch(
  files: string[],
  config: CompressConfig,
  onProgress: (p: CompressProgress) => void
): Promise<CompressSummary> {
  const ch = new Channel<CompressProgress>();
  ch.onmessage = onProgress;
  return invoke<CompressSummary>("run_compress_batch", {
    files,
    config,
    onProgress: ch,
  });
}

export async function cancelCompressTask(): Promise<void> {
  return invoke("cancel_compress_task");
}

export async function runStitch(input: StitchInput): Promise<StitchResult> {
  return invoke<StitchResult>("run_stitch", { input });
}

export async function runConvertBatch(
  files: string[],
  targetExt: string
): Promise<BatchResult> {
  return invoke<BatchResult>("run_convert_batch", { files, targetExt });
}

export async function runResizeBatch(
  request: ResizeRequest
): Promise<BatchResult> {
  return invoke<BatchResult>("run_resize_batch", { request });
}

export async function runWatermark(request: WatermarkRequest): Promise<string> {
  return invoke<string>("run_watermark", { request });
}

export async function runCropSave(
  inputPath: string,
  crop: CropRect,
  outputPath: string
): Promise<string> {
  return invoke<string>("run_crop_save", { inputPath, crop, outputPath });
}

export async function runSplitImage(
  request: SplitImageRequest
): Promise<SplitImageResult> {
  return invoke<SplitImageResult>("run_split_image", { request });
}

export async function runBeautifyCard(
  request: BeautifyCardRequest
): Promise<string> {
  return invoke<string>("run_beautify_card", { request });
}

export async function listImagesInDir(dir: string): Promise<string[]> {
  return invoke<string[]>("list_images_in_dir", { dir });
}

export async function extractWechatCover(
  articleUrl: string,
  saveDir?: string
): Promise<CoverExtractResult> {
  return invoke<CoverExtractResult>("extract_wechat_cover", {
    articleUrl,
    saveDir,
  });
}

export async function checkArticleLinks(text: string): Promise<LinkCheckItem[]> {
  return invoke<LinkCheckItem[]>("check_article_links", { text });
}

export async function fetchRemoteManifest(
  manifestUrl?: string,
  strictSignature = false
): Promise<ModuleStatusView[]> {
  return invoke<ModuleStatusView[]>("fetch_remote_manifest", {
    manifestUrl,
    strictSignature,
  });
}

export async function installOptionalModule(
  entry: ModuleEntry,
  onProgress: (p: DownloadProgress) => void
): Promise<string> {
  const ch = new Channel<DownloadProgress>();
  ch.onmessage = onProgress;
  return invoke<string>("install_optional_module", { entry, onProgress: ch });
}

export async function uninstallOptionalModule(entry: ModuleEntry): Promise<void> {
  return invoke("uninstall_optional_module", { entry });
}

export async function listInstalledModules(): Promise<string[]> {
  return invoke<string[]>("list_installed_modules");
}

export async function runAiMatting(
  inputPath: string,
  modelFileName?: string
): Promise<string> {
  return invoke<string>("run_ai_matting", { inputPath, modelFileName });
}
