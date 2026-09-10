# AirTone Studio - Lyrics Transcription 转录歌词功能模块 产品需求文档（PRD）

> 文档版本：v1.1（根据确认后更新：2026-09-09）
> 创建日期：2026-09-09
> 状态：**确认版（仅 L-P0 范围）**
> 产品形态：**单用户单机版 B/S 架构**（与 AirTone Studio 整体一致）
> 设计语言：**Sony Industrial Design Style**（琥珀金 #f59e0b）
> 模块定位：**P0 核心 AI 分析模块**（与 Smart Mastering / AeroTone / Stem Separation 并列）
> 引擎选型：**@xenova/transformers.js + Whisper ONNX INT8（WASM SIMD 执行 · 零原生编译**

---

## 0. 范围声明（确认版）

**本 PRD 仅包含 L-P0 MVP 闭环范围；L-P1 体验增强 / L-P2 专业级特性**暂不列入本模块规划，待 L-P0 稳定运行稳定后再单列文档，目前不讨论、不预留代码结构、不预留 UI 占位。

| 项目 | 决策 |
|---|---|
| Melosian 目录互通 | ❌ 暂不考虑 |
| L-P1/P2 全部特性（长音频分段、批量目录扫描、翻译、卡片流视图、时间轴拖拽、口语规范化等） | ❌ 暂不考虑，P0 仅保留 10 项（见 §3.1） |
| 模型内置策略 | ✅ **pkg 内置 Tiny + Base（开箱即用）；Small / Medium 首次使用引导下载 |
| 从最近 Stem 分轨产物选择输入 | ✅ P0 包含（创建页 Tab 实现简单版） |

---

## 1. 模块概述

### 1.1 产品定位

Lyrics Transcription（以下简称「转录歌词」）是 AirTone Studio 的**第四大核心 AI 模块**，填补当前平台在「音频内容理解」维度的空白。

针对 AIGC 音乐创作者、独立音乐人、Podcast 制作者与短视频运营者，提供**本地离线、零网络依赖、多语言支持**的音乐/音频自动转写歌词能力，输出带时间戳的结构化歌词（LRC / SRT / JSON / TXT / VTT），支持逐句精修、二次编辑、多格式导出，并可与 Stem 分轨模块联动（优先对 vocals.wav 提高识别率）。

### 1.2 核心价值主张

| 价值维度 | 说明 |
|---|---|
| **🔒 本地优先** | 模型完全本地运行（ONNX + WASM SIMD，**不上传任何音频到云端**，保护未发行作品隐私 |
| **⚡ 效率倍增** | 3 分钟歌曲 Base 模型转写 ≈ 25-35s（i7-13700K），比人工听写提速 20-50x |
| **🌐 多语言** | 默认支持中英日韩 + 自动检测；可扩展至 Whisper 支持的 99 种语言 |
| **🎯 结构化输出** | 直接产出逐词/逐句时间戳的 LRC / SRT / JSON / TXT / VTT，剪映/PR/VLC 直接导入 |
| **🔗 工作流联动** | Stem 分轨后单独对「人声 vocals.wav」转写（准确率提升 15-25%）；创建页 Tab 从最近分轨任务一键选择输入 |

### 1.3 目标用户与核心场景

| 用户角色 | 典型使用场景 | 核心痛点 → 本模块解决 |
|---|---|---|
| AIGC 音乐创作者 | ComfyUI 生成歌曲 → 导入 AirTone → 一键母带 + 转写歌词 → 贴到歌词视频 / 发布平台 | 生成歌曲只有 audio 无 lyrics；需逐句手打时间戳；担心上传云端泄密 |
| 独立音乐人 | 录完人声 Demo → 分轨提取 vocal → 转写 → 校对 → 导出 LRC 用于网易云/QQ音乐上传 | 人声有混响/伴奏残留识别率低；需要精修每个字的时间点 |
| Podcast / 有声书 | 单集音频 5-20min → 自动转写字幕 → 校对 → 导出 SRT 配合视频发布 / 生成文字稿 | 中长音频处理耗时长；需支持 0 网络环境识别率 |
| 短视频运营 / 剪辑师 | 剧旁白/BGM → 转写 → 导出 SRT 剪映一键导入对齐时间轴 | 逐视频手工加字幕耗时 |

