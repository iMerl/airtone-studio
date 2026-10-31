import i18n from "i18next";
import { initReactI18next } from "react-i18next";
import LanguageDetector from "i18next-browser-languagedetector";

import zh_common from "./locales/zh/common.json";
import zh_nav from "./locales/zh/nav.json";
import zh_dashboard from "./locales/zh/dashboard.json";
import zh_mastering from "./locales/zh/mastering.json";
import zh_aerotone from "./locales/zh/aerotone.json";
import zh_stem from "./locales/zh/stem.json";
import zh_lyrics from "./locales/zh/lyrics.json";
import zh_activation from "./locales/zh/activation.json";
import zh_settings from "./locales/zh/settings.json";
import zh_tasks from "./locales/zh/tasks.json";
import zh_distribution from "./locales/zh/distribution.json";
import zh_eula from "./locales/zh/eula.json";
import zh_presets from "./locales/zh/presets.json";
import zh_update from "./locales/zh/update.json";
import zh_forensics from "./locales/zh/forensics.json";

import en_common from "./locales/en/common.json";
import en_nav from "./locales/en/nav.json";
import en_dashboard from "./locales/en/dashboard.json";
import en_mastering from "./locales/en/mastering.json";
import en_aerotone from "./locales/en/aerotone.json";
import en_stem from "./locales/en/stem.json";
import en_lyrics from "./locales/en/lyrics.json";
import en_activation from "./locales/en/activation.json";
import en_settings from "./locales/en/settings.json";
import en_tasks from "./locales/en/tasks.json";
import en_distribution from "./locales/en/distribution.json";
import en_eula from "./locales/en/eula.json";
import en_presets from "./locales/en/presets.json";
import en_update from "./locales/en/update.json";
import en_forensics from "./locales/en/forensics.json";

import ja_common from "./locales/ja/common.json";
import ja_nav from "./locales/ja/nav.json";
import ja_dashboard from "./locales/ja/dashboard.json";
import ja_mastering from "./locales/ja/mastering.json";
import ja_aerotone from "./locales/ja/aerotone.json";
import ja_stem from "./locales/ja/stem.json";
import ja_lyrics from "./locales/ja/lyrics.json";
import ja_activation from "./locales/ja/activation.json";
import ja_settings from "./locales/ja/settings.json";
import ja_tasks from "./locales/ja/tasks.json";
import ja_distribution from "./locales/ja/distribution.json";
import ja_eula from "./locales/ja/eula.json";
import ja_presets from "./locales/ja/presets.json";
import ja_update from "./locales/ja/update.json";
import ja_forensics from "./locales/ja/forensics.json";

export type UiLanguage = "zh" | "en" | "ja";
export const UI_LANGUAGES: readonly UiLanguage[] = ["zh", "en", "ja"] as const;
export const DEFAULT_LANGUAGE: UiLanguage = "zh";

export interface ZhResourcesShape {
  common: typeof zh_common;
  nav: typeof zh_nav;
  dashboard: typeof zh_dashboard;
  mastering: typeof zh_mastering;
  aerotone: typeof zh_aerotone;
  stem: typeof zh_stem;
  lyrics: typeof zh_lyrics;
  activation: typeof zh_activation;
  settings: typeof zh_settings;
  tasks: typeof zh_tasks;
  distribution: typeof zh_distribution;
  eula: typeof zh_eula;
  presets: typeof zh_presets;
  update: typeof zh_update;
  forensics: typeof zh_forensics;
}

export type I18nNamespace = keyof ZhResourcesShape;

declare module "i18next" {
  interface CustomTypeOptions {
    defaultNS: "common";
    nsSeparator: ":";
    keySeparator: ".";
    returnNull: false;
    resources: ZhResourcesShape;
  }
}

type NsBundle = { [NS in I18nNamespace]: ZhResourcesShape[NS] };
type LnBundle = { [L in UiLanguage]: NsBundle };

const resources: LnBundle = {
  zh: {
    common: zh_common as any,
    nav: zh_nav as any,
    dashboard: zh_dashboard as any,
    mastering: zh_mastering as any,
    aerotone: zh_aerotone as any,
    stem: zh_stem as any,
    lyrics: zh_lyrics as any,
    activation: zh_activation as any,
    settings: zh_settings as any,
    tasks: zh_tasks as any,
    distribution: zh_distribution as any,
    eula: zh_eula as any,
    presets: zh_presets as any,
    update: zh_update as any,
    forensics: zh_forensics as any,
  },
  en: {
    common: en_common as any,
    nav: en_nav as any,
    dashboard: en_dashboard as any,
    mastering: en_mastering as any,
    aerotone: en_aerotone as any,
    stem: en_stem as any,
    lyrics: en_lyrics as any,
    activation: en_activation as any,
    settings: en_settings as any,
    tasks: en_tasks as any,
    distribution: en_distribution as any,
    eula: en_eula as any,
    presets: en_presets as any,
    update: en_update as any,
    forensics: en_forensics as any,
  },
  ja: {
    common: ja_common as any,
    nav: ja_nav as any,
    dashboard: ja_dashboard as any,
    mastering: ja_mastering as any,
    aerotone: ja_aerotone as any,
    stem: ja_stem as any,
    lyrics: ja_lyrics as any,
    activation: ja_activation as any,
    settings: ja_settings as any,
    tasks: ja_tasks as any,
    distribution: ja_distribution as any,
    eula: ja_eula as any,
    presets: ja_presets as any,
    update: ja_update as any,
    forensics: ja_forensics as any,
  },
};

const NAMESPACES: readonly I18nNamespace[] = [
  "common", "nav", "dashboard", "mastering", "aerotone", "stem", "lyrics",
  "activation", "settings", "tasks", "distribution", "eula", "presets", "update", "forensics",
] as const;

export function loadBundleLanguage(_lang: UiLanguage): Promise<void> {
  return Promise.resolve();
}

void i18n
  .use(LanguageDetector)
  .use(initReactI18next)
  .init({
    resources: resources as any,
    ns: [...NAMESPACES],
    defaultNS: "common",
    nsSeparator: ":",
    keySeparator: ".",
    fallbackLng: {
      "zh-CN": ["zh"],
      "zh-TW": ["zh"],
      "zh-Hans": ["zh"],
      "en-US": ["en"],
      "en-GB": ["en"],
      "ja-JP": ["ja"],
      default: [DEFAULT_LANGUAGE, "en"],
    },
    supportedLngs: [...UI_LANGUAGES],
    nonExplicitSupportedLngs: false,
    detection: {
      order: ["localStorage", "navigator", "htmlTag"],
      lookupLocalStorage: "airtone.ui.language",
      caches: [],
    },
    interpolation: {
      escapeValue: false,
      prefix: "{",
      suffix: "}",
    },
    returnNull: false,
    returnEmptyString: true,
    react: {
      bindI18n: "languageChanged loaded",
      useSuspense: false,
    },
    initImmediate: false,
    debug: false,
  });

export { i18n };
export default i18n;
