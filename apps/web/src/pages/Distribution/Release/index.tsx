import React from "react";
import { useTranslation } from "react-i18next";
import { Globe2, Rocket, Info, CheckCircle2 } from "lucide-react";

interface DspGroup {
  region_zh: string;
  region_en: string;
  platforms: string[];
}

const DSP_GROUPS: DspGroup[] = [
  {
    region_zh: "全球流媒体旗舰",
    region_en: "GLOBAL STREAMING",
    platforms: [
      "Spotify", "Apple Music", "iTunes", "Amazon Music", "Amazon Prime",
      "Amazon Unlimited", "YouTube Music", "YouTube Premium", "YouTube Art",
      "Deezer", "Tidal", "Pandora", "SoundCloud", "iHeart Radio",
      "iHeart Radio All Access", "iHeart Radio All Access Plus", "Shazam",
      "7digital", "Napster", "eMusic", "Qobuz", "SoundHound", "Audible",
      "Beatport", "Beatport Link", "Beatsource", "Mixcloud", "Audiomack",
      "Peloton", "Lickd", "YouTube Shorts",
    ],
  },
  {
    region_zh: "中国大陆",
    region_en: "CHINA MAINLAND",
    platforms: [
      "QQ Music (腾讯)", "Netease (网易云音乐)", "Kugou (酷狗音乐)",
      "Kuwo (酷我音乐)", "Kanjian (看见音乐)", "Douyin (抖音)",
      "Kuaishou (快手)", "Xiaomi (小米音乐)", "Taobao (淘宝)",
      "Mi TV (小米电视)", "Shareit (茄子快传)", "Ultimate China", "TrackDrip",
    ],
  },
  {
    region_zh: "日本与韩国",
    region_en: "JAPAN & KOREA",
    platforms: [
      "Melon", "Genie Music", "Bugs", "Flo", "Kakao / MelOn",
      "Naver Music / Vibe", "Dreamus Company", "Line Music", "KKBox", "AWA",
      "Mora Qualitas", "YGPlus", "HMV", "UTAPASS", "J:COM", "Fizy",
    ],
  },
  {
    region_zh: "东南亚与南亚",
    region_en: "SE ASIA & INDIA",
    platforms: [
      "JioSaavn", "Gaana", "Hungama", "Wynk Music", "JOOX",
      "Nepal Telecom", "THT Nepal", "Jumamo", "Jaxsta", "Sanook",
    ],
  },
  {
    region_zh: "中东与非洲",
    region_en: "MENA & AFRICA",
    platforms: [
      "Anghami", "BoomPlay Music", "MTN", "Mobitel", "Etisalat", "Telenor",
      "Dialog", "Dhiraagu", "Airtel", "BSNL", "Ncell", "Ncell Telecom",
      "Idea", "Idea Movies & TV", "Airtel TV", "MTNL", "Simfy Africa",
      "Ooredoo", "Vodafone", "MX Player", "Millward Brown", "Boom",
      "WhatPeoplePlay", "Roshan", "Spectranet", "Microscan", "ACT", "SLT",
      "Digicell",
    ],
  },
  {
    region_zh: "欧洲与独联体",
    region_en: "EUROPE & CIS",
    platforms: [
      "Yandex Music", "Vkontakte (VK)", "Odnoklassniki", "Rakuten",
      "HighResAudio", "Primephonic", "XITE", "GrooveFox", "Slacker",
      "YouSee Musik", "TIM Music", "Orange", "Velcom Xplore Music",
      "A1 Xplore Music", "VIP Xplore Music", "Hutch", "Bleep", "Hardstyle.com",
      "Global Radio", "Aldi Life", "Hofer Life", "United Media Agency",
      "Oculus", "MicDrop",
    ],
  },
  {
    region_zh: "拉丁美洲",
    region_en: "LATIN AMERICA",
    platforms: [
      "Claro música", "iMusica", "Bitel Musica", "Brisamusic",
      "d'music (Digicel)", "Altice Music (ex-Orange Music)",
      "Movistar Music (Telefónica)", "Música VIVA", "Kölbi Música",
      "Lola Music (Virgin Mobile Colombia)", "Kuack Media Group", "Tigo Music",
    ],
  },
  {
    region_zh: "社交短视频与 UGC",
    region_en: "SOCIAL & UGC",
    platforms: [
      "TikTok", "ByteDance", "Resso", "Facebook", "Instagram", "WhatsApp",
      "Facebook Audio Library", "Facebook Fingerprinting", "Boomerang",
      "Lasso", "IGTV", "SparkAR", "Twitch", "YouTube Content ID",
      "SoundCloud Content ID",
    ],
  },
  {
    region_zh: "版权指纹与监测",
    region_en: "FINGERPRINT & RIGHTS",
    platforms: [
      "Audible Magic", "BMAT", "Gracenote", "SoundMouse", "BPI Anti Piracy",
      "ClickNClear", "RightsHub", "TDCPlay", "Music is Vivid",
      "Charts Registration", "ACR Cloud", "SoundExchange",
    ],
  },
  {
    region_zh: "公播 / 航空 / 商业渠道",
    region_en: "COMMERCIAL & IN-FLIGHT",
    platforms: [
      "PlayNetwork", "AMI Entertainment", "TouchTunes", "Virgin Australia",
      "Air Vanuatu", "SunExpress", "Qantas", "Jetstar", "Philippine Airlines",
      "Air India", "SoundMachine", "MoodAgent", "Neurotic Media",
      "Soundtrack Your Brand", "Dub Store Sound Inc.", "Royal Brunei Airlines",
      "China Airlines", "AirAsia", "X AirAsia", "Garuda", "Nile Air",
      "The First Club",
    ],
  },
  {
    region_zh: "发行合作联盟（长尾渠道）",
    region_en: "AFFILIATE NETWORKS",
    platforms: [
      "MediaNet", "Blue Vault Digital USA", "Brandspins", "Broadtime",
      "BYO Network", "CAIALA WORLD MUSIC", "Catapult Reservatory", "Coda",
      "Entertainment Direct LLC", "fortyninegroup", "GTL", "Gumbo Digital",
      "Imbee, Inc", "Infinito Networks", "IVC Soundsystem / Camino Radio",
      "Jawaid", "JoMedia", "Keefe-ATG", "Mad Genius Radio", "Melodia",
      "Mumo", "My Playlist", "Playlist.com", "Project Spike", "Pylon",
      "Salem Communications", "Secure MP3 Downloads", "Silver Platters",
      "TFC International Ltd. (IHG Priority Club)", "Ursa", "UFC Ultimate Sound",
      "Zia Record Exchange", "Zonga", "SoundRepublica", "Disco", "Volumo",
      "Trebel", "RealNetworks", "Junodownload", "Traxsource", "MusicWorx",
      "Audiolibrix", "Listen", "Lissen", "Monking Me", "Supraphon", "Pretzel",
      "Mixlo", "Nuuday", "Stationhead", "Jazzed", "Utopia", "My Melo",
      "Audalize", "Bucher", "ExLibris", "Fan Label", "Grandpad", "HomeWAV",
      "Klassik Radio", "Musix Match", "NEC", "Onkyo", "Tower",
      "Electric Jukebox (Roxi)",
    ],
  },
];