---

## 2. 功能模块设计

### 2.1 模块在整体导航中的位置

```
AirTone Studio 侧栏导航（w-72）
├── 🏠 工作台 Dashboard
├── 🎵 智能母带 Smart Mastering
├── 🎛️ AeroTone 去痕重放
├── 🥁 分轨分离 Stem Separation
├── 📝 ───── ✨ NEW ───── ✨ 转录歌词 Lyrics Transcription   ← 新增模块
│     └── 子菜单：创建 / 历史任务
├── 📋 任务中心（跨模块，包含 lyrics 任务筛选）
├── 📑 模板中心
├── 📀 发行（ISRC / Release）
└── ⚙️ 设置
```

### 2.2 模块功能总览（L-P0 仅实现下列内容）

```
📝 Lyrics Transcription 转录歌词模块
├── 🎬 创建页（/lyrics/create）
│   ├── Step 1: 音频输入选择器
│   │   ├── A. 浏览器拖拽上传（MP3/WAV/FLAC/AAC/OGG/M4A · ≤ 500MB
│   │   └── B. 从「最近分轨任务」一键选择（Stem 分轨产物 vocals.wav 或母带输出wav（P0 简化版：最近 10 条下拉）
│   ├── Step 2: 转写参数面板（CollapsibleSection 折叠）
│   │   ├── 🔤 语言模式：自动检测 / 中文 / English / 日本語 / 한국어
│   │   ├── 🧠 模型档位（P0 内置 Tiny / Base（内置开箱即用）
│   │   │     Small（需下载） / Medium（需下载） / Large-v3（需下载，标注⚠️体积大）
│   │   ├── ⚠️ 选择 Small/Medium 未下载 → 内嵌 弹出「模型下载引导卡片」（§2.3详述）
│   │   ├── 🎚️ 时间戳粒度：逐句（默认） / 逐词
│   │   ├── ✏️ 标点恢复：开（默认） / 关（纯断句无标点）
│   │   ├── 🔇 VAD 静音检测模式：Silero（推荐） / 简单能量阈值 / 关闭
│   │   └── 静音阈值：-40dBFS ~ -20dBFS（默认 -30dBFS，仅简单能量模式）
│   ├── Step 3: 输出格式多选（默认 全选，可取消）
│   │   ├── .lrc（标准歌词文件，兼容网易云/QQ音乐
│   │   ├── .srt（字幕格式，兼容剪映/PR
│   │   ├── .json（结构化，含 word-level 时间戳 + 置信度）
│   │   ├── .txt（纯文本，无时间戳）
│   │   └── .vtt（WebVTT，浏览器原生字幕）
│   └── ⬇️ 底部 CTA Bar：开始转写 / 清空选择
│
├── 📜 任务详情页（/tasks/:taskId · 复用通用详情页模板，右侧面板定制）
│   ├── 左栏：音频播放器（单播放器）
│   │   └── ⭐ 点击歌词段落 → 播放器自动 seek 到对应时间戳（start -0.3s预卷）
│   ├── 中栏：歌词编辑器核心区
│   │   ├── 显示模式：仅表格视图（时间 | 文本 | 置信度）。卡片流视图/P1，暂时移除）
│   │   ├── 行内操作：
│   │   │   ├── ✏️ 双击编辑文本
│   │   │   ├── ⏱️ 数字输入调开始/结束时间（毫秒级）
│   │   │   ├── ➕ 插入新行 / ✂️ 拆分当前行 / 🫱 合并上下行
│   │   │   ├── ↩️ 撤销 / ↪️ 重做（20步历史栈）
│   │   │   └── 🎯 对齐当前播放位置」快捷键 Ctrl+T
│   │   ├── 批量操作：全选删除 / 合并选中段 / 重新编号
│   │   └── 置信度可视化：置信度<0.7 整行黄底高亮 + Tooltip 数值；点击低置信度词 <0.5 红底 → 点击可听取对段 1s 循环
│   ├── 右栏：参数回溯 + 元数据面板
│   │   ├── 使用的模型 / 语言 / 检测置信度 / 耗时 / 实时因子
│   │   ├── 总句数 / 总词数 / 平均置信度 / 低置信度占比 🔻警告卡
│   │   └── 音频元数据：时长 / 采样率 / 声道 / 原始文件名 / 文件大小
│   └── 顶栏导出操作：
│       ├── 下载 5 种格式单选 / 打包 ZIP 全部
│       └── 打开输出目录（Finder/Explorer）
│
├── 📊 任务列表筛选（任务中心跨模块 → module = "lyrics"）
│   └── 筛选项：状态 / 时间范围 / 关键词搜索 / 语言 / 模型档位 / 平均置信度（≥0.9 / ≥0.7 / 全部
│
└── ⚙️ 模块设置项（设置页 → 引擎 Tab 折叠区「歌词转写引擎」）
    ├── 默认模型：Base（默认）/ Tiny/Small/Medium 可改
    ├── 默认语言：自动 / 中文 / EN / JA / KO
    ├── 模型下载目录：默认 ./data/models/transformers-cache/
    ├── VAD 模式：Silero VAD（推荐） / 简单能量阈值
    └── 模型管理：列表查看已下载模型大小 / Small/Medium 点击下载 / 删除 / 手动导入 .onnx 模型文件 / 刷新扫描
```

