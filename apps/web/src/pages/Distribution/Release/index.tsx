import React from "react";
import { useTranslation } from "react-i18next";
import { CheckCircle2, Globe2, Info, Rocket } from "lucide-react";

type RegionKey =
  | "global_streaming"
  | "china_mainland"
  | "japan_korea"
  | "se_asia_india"
  | "mena_africa"
  | "europe_cis"
  | "latin_america"
  | "social_ugc"
  | "fingerprint_rights"
  | "commercial_inflight"
  | "affiliate_networks";

interface DspGroup {
  key: RegionKey;
  platforms: string[];
}

const DSP_GROUPS: DspGroup[] = [
  {
    key: "global_streaming",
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
    key: "china_mainland",
    platforms: [
      "QQ Music (腾讯)", "Netease (网易云音乐)", "Kugou (酷狗音乐)",
      "Kuwo (酷我音乐)", "Kanjian (看见音乐)", "Douyin (抖音)",
      "Kuaishou (快手)", "Xiaomi (小米音乐)", "Taobao (淘宝)",
      "Mi TV (小米电视)", "Shareit (茄子快传)", "Ultimate China", "TrackDrip",
    ],
  },
  {
    key: "japan_korea",
    platforms: [
      "Melon", "Genie Music", "Bugs", "Flo", "Kakao / MelOn",
      "Naver Music / Vibe", "Dreamus Company", "Line Music", "KKBox", "AWA",
      "Mora Qualitas", "YGPlus", "HMV", "UTAPASS", "J:COM", "Fizy",
    ],
  },
  {
    key: "se_asia_india",
    platforms: [
      "JioSaavn", "Gaana", "Hungama", "Wynk Music", "JOOX",
      "Nepal Telecom", "THT Nepal", "Jumamo", "Jaxsta", "Sanook",
    ],
  },
  {
    key: "mena_africa",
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
    key: "europe_cis",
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
    key: "latin_america",
    platforms: [
      "Claro música", "iMusica", "Bitel Musica", "Brisamusic",
      "d'music (Digicel)", "Altice Music (ex-Orange Music)",
      "Movistar Music (Telefónica)", "Música VIVA", "Kölbi Música",
      "Lola Music (Virgin Mobile Colombia)", "Kuack Media Group", "Tigo Music",
    ],
  },
  {
    key: "social_ugc",
    platforms: [
      "TikTok", "ByteDance", "Resso", "Facebook", "Instagram", "WhatsApp",
      "Facebook Audio Library", "Facebook Fingerprinting", "Boomerang",
      "Lasso", "IGTV", "SparkAR", "Twitch", "YouTube Content ID",
      "SoundCloud Content ID",
    ],
  },
  {
    key: "fingerprint_rights",
    platforms: [
      "Audible Magic", "BMAT", "Gracenote", "SoundMouse", "BPI Anti Piracy",
      "ClickNClear", "RightsHub", "TDCPlay", "Music is Vivid",
      "Charts Registration", "ACR Cloud", "SoundExchange",
    ],
  },
  {
    key: "commercial_inflight",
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
    key: "affiliate_networks",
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

const FEATURE_KEYS = ["master_reuse", "global_reach", "rights"] as const;

export function ReleasePage(): React.ReactElement {
  const { t } = useTranslation(["distribution", "common"]);

  const platformLabel: Record<string, string> = {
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
    <div className="mx-auto max-w-5xl px-6 py-8 space-y-6">
      {/* HERO */}
      <section className="panel relative overflow-hidden p-8">
        <div className="pointer-events-none absolute inset-0" style={{ background: "radial-gradient(600px 280px at 90% -20%, var(--accent-weak), transparent 60%)" }} />
        <div className="relative">
          <span className="chip chip-accent">{t("release.title_en")}</span>
          <h1 className="mt-3 text-3xl font-light tracking-tight" style={{ color: "var(--fg-primary)" }}>
            {t("release.title_zh")}
          </h1>
          <p className="mt-2 max-w-2xl text-base leading-relaxed" style={{ color: "var(--fg-secondary)" }}>
            {t("release.subtitle")}
          </p>
          <div className="mt-5 flex flex-wrap gap-3">
            {FEATURE_KEYS.map(k => (
              <div key={k} className="flex items-center gap-2 rounded-md border px-3 py-2" style={{ borderColor: "var(--border-primary)", backgroundColor: "var(--bg-tertiary)" }}>
                <CheckCircle2 size={14} style={{ color: "var(--accent)" }} />
                <div>
                  <div className="text-sm font-medium" style={{ color: "var(--fg-primary)" }}>{t(`release.features.${k}.title`)}</div>
                  <div className="font-mono text-[9px] uppercase tracking-widest" style={{ color: "var(--fg-muted)" }}>{t(`release.features.${k}.mono`)}</div>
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
          <span className="label-mono">{t("release.platforms.label")}</span>
        </div>
        <div className="grid grid-cols-1 gap-4 p-6 md:grid-cols-2">
          {DSP_GROUPS.map(g => (
            <div key={g.key} className="rounded-md border p-5" style={{ borderColor: "var(--border-primary)", backgroundColor: "var(--bg-tertiary)" }}>
              <div className="flex items-center justify-between mb-3">
                <span className="text-base font-medium" style={{ color: "var(--fg-primary)" }}>{t(`release.regions.${g.key}.title`)}</span>
                <span className="font-mono text-[10px] uppercase tracking-widest" style={{ color: "var(--accent)" }}>{t(`release.regions.${g.key}.mono`)}</span>
              </div>
              <div className="flex flex-wrap gap-2">
                {g.platforms.map(p => (
                  <span key={p} className="chip">{platformLabel[p] ?? p}</span>
                ))}
              </div>
            </div>
          ))}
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
            <span className="label-mono">{t("release.notice.label")}</span>
          </div>
          <p className="text-sm mt-1 leading-relaxed" style={{ color: "var(--fg-secondary)" }}>
            {t("release.notice.desc")}
          </p>
        </div>
      </section>
    </div>
  );
}
