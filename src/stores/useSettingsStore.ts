import { create } from "zustand";
import { load, Store } from "@tauri-apps/plugin-store";

export type ThemeMode = "system" | "light" | "dark";
export type StitchWidthSetting = "max" | "min" | "custom";
export type StitchAlignSetting = "center" | "left" | "right";
export type StitchBgSetting = "white" | "black" | "transparent";
export type Lang = "zh" | "en";

export interface AppSettings {
  theme: ThemeMode;
  language: Lang;
  uiScaling: number;
  watermarkText: string;
  watermarkSize: number;
  watermarkOpacity: number;
  compressQuality: number;
  compressPngStrategy: "auto" | "keep";
  compressIncludeSubdirs: boolean;
  convertQuality: number;
  stitchWidth: StitchWidthSetting;
  stitchCustomWidth: number;
  stitchAlign: StitchAlignSetting;
  stitchBg: StitchBgSetting;
  stitchFormat: "png" | "jpg";
  stitchSpacing: number;
  manifestUrl: string;
  strictSignature: boolean;
}

const DEFAULT_SETTINGS: AppSettings = {
  theme: "system",
  language: "zh",
  uiScaling: 1.0,
  watermarkText: "@我的公众号",
  watermarkSize: 36,
  watermarkOpacity: 0.5,
  compressQuality: 85,
  compressPngStrategy: "keep",
  compressIncludeSubdirs: false,
  convertQuality: 90,
  stitchWidth: "max",
  stitchCustomWidth: 1080,
  stitchAlign: "center",
  stitchBg: "white",
  stitchFormat: "png",
  stitchSpacing: 0,
  manifestUrl:
    "https://raw.githubusercontent.com/SorakageMeiou/WeixinMPTools/main/manifest.json",
  strictSignature: false,
};

interface SettingsState extends AppSettings {
  hydrated: boolean;
  init: () => Promise<void>;
  update: <K extends keyof AppSettings>(key: K, value: AppSettings[K]) => Promise<void>;
}

let storeInstance: Store | null = null;

async function getStore(): Promise<Store> {
  if (!storeInstance) {
    storeInstance = await load("weixin_mp_tools_v4_settings.json", {
      autoSave: true,
    });
  }
  return storeInstance;
}

export function applyThemeToDom(theme: ThemeMode) {
  const root = document.documentElement;
  const prefersDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
  const isDark = theme === "dark" || (theme === "system" && prefersDark);
  root.classList.toggle("dark", isDark);
}

export function applyScalingToDom(scale: number) {
  document.documentElement.style.fontSize = `${Math.round(scale * 16)}px`;
}

export const useSettingsStore = create<SettingsState>((set) => ({
  ...DEFAULT_SETTINGS,
  hydrated: false,

  init: async () => {
    try {
      const store = await getStore();
      const loaded: Partial<AppSettings> = {};
      for (const key of Object.keys(DEFAULT_SETTINGS) as (keyof AppSettings)[]) {
        const val = await store.get<AppSettings[typeof key]>(key);
        if (val !== null && val !== undefined) {
          (loaded as Record<string, unknown>)[key] = val;
        }
      }
      const merged = { ...DEFAULT_SETTINGS, ...loaded };
      applyThemeToDom(merged.theme);
      applyScalingToDom(merged.uiScaling);
      set({ ...merged, hydrated: true });
    } catch {
      applyThemeToDom(DEFAULT_SETTINGS.theme);
      applyScalingToDom(DEFAULT_SETTINGS.uiScaling);
      set({ hydrated: true });
    }
  },

  update: async (key, value) => {
    set({ [key]: value } as Partial<SettingsState>);
    if (key === "theme") applyThemeToDom(value as ThemeMode);
    if (key === "uiScaling") applyScalingToDom(value as number);
    try {
      const store = await getStore();
      await store.set(key, value);
      await store.save();
    } catch {
      // 忽略纯浏览器预览时的 store 异常
    }
  },
}));