### 2.3 模型下载引导流程（L-P0 核心 · 三层引导 + 双源兜底）

**用户选择 Small / Medium / Large-v3 未下载时的完整引导：

```
用户在创建页下拉选择模型
├─ 下拉框中每个模型右侧显示状态徽章：
│  ├─ Tiny    [内置] ✅ 绿色徽章
│  ├─ Base    [内置] ✅ 绿色徽章 （默认选中）
│  ├─ Small   [未下载 · 244MB 📥 下载徽章 → 点击展开引导卡片
│  └─ Medium  [未下载 · 769MB 📥 下载徽章 → 点击展开引导卡片
│
└─ 展开引导卡片（CollapsibleSection 内嵌）
    ├── 标题：「需要下载模型文件」
    ├── 信息行：
    │   ├── 模型名称 / 量化精度 / 体积 / 预计下载时间（按 10Mbps=约 40Mbps=约）
    │   ├── 本机剩余磁盘空间 / 目标目录：./data/models/transformers-cache/
    │   └── 🔒 声明：「下载仅用于本地推理，不会上传任何音频
    ├── 操作按钮组（横向 3 选 1）：
    │   ├── [主按钮] 📥 下载（官方源 HuggingFace） → 后台下载 + WS 推进度
    │   ├── [次按钮] 🌐 下载（国内镜像源） → 自动切换 hf-mirror.com
    │   └── [次按钮] 🔁 我稍后再下，先使用 Base → 自动切回 Base
    ├── 下载中状态：
    │   ├── 进度条 + 百分比 + 已下载 MB / 总 MB + 剩余时间 ETA
    │   └── [取消下载] 按钮（可中断）
    │
    └── 下载失败兜底：
        ├── 错误原因（网络超时 / 404 / 磁盘空间不足 · 明确文字提示
        └── 三按钮：[重试官方源] / [重试镜像源] / [手动下载导入引导
            └── 手动导入引导：
                1. 复制链接 → 浏览器打开下载对应的 .onnx 文件组
                2. 将文件放入 ./data/models/manual-import/ 目录
                3. 点击「我已放入，立即扫描」→ 校验通过 → 状态变已下载 ✅
```

同时在**设置页 → 引擎 →「模型管理完整列表版：

| 模型 | 大小 | 状态 | 操作 |
|---|---|---|---|
| whisper-tiny.int8 | 40 MB | ✅ 内置（不可删除 | — |
| whisper-base.int8 | 80 MB | ✅ 内置（不可删除） | — |
| whisper-small.int8 | 244 MB | 📥 未下载 / ⬇️ 下载中 ⏬ 已下载 | [下载] / [删除] |
| whisper-medium.int8 | 769 MB | 同上 | 同上 |
| whisper-large-v3.int8 | 1.5 GB ⚠️ 体积大，不推荐 | 同上 | 同上 |

