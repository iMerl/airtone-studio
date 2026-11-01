/* ==========================================================================
   AirTone Studio · Official Site — i18n (zh / en / ja)
   Lightweight static dictionary + language detection & rendering.
   ========================================================================== */

(function () {
  "use strict";

  /* ------------------------------------------------------------------
   * Site config
   * ------------------------------------------------------------------
   * downloads.<platform>.cn   = 国内镜像（中国大陆用户）
   * downloads.<platform>.intl = 国际镜像（海外用户）
   *
   * TODO: replace the placeholder URLs below with the real artifact
   *       links once the release packages are published. Naming follows
   *       scripts/desktop/pack-*.cjs:
   *         AirTone-Studio-<date>-Windows-x64.zip
   *         AirTone-Studio-<date>-macOS-arm64.zip
   *         AirTone-Studio-<date>-macOS-x64.zip
   * ---------------------------------------------------------------- */
  var CONFIG = {
    defaultLang: "zh",
    languages: ["zh", "en", "ja"],
    storageKey: "airtone.site.language",
    downloads: {
      win: {
        cn: "https://pan.baidu.com/s/1i1oD3GPdT5_FcRbzw3BqOQ?pwd=8888",
        intl: "https://drive.google.com/drive/u/0/folders/1Pf1zZVMpUzbfUGEZEVHIlBVZUg7ev3ln"
      },
      macArm: {
        cn: "https://pan.baidu.com/s/1i1oD3GPdT5_FcRbzw3BqOQ?pwd=8888",
        intl: "https://drive.google.com/drive/u/0/folders/1Pf1zZVMpUzbfUGEZEVHIlBVZUg7ev3ln"
      },
      macIntel: {
        cn: "https://pan.baidu.com/s/1i1oD3GPdT5_FcRbzw3BqOQ?pwd=8888",
        intl: "https://drive.google.com/drive/u/0/folders/1Pf1zZVMpUzbfUGEZEVHIlBVZUg7ev3ln"
      }
    }
  };

  var LANGS = {
    zh: { label: "简体中文", htmlLang: "zh-CN" },
    en: { label: "English", htmlLang: "en" },
    ja: { label: "日本語", htmlLang: "ja" }
  };

  /* ------------------------------------------------------------------
   * Translation dictionaries
   * ------------------------------------------------------------------ */
  var STRINGS = {
    zh: {
      "meta.title": "AirTone Studio · 流媒体母带工作站",
      "meta.description": "AirTone Studio 是一款本地运行、零登录的音频工作站，提供智能母带、物理音色增强、AI 分轨、离线歌词转录、AI 音乐检测与音乐发行能力。",

      "nav.features": "核心能力",
      "nav.forensics": "AI 检测",
      "nav.why": "为什么选 AirTone",
      "nav.compliance": "响度合规",
      "nav.workflow": "工作流",
      "nav.download": "下载",

      "hero.tagline": "Streaming Mastering Workstation",
      "hero.title": "让每首作品，达到发行级标准",
      "hero.desc": "AirTone Studio 覆盖智能母带、物理音色、AI 分轨、离线歌词转录、AI 音乐检测与全球发行，所有处理均在本机完成——音频不出本机、无需联网，即点即用。",
      "hero.cta_primary": "立即下载",
      "hero.cta_secondary": "了解更多",
      "hero.chip_local": "本地运行",
      "hero.chip_login": "零注册 · 零登录",
      "hero.chip_melosian": "Melosian 品牌联动",

      "features.eyebrow": "Core Capabilities",
      "features.title": "一套工作站，覆盖创作到发行",
      "features.subtitle": "从母带、音色、分轨、转录到 AI 检测与全球发行，全流程在本机闭环。",
      "features.mastering.title": "智能母带",
      "features.mastering.badge": "AI",
      "features.mastering.desc": "一键母带，适配 Spotify / Apple Music / YouTube / EBU 等多平台响度标准，输出发行级音质。",
      "features.aerotone.title": "物理音色 AeroTone",
      "features.aerotone.badge": "6 DSP 链",
      "features.aerotone.desc": "磁带 / 胆管 / 箱体脉冲 IR 六段 DSP 信号链，重塑温暖物理质感。",
      "features.stem.title": "AI 音乐分轨",
      "features.stem.badge": "AI 分轨",
      "features.stem.desc": "将完整混音分离为人声、鼓组、贝斯等独立音轨，二次创作更自由。",
      "features.lyrics.title": "本地歌词转录",
      "features.lyrics.badge": "离线转录",
      "features.lyrics.desc": "Whisper 本地引擎离线转写，支持 20 种语言（含拉美西语与巴西葡语），输出带时间戳的 LRC / SRT / VTT / JSON。",
      "features.forensics.title": "AI 音乐检测",
      "features.forensics.badge": "7 项声学特征",
      "features.forensics.desc": "离线分析频谱、立体声场、瞬态、结构等 7 类特征，输出疑似度与逐条证据，不下定性结论。",
      "features.cleanup.title": "音频净化",
      "features.cleanup.badge": "可听提示音",
      "features.cleanup.desc": "定位并修补提示音、试听标记等可听水印；不处理 SynthID / C2PA 等来源凭证。",
      "features.distribution.title": "音乐发行",
      "features.distribution.badge": "ISRC · 全球发行",
      "features.distribution.desc": "申请 ISRC 编码，一键对接全球流媒体发行渠道。",

      "forensics.eyebrow": "AI Forensics",
      "forensics.title": "先看清来源，再决定怎么用",
      "forensics.subtitle": "检测在本地完成，结果由疑似度和可追溯的声学证据组成，方便复核与留档。",
      "forensics.point1.title": "7 类声学特征",
      "forensics.point1.desc": "有效带宽、立体声场、瞬态微时序、结构重复、响度动态、首尾处理、容器与来源凭证。",
      "forensics.point2.title": "每条结论可解释",
      "forensics.point2.desc": "不输出黑盒分数，每条证据都带具体数值与权重，可展开查看。",
      "forensics.point3.title": "本地离线",
      "forensics.point3.desc": "音频不上传云端，桌面端单机完成分析。",
      "forensics.demo.title": "检测报告 · 示意",
      "forensics.demo.score_label": "疑似度",
      "forensics.demo.lean": "无法判断",
      "forensics.demo.row1": "有效带宽 / 高频截止",
      "forensics.demo.row2": "立体声场一致性",
      "forensics.demo.row3": "瞬态微时序",
      "forensics.demo.note": "结果仅供复核参考，不构成创作归属认定。",

      "why.eyebrow": "Why AirTone",
      "why.title": "专为创作者打造的本地工作流",
      "why.subtitle": "无需专业音频工程背景，也无需上传云端，一切在你的设备上完成。",
      "why.local.title": "本地运行",
      "why.local.desc": "所有 DSP 处理在本机 CPU 完成，音频文件不出本机。",
      "why.nologin.title": "零注册 · 零登录",
      "why.nologin.desc": "浏览器访问即用，无账号系统、无云端依赖。",
      "why.privacy.title": "隐私优先",
      "why.privacy.desc": "无遥测、无埋点、无使用数据上传，作品全程留在本地。",
      "why.offline.title": "离线可用",
      "why.offline.desc": "基础功能 100% 本地运行，不强制联网。",

      "compliance.eyebrow": "Loudness Compliance",
      "compliance.title": "四平台响度标准，一键达标",
      "compliance.subtitle": "内置多平台目标响度与 True Peak 上限，自动适配发行标准。",
      "compliance.note": "True Peak 上限 -1.0 dBTP · 通过条件 |ΔLUFS| ≤ 1.0",

      "workflow.eyebrow": "Workflow",
      "workflow.title": "三步完成从音频到发行",
      "workflow.subtitle": "简洁的本地文件工作流，即点即用。",
      "workflow.step1.title": "导入",
      "workflow.step1.desc": "拖拽或批量选择本地音频，支持 MP3 / WAV / FLAC / AAC / OGG。",
      "workflow.step2.title": "处理",
      "workflow.step2.desc": "选择母带预设或 AeroTone 音色链，实时查看进度与响度报告。",
      "workflow.step3.title": "导出 / 发行",
      "workflow.step3.desc": "导出多格式成品，或申请 ISRC 一键对接全球发行。",

      "download.eyebrow": "Get Started",
      "download.title": "下载 AirTone Studio",
      "download.subtitle": "支持 Windows 与 macOS（Apple Silicon / Intel）。",
      "download.version_label": "最新版本",
      "download.notes_title": "本版本更新",
      "download.btn": "下载",
      "download.cn": "国内镜像",
      "download.intl": "国际镜像",
      "download.channel_title": "选择下载线路",
      "download.channel_note": "中国大陆用户建议选择「国内镜像」，海外用户建议选择「国际镜像」以获得更快下载速度。",
      "download.back_home": "返回首页",
      "download.win.title": "Windows",
      "download.win.desc": "Windows 10 / 11 · x64",
      "download.mac_arm.title": "macOS · Apple Silicon",
      "download.mac_arm.desc": "M1 / M2 / M3 · arm64",
      "download.mac_intel.title": "macOS · Intel",
      "download.mac_intel.desc": "Intel 芯片 · x64",
      "download.community.title": "加入官方社群",
      "download.community.desc": "扫码添加官方运营企业微信，咨询音乐发行与正式版权益。",
      "download.community.cta": "扫码咨询",
      "download.note": "免费使用：无需激活即可永久使用全部功能；升级正式版后可领取 Melosian Workplace 音乐平台 50 个发行积分。",

      "footer.tagline": "让每首作品达到发行级标准",
      "footer.rights": "© {year} AirTone Studio · 保留所有权利",
      "footer.brand": "Part of Melosian Creation"
    },

    en: {
      "meta.title": "AirTone Studio · Streaming Mastering Workstation",
      "meta.description": "AirTone Studio is a local-first, zero-login audio workstation with smart mastering, timbre enhancement, AI stem separation, offline lyrics transcription, AI music detection and music distribution.",

      "nav.features": "Features",
      "nav.forensics": "AI Detection",
      "nav.why": "Why AirTone",
      "nav.compliance": "Loudness",
      "nav.workflow": "Workflow",
      "nav.download": "Download",

      "hero.tagline": "Streaming Mastering Workstation",
      "hero.title": "Make every track release-ready",
      "hero.desc": "AirTone Studio covers smart mastering, timbre, AI stem separation, offline lyrics transcription, AI music detection and global distribution. Everything runs locally — your audio never leaves the machine and no network is required.",
      "hero.cta_primary": "Download",
      "hero.cta_secondary": "Learn more",
      "hero.chip_local": "Runs locally",
      "hero.chip_login": "No sign-up · No login",
      "hero.chip_melosian": "Melosian Brand",

      "features.eyebrow": "Core Capabilities",
      "features.title": "One workstation, from creation to release",
      "features.subtitle": "From mastering, timbre, stems and transcription to AI detection and global distribution — the whole pipeline stays on your machine.",
      "features.mastering.title": "Smart Mastering",
      "features.mastering.badge": "AI",
      "features.mastering.desc": "One-click mastering tuned for Spotify / Apple Music / YouTube / EBU loudness standards.",
      "features.aerotone.title": "AeroTone Timbre",
      "features.aerotone.badge": "6 DSP Chain",
      "features.aerotone.desc": "Tape / tube / cab impulse-response 6-stage DSP chain for warm, physical character.",
      "features.stem.title": "AI Stem Separation",
      "features.stem.badge": "AI Split",
      "features.stem.desc": "Separate a full mix into vocals, drums, bass and more for flexible re-editing.",
      "features.lyrics.title": "Lyrics Transcription",
      "features.lyrics.badge": "Offline ASR",
      "features.lyrics.desc": "Local Whisper engine transcribes audio offline in 20 languages (including Latin American Spanish and Brazilian Portuguese) into timestamped LRC / SRT / VTT / JSON.",
      "features.forensics.title": "AI Music Detection",
      "features.forensics.badge": "7 feature groups",
      "features.forensics.desc": "Offline analysis of spectrum, stereo field, transients, structure and 4 more feature groups; outputs a suspicion score with itemised evidence and no verdict.",
      "features.cleanup.title": "Audio Cleanup",
      "features.cleanup.badge": "Audible cues",
      "features.cleanup.desc": "Locates and repairs audible watermarks such as beeps and preview tags; does not handle SynthID / C2PA provenance.",
      "features.distribution.title": "Music Distribution",
      "features.distribution.badge": "ISRC · Global",
      "features.distribution.desc": "Apply for ISRC codes and connect to global streaming release channels.",

      "forensics.eyebrow": "AI Forensics",
      "forensics.title": "Know the source before you decide",
      "forensics.subtitle": "Detection runs locally; the result is a suspicion score plus traceable acoustic evidence, ready for review and archiving.",
      "forensics.point1.title": "7 feature groups",
      "forensics.point1.desc": "Effective bandwidth, stereo field, transient micro-timing, structural repetition, loudness dynamics, edge treatment, container and provenance.",
      "forensics.point2.title": "Every finding explained",
      "forensics.point2.desc": "No black-box score — each piece of evidence carries a concrete value and weight you can expand.",
      "forensics.point3.title": "Local and offline",
      "forensics.point3.desc": "Audio is never uploaded; analysis completes on the desktop app alone.",
      "forensics.demo.title": "Detection report · Sample",
      "forensics.demo.score_label": "Suspicion",
      "forensics.demo.lean": "Inconclusive",
      "forensics.demo.row1": "Effective bandwidth / HF cutoff",
      "forensics.demo.row2": "Stereo field coherence",
      "forensics.demo.row3": "Transient micro-timing",
      "forensics.demo.note": "For review reference only; not a determination of authorship.",

      "why.eyebrow": "Why AirTone",
      "why.title": "A local-first workflow built for creators",
      "why.subtitle": "No pro audio background, no cloud uploads — everything happens on your device.",
      "why.local.title": "Local processing",
      "why.local.desc": "All DSP runs on your local CPU; your audio never leaves the machine.",
      "why.nologin.title": "Zero sign-up",
      "why.nologin.desc": "Open in your browser and go — no accounts, no cloud dependency.",
      "why.privacy.title": "Privacy first",
      "why.privacy.desc": "No telemetry, no tracking, no usage data upload. Your work stays local.",
      "why.offline.title": "Works offline",
      "why.offline.desc": "Core features run 100% locally with no forced network.",

      "compliance.eyebrow": "Loudness Compliance",
      "compliance.title": "Hit four platform loudness targets with one click",
      "compliance.subtitle": "Built-in multi-platform target loudness and True Peak ceilings keep you release-ready.",
      "compliance.note": "True Peak ceiling -1.0 dBTP · Pass when |ΔLUFS| ≤ 1.0",

      "workflow.eyebrow": "Workflow",
      "workflow.title": "From audio to release in three steps",
      "workflow.subtitle": "A clean local file workflow — just point and go.",
      "workflow.step1.title": "Import",
      "workflow.step1.desc": "Drag in or batch-select local audio: MP3 / WAV / FLAC / AAC / OGG.",
      "workflow.step2.title": "Process",
      "workflow.step2.desc": "Pick a mastering preset or AeroTone chain; watch progress and loudness live.",
      "workflow.step3.title": "Export / Release",
      "workflow.step3.desc": "Export multiple formats, or apply for ISRC and go global.",

      "download.eyebrow": "Get Started",
      "download.title": "Download AirTone Studio",
      "download.subtitle": "Available for Windows and macOS (Apple Silicon / Intel).",
      "download.version_label": "Latest version",
      "download.notes_title": "What's new in this version",
      "download.btn": "Download",
      "download.cn": "China Mirror",
      "download.intl": "Global Mirror",
      "download.channel_title": "Choose a download channel",
      "download.channel_note": "Users in mainland China are recommended to use the China mirror; international users should use the Global mirror for faster speeds.",
      "download.back_home": "Back to Home",
      "download.win.title": "Windows",
      "download.win.desc": "Windows 10 / 11 · x64",
      "download.mac_arm.title": "macOS · Apple Silicon",
      "download.mac_arm.desc": "M1 / M2 / M3 · arm64",
      "download.mac_intel.title": "macOS · Intel",
      "download.mac_intel.desc": "Intel · x64",
      "download.community.title": "Join the community",
      "download.community.desc": "Scan to add our official WeChat Work contact for music distribution and Activated Edition benefits.",
      "download.community.cta": "Scan to contact",
      "download.note": "Free forever: all features work without activation. Upgrade to the Activated Edition to claim 50 distribution credits on Melosian Workplace.",

      "footer.tagline": "Make every track release-ready",
      "footer.rights": "© {year} AirTone Studio · All rights reserved",
      "footer.brand": "Part of Melosian Creation"
    },

    ja: {
      "meta.title": "AirTone Studio · ストリーミングマスタリングワークステーション",
      "meta.description": "AirTone Studio は、ローカル動作・ログイン不要の音声ワークステーション。スマートマスタリング、音色エンハンス、AI ステム分離、オフライン歌詞書き起こし、AI 音楽検出、音楽配信を備え、すべての楽曲をリリース品質へ。",

      "nav.features": "機能",
      "nav.forensics": "AI 検出",
      "nav.why": "選ばれる理由",
      "nav.compliance": "ラウドネス",
      "nav.workflow": "ワークフロー",
      "nav.download": "ダウンロード",

      "hero.tagline": "Streaming Mastering Workstation",
      "hero.title": "すべての楽曲をリリース品質へ",
      "hero.desc": "AirTone Studio は、スマートマスタリング、音色エンハンス、AI ステム分離、オフライン歌詞書き起こし、AI 音楽検出、グローバル配信をカバー。処理はすべてローカルで完結し、音声は端末から出ません。ネット接続も不要です。",
      "hero.cta_primary": "ダウンロード",
      "hero.cta_secondary": "詳細を見る",
      "hero.chip_local": "ローカル動作",
      "hero.chip_login": "登録不要・ログイン不要",
      "hero.chip_melosian": "Melosian ブランド",

      "features.eyebrow": "Core Capabilities",
      "features.title": "制作から配信まで、ひとつのワークステーションで",
      "features.subtitle": "マスタリング、音色、ステム分離、書き起こしから AI 検出、グローバル配信まで、すべて手元で完結します。",
      "features.mastering.title": "スマートマスタリング",
      "features.mastering.badge": "AI",
      "features.mastering.desc": "Spotify / Apple Music / YouTube / EBU などのラウドネス規格に合わせたワンクリックマスタリング。",
      "features.aerotone.title": "AeroTone 音色エンハンス",
      "features.aerotone.badge": "6 DSP チェーン",
      "features.aerotone.desc": "テープ / 真空管 / キャビネット IR の 6 段 DSP チェーンで、温かみのある物理的な質感に。",
      "features.stem.title": "AI ステム分離",
      "features.stem.badge": "AI 分離",
      "features.stem.desc": "ミックスをボーカル、ドラム、ベースなどに分離し、自由に再編集。",
      "features.lyrics.title": "歌詞の書き起こし",
      "features.lyrics.badge": "オフライン",
      "features.lyrics.desc": "ローカル Whisper エンジンがオフラインで書き起こし。20 言語（ラテンアメリカスペイン語・ブラジルポルトガル語を含む）に対応し、タイムスタンプ付き LRC / SRT / VTT / JSON を出力。",
      "features.forensics.title": "AI 音楽検出",
      "features.forensics.badge": "7 種類の音響特徴",
      "features.forensics.desc": "スペクトル、ステレオ感、トランジェント、構造など 7 種類の特徴をオフライン解析し、疑わしさスコアと根拠を提示。断定はしません。",
      "features.cleanup.title": "音声クリーニング",
      "features.cleanup.badge": "可聴ビープ音",
      "features.cleanup.desc": "ビープ音や試聴タグなど可聴のウォーターマークを検出・補修。SynthID / C2PA などの来歴情報は対象外です。",
      "features.distribution.title": "音楽配信",
      "features.distribution.badge": "ISRC · グローバル",
      "features.distribution.desc": "ISRC コードを申請し、グローバルなストリーミング配信へ。",

      "forensics.eyebrow": "AI Forensics",
      "forensics.title": "出所を確かめてから、使い方を決める",
      "forensics.subtitle": "検出はローカルで完結。結果は疑わしさスコアと追跡可能な音響根拠で構成され、確認と記録に適しています。",
      "forensics.point1.title": "7 種類の音響特徴",
      "forensics.point1.desc": "有効帯域、ステレオ感、トランジェント微細タイミング、構造の反復、ラウドネスダイナミクス、前後の処理、コンテナと来歴。",
      "forensics.point2.title": "すべての結論が説明可能",
      "forensics.point2.desc": "ブラックボックスのスコアではなく、各根拠に具体的な数値と重みが付き、展開して確認できます。",
      "forensics.point3.title": "ローカル・オフライン",
      "forensics.point3.desc": "音声はアップロードされず、デスクトップ単体で解析が完結します。",
      "forensics.demo.title": "検出レポート・サンプル",
      "forensics.demo.score_label": "疑わしさ",
      "forensics.demo.lean": "判断不能",
      "forensics.demo.row1": "有効帯域 / 高域カットオフ",
      "forensics.demo.row2": "ステレオ感の一貫性",
      "forensics.demo.row3": "トランジェント微細タイミング",
      "forensics.demo.note": "結果は確認用の参考情報であり、制作の帰属を認定するものではありません。",

      "why.eyebrow": "Why AirTone",
      "why.title": "クリエイターのためのローカルワークフロー",
      "why.subtitle": "専門知識もクラウドへのアップロードも不要。すべてあなたのデバイス上で。",
      "why.local.title": "ローカル処理",
      "why.local.desc": "すべての DSP 処理はローカル CPU で実行。音声は端末から出ません。",
      "why.nologin.title": "登録・ログイン不要",
      "why.nologin.desc": "ブラウザで開くだけ。アカウントもクラウド依存もありません。",
      "why.privacy.title": "プライバシー最優先",
      "why.privacy.desc": "テレメトリやトラッキング、利用データの送信は一切なし。作品はローカルに留まります。",
      "why.offline.title": "オフライン対応",
      "why.offline.desc": "基本機能は 100% ローカルで動作し、ネット接続を強制しません。",

      "compliance.eyebrow": "Loudness Compliance",
      "compliance.title": "4 プラットフォームのラウドネスにワンクリックで適合",
      "compliance.subtitle": "複数プラットフォームの目標ラウドネスと True Peak 上限を内蔵。",
      "compliance.note": "True Peak 上限 -1.0 dBTP · |ΔLUFS| ≤ 1.0 で合格",

      "workflow.eyebrow": "Workflow",
      "workflow.title": "音声から配信まで 3 ステップ",
      "workflow.subtitle": "シンプルなローカルファイルのワークフロー。",
      "workflow.step1.title": "取り込み",
      "workflow.step1.desc": "ローカル音声をドラッグまたは一括選択（MP3 / WAV / FLAC / AAC / OGG）。",
      "workflow.step2.title": "処理",
      "workflow.step2.desc": "マスタリングプリセットや AeroTone チェーンを選択し、進捗とラウドネスを確認。",
      "workflow.step3.title": "書き出し / 配信",
      "workflow.step3.desc": "複数フォーマットで書き出し、または ISRC を申請してグローバル配信へ。",

      "download.eyebrow": "Get Started",
      "download.title": "AirTone Studio をダウンロード",
      "download.subtitle": "Windows と macOS（Apple Silicon / Intel）に対応。",
      "download.version_label": "最新バージョン",
      "download.notes_title": "このバージョンの更新内容",
      "download.btn": "ダウンロード",
      "download.cn": "中国国内ミラー",
      "download.intl": "海外ミラー",
      "download.channel_title": "ダウンロード回線を選択",
      "download.channel_note": "中国本土の方は国内ミラー、海外の方は海外ミラーを推奨します。",
      "download.back_home": "ホームへ戻る",
      "download.win.title": "Windows",
      "download.win.desc": "Windows 10 / 11 · x64",
      "download.mac_arm.title": "macOS · Apple Silicon",
      "download.mac_arm.desc": "M1 / M2 / M3 · arm64",
      "download.mac_intel.title": "macOS · Intel",
      "download.mac_intel.desc": "Intel · x64",
      "download.community.title": "公式コミュニティに参加",
      "download.community.desc": "公式運営の WeChat Work を追加して、音楽配信と正式版の特典についてご相談ください。",
      "download.community.cta": "スキャンして相談",
      "download.note": "無料で利用：アクティベーションなしでも全機能を永続利用できます。正式版にアップグレードすると、Melosian Workplace の配信クレジット 50 を獲得できます。",

      "footer.tagline": "すべての楽曲をリリース品質へ",
      "footer.rights": "© {year} AirTone Studio · All rights reserved",
      "footer.brand": "Part of Melosian Creation"
    }
  };

  /* ------------------------------------------------------------------
   * Helpers
   * ------------------------------------------------------------------ */
  function t(lang, key) {
    if (STRINGS[lang] && STRINGS[lang][key] != null) return STRINGS[lang][key];
    if (STRINGS[CONFIG.defaultLang] && STRINGS[CONFIG.defaultLang][key] != null) {
      return STRINGS[CONFIG.defaultLang][key];
    }
    return key;
  }

  function detectLang() {
    try {
      var saved = localStorage.getItem(CONFIG.storageKey);
      if (saved && STRINGS[saved]) return saved;
    } catch (e) { /* ignore */ }

    var nav = (navigator.language || "").toLowerCase();
    if (nav.indexOf("ja") === 0) return "ja";
    if (nav.indexOf("zh") === 0) return "zh";
    if (nav.indexOf("en") === 0) return "en";
    return CONFIG.defaultLang;
  }

  function apply(lang) {
    if (!STRINGS[lang]) lang = CONFIG.defaultLang;

    var htmlLang = LANGS[lang] ? LANGS[lang].htmlLang : lang;
    document.documentElement.lang = htmlLang;

    document.title = t(lang, "meta.title");

    var desc = document.querySelector('meta[name="description"]');
    if (desc) desc.setAttribute("content", t(lang, "meta.description"));

    var ogTitle = document.querySelector('meta[property="og:title"]');
    if (ogTitle) ogTitle.setAttribute("content", t(lang, "meta.title"));
    var ogDesc = document.querySelector('meta[property="og:description"]');
    if (ogDesc) ogDesc.setAttribute("content", t(lang, "meta.description"));

    var year = new Date().getFullYear();
    var nodes = document.querySelectorAll("[data-i18n]");
    for (var i = 0; i < nodes.length; i++) {
      var key = nodes[i].getAttribute("data-i18n");
      nodes[i].textContent = t(lang, key).replace(/\{year\}/g, year);
    }

    // Language switcher active state
    var btns = document.querySelectorAll("[data-lang]");
    for (var j = 0; j < btns.length; j++) {
      var b = btns[j];
      if (b.getAttribute("data-lang") === lang) {
        b.classList.add("active");
      } else {
        b.classList.remove("active");
      }
    }

    document.body.setAttribute("data-lang", lang);

    // Let other scripts (app.js) re-render language-dependent dynamic content
    try {
      document.dispatchEvent(new CustomEvent("airtone:language", { detail: { lang: lang } }));
    } catch (e) { /* ignore */ }
  }

  window.AIRTONE_SITE = {
    CONFIG: CONFIG,
    LANGS: LANGS,
    STRINGS: STRINGS,
    t: t,
    detectLang: detectLang,
    apply: apply
  };
})();