const FEATURES = [
  { title_zh: "一键上架", title_en: "ONE-CLICK", desc: "母带完成后直接进入发行流程，元数据与音频一次提交。" },
  { title_zh: "全球分发", title_en: "GLOBAL REACH", desc: "覆盖 11 大分组，主流旗舰 + 区域平台 + 长尾联盟全面触达。" },
  { title_zh: "版权保护", title_en: "RIGHTS", desc: "绑定 ISRC 编码，对接 Content ID 与指纹网络，自动结算版税。" },
];

export function ReleasePage(): React.ReactElement {
  const { t } = useTranslation(["distribution", "common"]);
  return (
    <div className="mx-auto max-w-5xl px-6 py-8 space-y-6">
      {/* HERO */}
      <section className="panel relative overflow-hidden p-8">
        <div className="pointer-events-none absolute inset-0" style={{ background: "radial-gradient(600px 280px at 90% -20%, var(--accent-weak), transparent 60%)" }} />
        <div className="relative">
          <div className="flex flex-wrap items-center gap-2 mb-3">
            <span className="chip chip-accent">{t("release.title_en")}</span>
            <span className="chip">单机版 · 宣传展示</span>
          </div>
          <h1 className="text-3xl font-light tracking-tight" style={{ color: "var(--fg-primary)" }}>
            {t("release.title_zh")}
          </h1>
          <p className="mt-2 max-w-2xl text-base leading-relaxed" style={{ color: "var(--fg-secondary)" }}>
            {t("release.subtitle")}
          </p>
          <div className="mt-5 flex flex-wrap gap-3">
            {FEATURES.map(f => (
              <div key={f.title_en} className="flex items-center gap-2 rounded-md border px-3 py-2" style={{ borderColor: "var(--border-primary)", backgroundColor: "var(--bg-tertiary)" }}>
                <CheckCircle2 size={14} style={{ color: "var(--accent)" }} />
                <div>
                  <div className="text-sm font-medium" style={{ color: "var(--fg-primary)" }}>{f.title_zh}</div>
                  <div className="font-mono text-[9px] uppercase tracking-widest" style={{ color: "var(--fg-muted)" }}>{f.title_en}</div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* DSP PLATFORMS */}
      <section className="panel">
        <div className="flex items-center gap-2 border-b px-6 py-4" style={{ borderColor: "var(--border-primary)" }}>
          <Globe2 size={16} style={{ color: "var(--accent)" }} />
          <span className="label-mono">{t("release.section_platforms.en")} · {t("release.section_platforms.zh")}</span>
        </div>
        <div className="grid grid-cols-1 gap-4 p-6 md:grid-cols-2">
          {DSP_GROUPS.map(g => {
            const pLabelMap: Record<string, string> = {
              "Spotify": t("release.platform_spotify"),
              "Apple Music": t("release.platform_apple"),
              "TikTok": t("release.platform_tiktok"),
              "Douyin (抖音)": t("release.platform_tiktok"),
              "QQ Music (腾讯)": t("release.platform_qq"),
              "Netease (网易云音乐)": t("release.platform_netease"),
              "YouTube Music": t("release.platform_youtube"),
              "Amazon Music": t("release.platform_amazon"),
              "Deezer": t("release.platform_deezer"),
              "Tidal": t("release.platform_tidal"),
              "Pandora": t("release.platform_pandora"),
            };
            return (
              <div key={g.region_en} className="rounded-md border p-5" style={{ borderColor: "var(--border-primary)", backgroundColor: "var(--bg-tertiary)" }}>
                <div className="flex items-center justify-between mb-3">
                  <span className="text-base font-medium" style={{ color: "var(--fg-primary)" }}>{g.region_zh}</span>
                  <span className="font-mono text-[10px] uppercase tracking-widest" style={{ color: "var(--accent)" }}>{g.region_en}</span>
                </div>
                <div className="flex flex-wrap gap-2">
                  {g.platforms.map(p => (
                    <span key={p} className="chip">{pLabelMap[p] ?? p}</span>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* NOTICE */}
      <section className="panel p-6 flex gap-4">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md border" style={{ borderColor: "var(--accent)", color: "var(--accent)", backgroundColor: "var(--accent-weak)" }}>
          <Info size={18} />
        </div>
        <div>
          <div className="flex items-center gap-2">
            <Rocket size={14} style={{ color: "var(--accent)" }} />
            <span className="label-mono">单机版说明</span>
          </div>
          <p className="text-sm mt-1 leading-relaxed" style={{ color: "var(--fg-secondary)" }}>
            本页面为全球发行能力的宣传展示。单机版专注本地音频处理，不直接对接发行平台；
            正式上架请通过 Melosian Creation 合作发行网络提交，母带与分轨可直接复用 AirTone Studio 的本地成果。
          </p>
        </div>
      </section>
    </div>
  );
}