---

## 3. 功能清单与优先级（仅 L-P0）

### 3.1 L-P0 - MVP 闭环（本地离线 · 基础转写 + 编辑器）

| 编号 | 功能 | 详细描述 | 验收标准 |
|---|---|---|---|
| L-P0-01 | 音频输入（拖拽/上传 + 最近分轨产物选择） | 支持 MP3/WAV/FLAC/AAC/OGG/M4A，≤500MB；DropZone 复用；第二 Tab 下拉最近 10 条 Stem/Mastering 已完成任务 → 选中即预填 input_object_key | 上传 3 分钟 WAV ≤ 3s 校验完成；最近分轨选择能正确读取 vocals.wav |
| L-P0-02 | 转写参数表单 | 语言 / 模型（含未下载模型引导卡） / 粒度 / 标点 / VAD 模式 / VAD 阈值 / 输出格式 5 选 N | Zod Schema 校验；表单持久化到 payload_json |
| L-P0-03 | 本地 Whisper 引擎集成 | @xenova/transformers.js + ONNX INT8；pkg 内置 Tiny + Base（开箱即用，零网络）；Small/Medium/Large 三层引导下载 + 镜像兜底 | 3 分钟人声 Base 转写 ≤ 35s（i7-13700K WASM SIMD）；音频数据零外传 |
| L-P0-04 | 进度实时推送 | 5 步进度：Queued → 音频预处理(10%) → VAD 切分(20%) → 转写中(20-90%) → 后处理(95%) → 导出(100%) | WS 实时推送 step+progress |
| L-P0-05 | 歌词编辑器（表格视图） | 表格视图展示 序号/开始/结束/文本/置信度；双击编辑文本；行操作拆分/合并/插入/删除；撤销/重做 20 步；保存修订后重新生成导出文件 | 编辑 → 保存 → 重新下载 LRC 时间戳文本 100% 匹配 |
| L-P0-06 | 播放器 + 歌词联动 | 点歌词行 → seek(start-0.3s)并播放；播放时当前行高亮滚动+自动进入可视区 | seek 跟随误差 ≤ 50ms；高亮随手动 seek 自动切换 |
| L-P0-07 | 5 种格式导出 | LRC 标准 / SRT / JSON 结构化 / TXT 纯文本 / VTT；全部 UTF-8 BOM | LRC 用 QQ音乐 / SRT 用剪映导入完全正常显示时间戳 |
| L-P0-08 | 批量 ZIP 下载 | 详情页「下载全部」打包 5 格式 zip | 解压后 5 文件命名规范：{task_title}.{ext} |
| L-P0-09 | 置信度可视化 | 句 <0.7 整行黄底；词级 <0.5 红底；悬停 Tooltip 数值；点击低置信度词循环该片段 1s | 风格与响度报告一致 |
| L-P0-10 | 任务中心筛选 + 模型管理设置页 | module="lyrics"筛选+语言/模型/置信度过滤；设置页「歌词转写引擎」Tab 完整模型管理列表（下载/删除/手动导入扫描） | 与母带列表 UI 一致；模型下载 WS 推进度 |

---

## 4. 转写参数规范

### 4.1 CreateLyricsBody Schema

