import { useCallback } from "react";
import { useSettingsStore } from "../stores/useSettingsStore";

export type Lang = "zh" | "en";

/**
 * 极简双语方案：在调用处直接给出中英两条文案，按当前语言取其一。
 * 好处是新增文案不用维护字典 key，也不会出现漏译。
 */
export function useLang(): Lang {
  return useSettingsStore((s) => s.language);
}

export function useT() {
  const lang = useLang();
  return useCallback((zh: string, en: string) => (lang === "en" ? en : zh), [lang]);
}

export function usePick() {
  const lang = useLang();
  return useCallback(<T,>(zh: T, en: T): T => (lang === "en" ? en : zh), [lang]);
}