| 字段 | 类型 | 默认值 | 范围/枚举 | 说明 |
|---|---|---|---|---|
| `title` | string | 文件名去后缀 | ≤255 字 | 任务标题 |
| `input_object_key` | string | 必填 | ≤512 | 上传后返回的本地绝对路径 |
| `payload.model` | enum | `"base"` | `tiny \| base \| small \| medium \| large-v3` | Whisper 模型档位；P0 选 small/medium/large-v3 必须已下载完成（否则创建接口 422 返回引导信息） |
| `payload.language` | string \| null | `null`(=auto) | `null \| "zh" \| "en" \| "ja" \| "ko"` (P0 仅暴露此 5 项；99 种代码 engine 侧保留) | 强制指定语言 |
| `payload.timestamp_granularity` | enum | `"segment"` | `segment(句) \| word(词)` | P0 移除 char 字级；仅中日韩用 word≈字） |
| `payload.punctuation` | boolean | `true` | | 标点恢复开关 |
| `payload.vad_mode` | enum | `"silero"` | `silero \| energy \| none` | VAD 模式 |
| `payload.vad_threshold` | number | `-30` | `[-50,-10]` dBFS | energy 模式生效；silero 忽略 |
| `output_formats` | string[] | `["lrc","srt","json","txt","vtt"]` 全选 | 子集多选于 5 种 | 输出格式 |

### 4.2 默认输出格式示例

```
LRC:
[00:00.12]夜空中最亮的星
[00:04.56]能否听清
...

SRT:
1
00:00:00,120 --> 00:00:04,200
夜空中最亮的星

2
00:00:04,560 --> 00:00:07,890
能否听清
...

JSON（存入 reports.lyrics_result 完整结构见开发方案 §3.5）:
{
  "task_id": "uuid",
  "language": "zh",
  "model": "base",
  "duration_sec": 215.3,
  "segments": [
    { "id": 0, "start": 0.12, "end": 4.20, "text": "夜空中最亮的星",
      "confidence": 0.94,
      "words": [{ "start": 0.12, "end": 0.65, "word": "夜空", "prob": 0.96 }, ...] },
    ...
  ],
  "full_text": "..."
}
```

---

## 5. 报告数据结构（存入 TaskEntity.reports）

| 字段 | 类型 | 说明 |
|---|---|---|
| `reports.lyrics.engine` | string | `"transformers.js"`（固定 P0） |
| `reports.lyrics.model` | string | 使用的模型档位 |
| `reports.lyrics.model_path` | string | 实际解析到的 onnx 模型缓存绝对路径（诊断用） |
| `reports.lyrics.detected_language` | string | 自动检测到的语言代码；与强制指定时仍返回实际检测值对照 |
| `reports.lyrics.language_probability` | number | 语言检测置信度 |
| `reports.lyrics.segment_count` | number | 总句数 |
| `reports.lyrics.word_count` | number | 总词数 |
| `reports.lyrics.avg_confidence` | number | 全句平均置信度 |
| `reports.lyrics.low_confidence_ratio` | number | <0.7 句子占比（提醒用户校对 |
| `reports.lyrics.processing_wall_ms` | number | 实际转写耗时毫秒 |
| `reports.lyrics.realtime_factor` | number | 音频时长 / (耗时/1000)；>1 表示比实时快 |
| `reports.lyrics.vad_speech_ratio` | number | 检测到人声占总时长比例 0-1 |
| `reports.lyrics_result` | object | 完整 LyricsResult（含 segments+full_text，前端详情页直接读此字段渲染编辑器 |

---

## 6. 用户交互与界面规范

完全对齐 AirTone PRD v2.2 §8 Sony Industrial 风格，补充专属模式：

### 6.1 创建页布局

沿用 Stem Create 三栏：

- **左 2/3 栏**：DropZone + 已选文件卡片；DropZone 上方 Tab 切换「📁 上传本地文件 / 🎼 从最近分轨/母带任务选择」（下拉最近 10 条
- **右 1/3 栏**：2 个 CollapsibleSection：模型参数 / 输出格式
- **底部 CTA Bar**：开始转写主按钮 + 清空选择次按钮
- **License 提示条**：完全复用 Stem 页逻辑

### 6.2 详情页布局（L-P0 仅表格视图，卡片流/时间轴移除）

```
┌─ AppLayout ──────────────────────────────────────────────────┐
│ 顶栏：面包屑 / ← 返回列表 / 📀 打包下载全部 / 📂 打开目录 │
├─ react-resizable-panels (horizontal) ─────────────────────┤
│  1️⃣ 左栏 w-[320px~500px]（可拖宽）                         │
│  ┌─ 播放器面板 ───────────────────────────────────────┐  │
│  │ 封面（音频波形 SVG） + 标题 + 时长              │  │
│  │ Howler.js：播放/暂停/进度/音量/倍速 0.5x~2x       │  │
│  │ ↩️ 后退 5s / 前进 5s ↪️ / 🔁 A-B 循环 │  │
│  └────────────────────────────────────────────────────┘  │
│  ┌─ 快速操作 ────────────────────────────────────────┐ │
│  │ [🎯 对齐当前播放时间到选中行] 快捷键 Ctrl+T        │ │
│  │ [📍 从当前播放位置拆分行]     快捷键 Ctrl+S        │ │
│  └────────────────────────────────────────────────────┘ │
│                                                             │
│  2️⃣ 中栏 flex-1（歌词编辑器 · 仅表格视图）               │
│  ┌─ 工具栏 ──────────────────────────────────────────┐ │
│  │ 🔍 搜索 / 撤销 ↩️ / 重做 ↪️ / 合并选中 / 拆分 / │ │
│  │ 🧹 一键标记低置信度行 / 💾 保存修订 / ↻ 恢复AI原始 │ │
│  ├─ 歌词表格（虚拟滚动，react-window）───────────────┤ │
│  │  # | 开始 | 结束 | 文本（双击编辑） | 置信度热力条 │ │
│  │  每行 hover 出：▶️ 试听本段 / ✂️ 拆分 / 🗑 删除 │ │
│  └────────────────────────────────────────────────────┘ │
│                                                             │
│  3️⃣ 右栏 w-[280px~360px]（参数/元数据）                   │
│  ┌─ AI 报告（琥珀金卡片）────────────────────────────┐ │
│  │ 引擎 transformers.js · 模型档位 · 检测语言 · 检测置信度 │ │
│  │ 处理耗时 · 实时因子 · 总句数 · 总词数             │ │
│  │ 平均置信度仪表盘 · 🔻 低置信度占比警告卡           │ │
│  ├─ 音频元数据 ──────────────────────────────────────┤ │
│  │ 原始文件名 / 时长 / 采样率 / 声道 / 文件大小         │ │
│  └────────────────────────────────────────────────────┘ │
└─────────────────────────────────────────────────────────────┘
```

### 6.3 快捷键（聚焦歌词表格

| 快捷键 | 操作 |
|---|---|
| `Space` | 播放/暂停（全局） |
| `←` / `→` | 上一句/下一句高亮并 seek |
| `Ctrl+Z` / `Ctrl+Shift+Z` | 撤销 / 重做 |
| `Ctrl+S` | 从当前播放位置拆分为新句 |
| `Ctrl+T` | 选中行开始时间对齐当前播放位置 |
| `Ctrl+E` | 编辑当前行文本 |
| `Delete` | 删除选中行 |

---

## 7. 非功能性需求

### 7.1 性能指标（参考硬件：i7-13700K / 32GB / RTX 5090）

| 指标 | 目标值 | 说明 |
|---|---|---|
| 3min 干声 WAV · Base 模型（WASM SIMD） | ≤ 35s | realtime_factor ≥ 5.0 |
| 3min 干声 WAV · Small 模型（WASM SIMD） | ≤ 90s | realtime_factor ≥ 2.0 |
| WebGPU 模式（RTX 5090 · Base）P0 可选开启） | ≤ 20s | 提供设置页开关「使用 GPU 加速」标注「实验性」 |
| 创建页首屏可操作 | ≤ 300ms | 模型下拉不阻塞首屏渲染 |
| 详情页加载 500 段歌词 DOM | ≤ 800ms | 虚拟滚动（react-window）仅渲染可视区 |
| 文本/时间编辑操作响应 | ≤ 80ms | 乐观更新 + 后台异步落库 |
| pkg EXE 单二进制体积增量 | ≤ 120MB | 仅内置 Tiny+Base；Small+ 缓存目录 |

### 7.2 安全与隐私

- ✅ **ASR 100% 本地运行（WASM ONNX 推理），零音频内容上传
- ✅ **模型下载可选**：Small/Medium/Large-v3 仅在用户点击下载时才发起 HTTPS 请求（HuggingFace / 镜像），可随时取消
- ✅ **音频数据 0 外传，无遥测无埋点
- 🛡️ 路径穿越 sanitize() 同母带模块
- 🛡️ LRC/SRT 导出 `<script>` 等标签自动转义

### 7.3 跨平台一致性

- Win / macOS / Linux 转写逐字一致（固定 seed=42 + 禁用 fp16 fast-math）
- 时间戳相对起始点，时区无关
- 文本文件 UTF-8 BOM，兼容 Windows 记事本 + 剪映导入

---

## 8. 与现有模块联动

```
                  ┌──────────────────┐
                  │  📝 Lyrics 模块  │ ←── 用户直接创建
                  └────────┬─────────┘
                           │
        ┌───────────────────┴─────────────────────┐
        ▼                                    ▼
┌──────────────┐                ┌──────────────────┐
│ 🎵 Mastering │                │ 🥁 Stem 模块 │
│  最近 输出wav  │                │  vocals.wav  │
│  下拉选择    │                │  下拉优先展示  │
└──────────────┘                └──────────────────┘
                           │
                           ▼
                  ┌──────────────────┐
                  │ � 任务中心    │ ← 跨模块筛选 / 批量导出
                  └──────────────────┘
```

---

## 9. L-P0 里程碑（1.5 周 · 7 人日）

| 阶段 | 周期 | 交付物 |
|---|---|---|
| **L-P0 · MVP 转写 + 编辑器闭环** | **1.5 周（7 人日）** |
| D1-2 | shared DTO + 后端 LyricsModule 骨架 + @xenova/transformers.js 引擎集成 + 模型下载管理 |
| D3-4 | BullMQ Processor 5 步流程 + 5 格式导出 + e2e 绿色 |
| D4-5 | 前端 Create 页 + 未下载模型三层引导卡 + 参数表单 |
| D5-6 | 详情页歌词表格编辑器 + 播放器联动 + 下载 / ZIP |
| D6-7 | 设置页模型管理完整列表 + 手动导入扫描 + pkg assets 打包 |
| D7 | selftest 扩展锚点 + 基准测试 + CR + 回归 |

---

## 10. 风险与缓解

| 风险项 | 等级 | 缓解策略 |
|---|---|---|
| **引擎跨平台原生编译风险** | � 低 | ✅ P0 已确认 @xenova/transformers.js WASM SIMD 方案，**零 node-gyp 零 VS Build Tools 零 CMake**；Whisper.cpp native P0 不做；若后续性能不够再双引擎切换 |
| **pkg 打包模型路径找不到** | 🟡 中 | 显式 pkg.assets glob 每个模型目录 + onnxruntime .wasm；启动时 fs.access() 自检 + 诊断 API 报告路径；失败回退到 ./data/models 运行目录 |
| **WASM SIMD 未启用性能差** | 🟡 中 | Node 22 默认开启 SIMD（pkg 打包 Node 22）；诊断页展示 WASM SIMD 状态卡；提示用户如果 Node <22 的浏览器访问无此问题，桌面端内置 Node 22 |
| **长音频 >10min 内存溢出** | 🟡 中 | Processor concurrency=1；>5min 音频 silero VAD 切 30s chunks+重叠 2s；每完成 chunk 释放 buffer；job 结束 global.gc() |
| **模型下载失败（网络不稳） | 🟡 中 | 三层引导 + 官方源失败自动切镜像 hf-mirror.com；失败兜底手动导入；下载可取消 + 断点续传（transformers.js 支持） |
| **模型体积超标** | 🟢 低 | 内置仅 tiny+base≈120MB，符合 pkg 增量要求 |
| **中文识别率低** | 🟡 中 | 创建页内置引导「推荐先 Stem 分 vocals.wav 再转写，识别率可提升 15-25%；创建页「最近分轨选择优先 |
| **Whisper / transformers.js 许可证 | 🟢 低 | Whisper MIT + transformers.js Apache 2.0，商用友好 |
