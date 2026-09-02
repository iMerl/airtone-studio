# AirTone Studio - 智能音频处理工作站产品需求文档（PRD）

> 文档版本：v2.2（对齐 Melosian 技术栈 + ✅ 单机无登录版）
> 创建日期：2026-09-02
> 最后更新：2026-09-02
> 状态：提案版
> 产品形态：**单用户单机版 B/S 架构**（浏览器访问 http://127.0.0.1:4000，零注册零登录；可选桌面单二进制 exe/app 双击即用）
> 前端技术栈：Vite 6 + TypeScript 5.8 + React 19 + React Router DOM 7 + Tailwind + Radix UI + framer-motion
> 后端技术栈：✅ **Node.js 22 LTS + NestJS 11（全 TypeScript，B 方案）** + BullMQ 5（Redis 可选·默认内存队列）+ SQLite（单机）/ PostgreSQL（可选）
> 设计语言：**Sony Industrial Design Style**（工业极简，参考 Melosian AI Director）
> 强调色：**🅾️ 琥珀金 Amber #f59e0b**（与 Melosian 品牌联动）
> 鉴权模式：**零注册·零登录**；内网保护可选设置单个 API Key（Header 校验，默认关闭）

---

## 1. 产品概述

### 1.1 产品定位
AirTone Studio 是一款 **单用户、零注册、本地运行的智能音频处理工作站**，整合「智能母带处理」与「AeroTone AI 音频去痕/物理重放」两大核心能力。面向独立创作者本地文件工作流，浏览器端访问 **http://127.0.0.1:4000** 即用，**无账号系统、无云端依赖、无强制联网**。

> 与 Melosian AI Director 共享设计语言与品牌色系（Sony Industrial + 琥珀金 #f59e0b），通过**文件导入导出 + 本地磁盘目录挂载**实现 Melosian 项目音频互通，无需依赖 SSO 账号。

### 1.2 产品愿景
让每一位创作者无需专业音频工程背景，在本机浏览器中即可产出达到流媒体发行标准的高品质音频；与 Melosian AI Director 共享本地素材目录即可形成「影像 + 音频」一体化创作者工作流。

### 1.3 目标用户
| 用户角色 | 核心诉求 |
|---|---|
| AIGC 音乐创作者（ComfyUI 用户） | 批量上传本地生成的音频，去除 AI 数字冷感；输出文件与 Melosian 素材目录联动 |
| 独立音乐人 / 录音师 | 多轨导出后的快速母带 + 响度合规检查（Spotify/Apple/YouTube/EBU） |
| Podcast / 有声书创作者 | 批量章节母带（同一模板统一响度）、曲谱导出（五线谱+简谱 PDF） |
| 短视频运营 / 剪辑师 | 按 Melosian 项目文件夹批量导入剧集音频、批量母带，匹配短视频平台音色 |

---

## 2. 功能模块设计

### 2.1 模块总览

```
AirTone Studio（单机零登录 B/S 应用）
├── 🏠 工作台（Dashboard）
│   ├── Hero 大卡片：继续最近任务 / 快速新建
│   ├── 3 格 KPI 统计：今日完成 / 处理中 / 累计输出大小
│   ├── 快捷入口（两大模块 + 批量任务）
│   ├── 最近任务列表（最近 10 条，带状态徽章）
│   ├── Melosian 本地目录联动入口（跳转到设置页配置素材目录路径，P1）
│   └── 本地磁盘存储使用量 / 输出目录占用
│
├── 🎵 智能母带 (Smart Mastering)
│   ├── 音频输入（浏览器拖拽上传 / 批量选择 / 从本地磁盘目录选择 · 包括 Melosian 项目素材目录）
│   ├── 参数控制（预设 Card / 系统模板 / 自定义模板 / 细调 Slider）
│   ├── 可视化 DSP 链编辑器（P2：React Flow 节点式）
│   ├── 处理流水线（标准化→动态塑形→响度归一化）
│   ├── 响度与合规分析报告（Spotify/Apple/YouTube/EBU 切换）
│   ├── 曲谱生成：五线谱 + 简谱（PDF / PNG 在线预览 + 下载）
│   └── 输出文件下载 / 一键写入用户配置的 Melosian 素材输出目录（P1）
│
├── 🎛️ AeroTone 去痕重放
│   ├── 音频输入（拖拽上传 / 批量上传 / 本地磁盘目录批量扫描与选择 · Melosian 剧集文件夹）
│   ├── 6 级 DSP 信号链（HP/LP→失真→抖晃→IR卷积→噪声→限幅）
│   ├── IR 脉冲响应库管理（内置 + 用户自定义上传）
│   ├── 元数据物理擦除开关
│   ├── 输入/输出统计对比表（Peak/RMS/LUFS/带宽）
│   └── 输出下载 / 纯净无元数据版本导出 / 一键写入配置的目标目录
│
├── 📋 任务中心（跨模块统一）
│   ├── 任务列表（分页 / 状态筛选 / 模块筛选 / 时间范围 / 搜索）
│   ├── 实时进度回调（WebSocket，无轮询延迟）
│   ├── 取消 / 重试 / 删除 / 批量操作
│   ├── 任务详情页：A/B 播放器 + 分析报告 + 参数回溯
│   └── 下载 / 批量下载（ZIP 打包） / 一键在 Finder/Explorer 打开输出目录
│
├── 📑 模板中心
│   ├── 系统内置模板（6 种母带模板 + 5 种 AeroTone 预设）
│   ├── 个人模板库：CRUD + 导入/导出 JSON 文件（跨设备分享模板）
│
└── ⚙️ 通用设置
    ├── 🏷️ 个人偏好：创作者昵称（填入元数据非必填）
    ├── 🔒 内网保护（默认关闭）：设置访问密钥 API Key（`X-AirTone-Api-Key` Header 校验）—— 开放给局域网设备时才需要开启
    ├── 📁 目录配置
    │   ├── 默认输出根目录：处理完的文件写入哪里
    │   ├── 子目录命名规则（{title}/{date}/{task_id} 等变量）
    │   ├── Melosian 素材目录（P1）：本地 ComfyUI 输出 / Melosian 项目所在根目录，作为「从素材库选择」的浏览根
    │   ├── 自定义 IR 脉冲库目录：扫描子目录 wav 文件作为我的 IR
    │   └── 临时文件清理策略（立即 / 保留 N 天）
    ├── ⚙️ 处理引擎
    │   ├── DSP 并发任务数（默认 2，最高 CPU 核心数/2）
    │   ├── IR 卷积模式：P0 稳定版（FFmpeg aconvolve）/ P1 纯 TS 引擎（切换后需跑 selftest 验证音质）
    │   └── 运行诊断：生成 1s 白噪声 → 母带 + AeroTone → 与内置锚点 MD5 对比，验证引擎无损坏
    ├── 🎨 外观与语言
    │   ├── 主题：深色 Melosian(默认) / 亮色 iMerl / 跟随系统
    │   ├── 语言：简体中文 / English / 日本語（对齐 Melosian）
    │   └── 字体缩放：0.8x ~ 1.4x
    ├── 🔔 通知：浏览器 Notification（任务完成推送 · 需用户授权），无邮件
    ├── 💾 数据与存储：任务历史导出 JSON / CSV / 清空历史
    └── ℹ️ 关于 / 版本 / 诊断工具（浏览器控制台一键导出诊断包）
```

---

## 3. 智能母带模块（Smart Mastering）

### 3.1 功能清单（独立应用版）

| 功能 | 优先级 | 描述 |
|---|---|---|
| **本地文件选择** | P0 | 系统文件选择对话框 + 拖拽区；支持 MP3/WAV/FLAC/AAC/OGG；单文件 ≤ 500MB（桌面端放宽） |
| **音频库目录浏览** | P0 | 从系统设置配置的音频库目录中浏览和选择文件（树形视图） |
| 系统预设 | P0 | 4 种风格预设：default / pop_bright / hiphop_punch / warm_vintage |
| 系统模板 | P0 | 6 种场景模板（Streaming Release / Short Video / Vocal Focus / Punch Drums / Warm Soft / Balanced General） |
| **用户自定义模板** | P0 | 本地保存/加载/删除/更新（SQLite + JSON），支持导入/导出模板 JSON |
| 参数细调 | P0 | air_db、dynamic_amount、makeup_gain_db、target_lufs、ceiling_db（Slider + 数字输入） |
| 可视化 DSP 链编辑器 | P1 | 拖拽式节点编辑（HP/LP/Compressor/EQ High/EQ Low/Deesser/Gain/Loudness） |
| 链预览（15-30s） | P1 | 对可视化链快速试听前 N 秒 |
| 响度合规检查 | P0 | Spotify(-14) / Apple Music(-16) / YouTube(-14) / 广播(-23) 四种目标切换；±1LU / Peak 指示 |
| 处理进度回调 | P0 | 7 步进度：Queued → 标准化(10%) → 母带链(45%) → Loudnorm 测量 → 导出 WAV(70%) → 导出 MP3(85%) → 分析(92%) → 完成(100%) |
| 响度报告 | P0 | Integrated LUFS / True Peak / LRA / PLR / PSR / Momentary & Short-Term 统计（含仪表盘可视化） |
| 曲谱生成 - 五线谱 | P1 | basic-pitch → MIDI → music21 → PDF + PNG 预览（本地渲染） |
| 曲谱生成 - 简谱 | P1 | 基于 MIDI 音符数据的简谱 SVG/PNG 渲染 |
| **导出到本地目录** | P0 | 任务级/全局输出目录，默认子目录命名：`{任务标题}_{task_id_short}` |
| 多格式导出 | P0 | mp3_320 / wav_16_44k；可同时导出多种 |

### 3.2 母带参数规范（同 v1.0，保持不变）

| 参数 | 默认值 | 范围 | 说明 |
|---|---|---|---|
| `preset` | `default` | default/pop_bright/hiphop_punch/warm_vintage | 风格预设 |
| `air_db` | 2.0 | [0.0, 5.0] | 高频空气感（treble boost） |
| `dynamic_amount` | 40 | [0, 100] | 动态压缩强度 |
| `makeup_gain_db` | 1.5 | [0.0, 6.0] | 压缩后补偿增益 |
| `target_lufs` | -14.0 | [-24.0, -5.0] | EBU R128 目标集成响度 |
| `ceiling_db` | -0.5 | [-2.0, -0.1] | True Peak 上限（dBTP） |
| `output_formats` | `[mp3_320, wav_16_44k]` | 子集多选 | 输出格式 |

### 3.3 系统模板定义（同 v1.0，保持不变，略）

### 3.4 响度合规检查标准（桌面版增强：多平台目标）

| 平台 | Target LUFS | Peak 上限 | 通过条件 |
|---|---|---|---|
| Spotify / YouTube | -14.0 LUFS | -1.0 dBTP | `abs(实际+14) ≤ 1.0 且 Peak ≤ -1.0` |
| Apple Music | -16.0 LUFS | -1.0 dBTP | `abs(实际+16) ≤ 1.0 且 Peak ≤ -1.0` |
| 广播 (EBU R128) | -23.0 LUFS | -1.0 dBTP | `abs(实际+23) ≤ 1.0 且 Peak ≤ -1.0` |
| 自定义 | 用户设定 | 用户设定 | 实时显示 Delta |

→ 前端增加目标平台切换器；后端 target_lufs/ceiling_db 可任意设置。

---

## 4. AeroTone 去痕重放模块

### 4.1 功能清单（独立应用版）

| 功能 | 优先级 | 描述 |
|---|---|---|
| **本地文件选择** | P0 | 同母带模块；支持 MP3/WAV/FLAC/AAC/OGG，≤500MB |
| **音频库目录浏览** | P0 | 从系统设置配置的音频库目录树形浏览 |
| **自定义文件夹批量扫描** | P0 | 任意本地目录（用户授权选择）批量创建任务，支持递归，支持扩展名过滤 |
| 5 种系统预设 | P0 | Subtle De-AI / Vintage Radio / Lo-Fi Tape / Studio Room / Clean Release |
| 用户自定义模板 | P0 | CRUD + 导入/导出 JSON |
| 6 级 DSP 信号链 | P0 | HP → LP → Distortion → Flutter(Chorus) → IR Convolution → Noise → Limiter |
| IR 脉冲响应库 | P0 | **内置 IR 库**（static/ir_samples）+ **用户自定义 IR 目录**（系统设置中配置），按分类展示 |
| IR 混响混合比例 | P0 | ir_mix [0.0, 1.0] |
| 元数据物理擦除 | P0 | soundfile 裸 PCM 读写 + FFmpeg `-map_metadata -1`（彻底剥离） |
| 输入/输出统计对比 | P0 | Peak/RMS/LUFS 近似/-20dB 带宽/采样率 对比表 |
| 处理进度回调 | P0 | 8 步进度回调 |
| **导出到本地目录** | P0 | 输出目录 + 命名规则 |

### 4.2 DSP 参数规范（同 v1.0，保持不变，略）

### 4.3 系统预设定义（同 v1.0，保持不变，略）

### 4.4 IR 脉冲响应库分类（桌面版增强：用户自定义目录）

| Category | 来源 | 说明 |
|---|---|---|
| `synthetic` | 应用内置（`static/ir_samples/` 根） | studio_monitor / vintage_radio / cassette_tape / small_room |
| `cc0_cabinet` | 应用内置（`static/ir_samples/cc0_public_domain/`） | 4 种箱体 IR |
| `user_custom` | 用户在系统设置中配置的 IR 目录 | 任意用户自有 IR（支持子目录递归） |

---

## 5. 任务中心（独立应用版改造）

### 5.1 任务生命周期状态机

```
PENDING (已入队)
  │
  ▼
PROCESSING (处理中) ──用户取消──► CANCELLED
  │
  ├──成功──► COMPLETED
  └──失败──► FAILED
```

### 5.2 任务列表筛选维度
- 状态：全部 / Pending / Processing / Completed / Failed / Cancelled
- 模块：Mastering / AeroTone / 全部
- 时间范围：今天 / 本周 / 本月 / 自定义
- 搜索：按文件名/任务标题模糊匹配
- 排序：`created_at DESC`（默认）/ `created_at ASC` / 耗时
- 分页：本地 SQLite，默认 50 条/页

### 5.3 任务操作
| 操作 | 触发条件 | 说明 |
|---|---|---|
| 打开输出目录 | COMPLETED | 调起 Finder（macOS）/ Explorer（Windows）定位到输出文件夹 |
| 播放原始 / 处理后 | COMPLETED | 使用系统默认播放器打开，或内嵌播放器 |
| 重试 | COMPLETED / FAILED / CANCELLED | 克隆为新任务（参数 + 输入路径不变） |
| 删除任务记录 | 任何终态 | 删除 DB 记录，可选"同时删除输出文件" |
| 取消 | PENDING / PROCESSING | 中断 DSP 进程 |
| 导出任务清单 | - | 选中多条 → 导出 CSV/JSON |

---

## 6. 模板中心（独立应用版：支持导入导出）

### 6.1 双层模板架构

| 层级 | 存储位置 | 作用域 | 可否编辑 | 导入导出 |
|---|---|---|---|---|
| System | 代码常量（templates.py → 前端 constants） | 全局只读 | 否 | - |
| User | 本地 SQLite（`templates` 表） | 本机全用户 | 是（CRUD） | ✅ JSON 单条或批量 |

### 6.2 模板参数合并策略（同 v1.0，略）

### 6.3 模板导入/导出格式

```json
{
  "version": 1,
  "exported_at": "2026-09-02T00:00:00Z",
  "app": "AirTone Studio",
  "templates": [
    {
      "module": "smart_mastering" | "aerotone",
      "name": "My Streaming Preset",
      "payload": { "...": "..." }
    }
  ]
}
```

---

## 7. 系统设置模块（桌面端新增）

### 7.1 设置项总表

| 分类 | 字段 | 类型 | 默认值 | 说明 |
|---|---|---|---|---|
| **📁 目录** | `audio_library_dirs` | `string[]`（多路径） | `[]` | 音频库根目录列表，作为"作品库"浏览入口 |
| | `default_output_dir` | `string` | `~/Music/AirToneStudio/Output` | 任务默认输出根目录 |
| | `output_subdir_pattern` | `string` | `{title}_{task_id_short}` | 子目录命名变量：`{title}` `{date}` `{time}` `{task_id}` `{task_id_short}` `{module}` |
| | `custom_ir_dirs` | `string[]` | `[]` | 用户自定义 IR 脉冲响应目录 |
| | `temp_dir` | `string` | 系统临时目录 + `AirToneStudio` | 临时文件目录（normalized/shaped WAV） |
| | `temp_cleanup_policy` | `"never"`\|`"immediately"`\|`"days_n"` | `"days_7"` | 中间文件清理策略 |
| **⚙️ 引擎** | `concurrency` | `number` [1, N] | `min(2, CPU_cores/2)` | 并行处理任务数 |
| | `ffmpeg_path` | `string` | 内置 ffmpeg（随包） | FFmpeg 可执行文件路径；可指定系统版以启用硬件加速 |
| | `ffprobe_path` | `string` | 内置 ffprobe | 同上 |
| | `pedalboard_model_dir` | `string` | 应用内置路径 | Pedalboard 资源（如需要） |
| | `basic_pitch_model_path` | `string` | 应用内置 / 首次运行时下载 | basic-pitch `ICASSP_2022_MODEL_PATH` 等价模型 |
| | `enable_hw_accel` | `boolean` | `false` | 启用 VideoToolbox / NVENC（仅编码加速，DSP 仍为 CPU） |
| **🎨 外观** | `theme` | `"dark"`\|`"light"`\|`"system"` | `"system"` | 主题 |
| | `language` | `"zh-CN"`\|`"en-US"` | 跟随系统或 `zh-CN` | UI 语言 |
| | `font_scale` | `number` [0.8, 1.4] | `1.0` | 字体缩放（高分屏友好） |
| | `launch_at_login` | `boolean` | `false` | 开机自启 |
| | `minimize_to_tray` | `boolean` | `false` | 最小化到托盘（后台处理继续） |
| **💾 数据** | `db_path` | `string` | `~/Library/Application Support/AirToneStudio/data.db`（macOS） | SQLite 数据库位置 |
| | `auto_backup_db` | `boolean` | `true` | 每日自动备份 db → 输出目录下 `.backup/` |
| | `log_level` | `"debug"`\|`"info"`\|`"warn"`\|`"error"` | `"info"` | 日志级别 |
| **⌨️ 快捷键**（P2） | `hotkeys` | `Record<string, string>` | 预设键位 | 开始处理 / 取消任务 / 打开输出目录 等 |
| **ℹ️ 关于** | - | - | - | 版本号、FFmpeg 版本、依赖自检、一键生成诊断包（zip 日志+设置） |

---

## 8. 用户交互与界面规范

### 8.0 设计语言：Sony Industrial Design Style（对齐 Melosian）

#### 8.0.1 色彩令牌体系（Amber 琥珀金主色）

AirTone Studio 与 Melosian AI Director 共享完整的语义化颜色体系，所有组件均使用 CSS 变量令牌，不硬编码颜色。切换 `[data-theme="dark"]`：

| 令牌 | 值 | 说明 |
|---|---|---|
| `--bg-base` | `#050505` | 全局最深背景（侧栏底） |
| `--bg-primary` | `#0b0b10` | 面板底色（卡片/导航背景） |
| `--bg-secondary` | `#0f172a` | 主工作区底色 |
| `--bg-elevated` | `#111827` | 浮出面板/弹窗底色 |
| `--bg-hover` | `#111827` | 悬停态背景 |
| `--border-primary` | `#1f2937` | 主边框色（面板外框） |
| `--border-subtle` | `#111827` | 细分隔线（列表行等） |
| `--text-primary` | `#ffffff` | 标题/关键数值 |
| `--text-secondary` | `#e5e7eb` | 正文主文本 |
| `--text-tertiary` | `#cbd5e1` | 辅助说明文本 |
| `--text-muted` | `#94a3b8` | 小字/标签/禁用态 |
| **`--accent` | **`#f59e0b`** | **🅾️ 琥珀金强调色（与 Melosian 统一）** |
| `--accent-bg` | `rgba(245, 158, 11, 0.14)` | 强调色半透明背景（Tag/Badge） |
| `--accent-border` | `rgba(245, 158, 11, 0.32)` | 强调色边框（选中态） |
| `--accent-text` | `#fcd34d` | 强调色文本（链接/小标题） |
| `--success` / `--success-bg` | `#34d399` / `rgba(52, 211, 153, 0.12)` | 成功态（完成/已保存） |
| `--error` / `--error-bg` | `#fb7185` / `rgba(251, 113, 133, 0.12)` | 错误态（失败） |
| `--warning` / `--warning-bg` | `#f59e0b` / `rgba(245, 158, 11, 0.14)` | 警告态（处理中/取消确认） |
| `--info` / `--info-bg` | `#22d3ee` / `rgba(34, 211, 238, 0.12)` | 信息态（提示） |
| `--nav-active-bg` | `rgba(34, 211, 238, 0.16)` | 侧栏激活项背景（蓝青色半透明，与 Melosian 一致） |
| `--btn-primary-bg` / `--btn-primary-text` | `#f59e0b` / `#050505` | 主按钮（琥珀白底+黑字） |
| `--selection-bg` | `rgba(34, 211, 238, 0.28)` | 选中文本高亮（青蓝色） |

亮色主题 `[data-theme="light"]`（iMerl 模式）复用 Melosian 既有主题令牌（`#3b82f6` 蓝系），不额外定义。

#### 8.0.2 字体与字号层级

```
标题：     Inter (font-sans) / 数字代码 JetBrains Mono (font-mono)

📌 标签小字：font-mono text-[10px] uppercase tracking-widest（最常用，用于 SECTION 标签/EN 副标
   例：智能母带 / SMART MASTERING
📌 正文：    text-sm（14px） text-[var(--text-secondary)]
📌 辅助：   text-xs（12px） text-[var(--text-tertiary)]
📌 段落标题：text-lg font-medium text-[var(--text-primary)]
📌 页面大标题：text-3xl font-light tracking-tight text-[var(--text-primary)]
```

#### 8.0.3 圆角与边框

| 场景 | 圆角值 |
|---|---|
| 方按钮 / 细边框输入框 | `rounded-none` |
| 普通按钮 / 输入 / Slider 轨道 | `rounded-md`（6px） |
| 面板 / 卡片 / 弹窗 | `rounded-lg` ～ `rounded-xl` |
| Toast / 状态浮窗 / 自动生成进度卡片 | `rounded-2xl` |
| 徽章 / Tag | `rounded-full` |

全局边框统一使用 `1px solid var(--border-primary)`，无阴影（工业极简，阴影仅用于浮层）。

#### 8.0.4 全局布局骨架（对齐 Melosian WorkflowNav）

```
┌──────────────────────────────────────────────────────────────────────┐
│  ┌──────────────┐                                                     │
│  │ w-72 固  │  主工作区（overflow-hidden，内部 flex-col）                   │
│  │ 定侧栏   │  ┌───────────────────────────────────────────────┐ │
│  │          │  │ 顶栏（面包屑 + 搜索 + 通知 + 头像菜单）       │ │
│  │ Logo     │  ├───────────────────────────────────────────────┤ │
│  │ 返回链接 │  │                                               │ │
│  │ 当前项目 │  │  可拆分面板（react-resizable-panels）          │ │
│  │ / 用户信  │  │  • 创建页：左输入区 | 中参数区 | 右参数说明       │ │
│  │ 息       │  │  • 详情页：左播放器 | 中分析图表 | 右参数     │ │
│  │          │  │                                               │ │
│  │ 模块导  │  │  │                                               │ │
│  │ 航       │  │                                               │ │
│  │ (激活   │  │                                               │ │
│  │  左白边 │  │                                               │ │
│  │  + 浅  │  │                                               │ │
│  │  蓝底)  │  │                                               │ │
│  │          │  └───────────────────────────────────────────────┘ │
│  │          │                                                     │
│  │ 底部快  │                                                     │
│  │ 捷设置   │                                                     │
│  │ (主  │                                                     │
│  │ 题/帮  │                                                     │
│  │  助/设置 │                                                     │
│  │  /账户)  │                                                     │
│  └──────────────┘                                                     │
└──────────────────────────────────────────────────────────────────────┘
```

- 侧栏激活项使用 **左边框 `border-l-2 border-[var(--text-primary)]**（白色，不是 amber，对齐 Melosian）+ `bg-[var(--nav-active-bg)]`
- 所有侧栏项默认 `text-[var(--text-tertiary)]`，hover → `text-[var(--text-secondary)] bg-[var(--nav-hover-bg)]`
- 主工作区内的面板之间使用 `react-resizable-panels`，用户可拖拽调整比例，比例记忆到 localStorage

#### 8.0.5 常用组件样式模式

| 组件 | 样式模式 |
|---|---|
| **Section 折叠面板 | 顶部 `CollapsibleSection`：左侧小标签（font-mono text-[10px] uppercase tracking-widest）+ 大标题 + 右箭头 |
| **参数 Slider** | Slider + 右侧数字输入框 + 下方范围文字（air_db: 2.0 dB [0.0 ~ 5.0]） |
| **预设卡片** | `border border-[var(--border-primary)] bg-[var(--bg-primary)] hover:border-[var(--accent-border)] hover:bg-[var(--accent-bg)]`；选中态加 `ring-1 ring-[var(--accent)]` |
| **状态徽章** | `StatusBadge`：dot + 文字，使用 success/error/warning/info 四色背景+文字对 |
| **操作按钮 CTA Bar** | 页面底部 `sticky bottom-0 z-20 border-t border-[var(--border-primary)] bg-[var(--bg-primary)]/95 backdrop-blur px-6 py-4`，左右分栏放「取消 / 开始处理」 |
| **空状态** | 大图标（lucide）+ 标题 + 辅助说明 + 主按钮，居中显示 |
| **进度步骤条** | 横向 Step Dots（圆形+连线，参考 Onboarding ProgressDots 风格 |

---

### 8.1 页面路由结构（React Router DOM 7，BrowserRouter · 单机无登录）

```
/                                   → 🏠 工作台（Dashboard：Hero+KPI+最近任务）
/mastering                          → 🎵 智能母带创建页（输入 + 可折叠参数面板 + 底部 CTA）
/mastering/tasks                    → 母带任务列表（筛选/搜索/批量操作）
/mastering/tasks/:taskId            → 母带任务详情（可拆分三栏：播放器 / 分析 / 参数）
/mastering/templates                → 母带模板管理（CRUD + 导入导出 JSON）
/aerotone                           → 🎛️ AeroTone 创建页（输入 + DSP 链 + IR 选择）
/aerotone/tasks                     → AeroTone 任务列表
/aerotone/tasks/:taskId             → AeroTone 任务详情（A/B 对比播放器 + 统计对比）
/aerotone/templates                 → AeroTone 模板管理
/aerotone/ir-library                → IR 库浏览（Tab：内置 / 我的上传 / 自定义目录扫描）
/templates                          → 📑 统一模板中心（跨模块聚合）
/settings                           → ⚙️ 通用设置（Tab：目录 / 引擎 / 外观 / 通知 / 数据 / 关于）
```

### 8.2 核心页面要素

#### 8.2.1 🏠 工作台 Dashboard（对齐 Melosian ProjectHub 布局）

1. **顶部 Header**：左=大标题「工作台 / DASHBOARD」(双行中英文) + 辅助说明 + KPI 标签条（N 个任务 / 今日完成 / 累计输出）
2. **右上操作栏**：新建母带 + 新建 AeroTone + 通知铃铛 + 🔧 设置齿轮按钮（跳转 /settings，无需头像下拉菜单）
3. **Hero 大卡（左大 + 右侧信息区」
   • 左：继续最近任务 / 新建引导
   • 右：最近 3 个快速入口 + 本地磁盘占用进度条（输出目录）
4. **可折叠 Section 最近任务表（10 条，带状态徽章/重试/取消/打开输出目录）**
5. **快速模板（Template Quick Access）：横向滚动卡

#### 8.2.2 ⚙️ 通用设置页（Tabs 导航）
- Tab 导航：`目录 / 引擎 / 外观 / 通知 / 数据 / 关于`
- **目录 Tab**：默认输出根目录 + 子目录命名规则预览 + Melosian 素材根目录(P1) + 自定义 IR 目录 + 临时文件清理策略
- **引擎 Tab**：并发任务数 Slider（1 ~ CPU/2）+ IR 卷积模式切换（稳定/纯 TS）+「运行诊断测试」按钮（生成 1s 白噪声 → 母带+AeroTone → 与内置锚点 MD5 对比）+ 打开 Finder/资源管理器定位数据库文件
- **外观 Tab**：主题切换按钮（Melosian Dark / iMerl Light / 跟随系统，图标按钮） + 语言选择（zh-CN/EN/JA） + 字体缩放 Slider，实时预览
- **通知 Tab**：浏览器 Notification 开关（授权后任务完成系统级弹框），无邮件通知
- **数据 Tab**：导出任务历史（JSON/CSV）、清空历史（二次确认）、导出诊断包 zip
- **关于 Tab**：版本号、NestJS/Node/FFmpeg 版本、一键检查更新（可选联网）
- **🔒 内网保护**：放在「关于 Tab」底部的折叠项「高级」中：API Key 输入框（空=关闭鉴权；非空=所有请求 Header 必须带 `X-AirTone-Api-Key: <配置值>`，用于把 AirTone 暴露给家庭局域网 / 公网反代时保护）

#### 8.2.3 创建页 → 音频输入选择器（三选一）
1. **拖拽区**：大拖放面板（虚线边框 + 中央大图标 + 小字支持 MP3/WAV/FLAC/AAC/OGG，≤ 500MB / 单文件，批量不限数量）
2. **从本地目录选择**（P1：Melosian 素材目录联动）：左侧目录树（从设置的「Melosian 素材根目录」作为起点懒加载，按项目名→剧集名→音频文件的层级展开；不设根目录=空，提示去设置页配置）
3. **浏览按钮**：标准 Web 文件选择器（支持多文件批量）
4. AeroTone 额外项：批量输入区下方「扫描本地文件夹」按钮 → 弹出 FolderPicker（浏览器原生 showDirectoryPicker API）→ 显示扫描到的文件清单 + 确认批量入队

---

---

## 9. 非功能性需求（单机零登录 · 本地优先 B/S）

### 9.1 性能指标（Node.js 22 LTS 基准 · MBP M2 / 8 Core）

| 指标 | P0（FFmpeg 兜底） | P1（纯 TS DSP 替换） | 说明 |
|---|---|---|---|
| 3min 音频：母带总耗时 | ≤ 50s | ≤ 40s | P0：FFmpeg loudnorm 双 pass + ebu-r128 |
| 3min 音频：AeroTone 总耗时 | ≤ 30s | ≤ 22s | P0：FFmpeg aconvolve/aecho；P1：IR 卷积 FFT OLA 纯 TS |
| pkg 单二进制冷启动到可操作 | ≤ 3.5s | - | 内置前端 dist → 127.0.0.1:4000 → 自动打开默认浏览器 |
| 浏览器端内存占用 | ≤ 700 MB | ≤ 600 MB | Howler.js 缓冲卸载 + 切页释放 |
| BullMQ Worker 并发（单机默认） | replicas=2 | replicas=2 | 不装 Redis 默认用内存队列（BullMQ in-memory），装 Redis 可扩到 4+ |
| API 首屏 P95 响应 | ≤ 300ms | ≤ 200ms | SQLite WAL 模式 + 内存热点缓存 |
| 24 小时批量任务稳定性 | 无内存泄漏 | 无内存泄漏 | 每完成 10 个任务显式执行 `global.gc()` 触发 + FFmpeg subprocess 进程回收检查 |

### 9.2 安全与合规（本地单机 · 默认零鉴权）
- ✅ **默认零鉴权**：绑定 `127.0.0.1`（仅本机访问），无需密码/注册/Token。
- 📍 **内网保护可选开关**：用户可在设置页「高级」里设置 `API_KEY` 环境变量或 UI 配置访问密钥；**非空时所有请求（HTTP + WebSocket 握手 URL 参数）必须带 `X-AirTone-Api-Key: <值>` Header，否则返回 401**——用于部署在工作室 NAS/内网时防其他成员误触。
- 🛡️ **路径穿越与对象存储 Key 校验**：所有写文件操作 sanitize()，禁止 `..` / 非 UTF-8 / 绝对路径逃逸。
- 🚫 **默认不联网**：基础功能 100% 本地运行；仅「关于 → 检查更新」为可选项，用户首次手动授权后才可访问远端版本检查接口（可在高级项永久关闭）。
- 🗂️ **隐私与数据删除**：设置页一键导出任务历史 JSON/CSV、一键清空任务+输出目录（二次确认），无任何遥测 / 埋点 / 使用数据上传。
- 🛑 **CORS 严格限制**：默认 `Access-Control-Allow-Origin: http://127.0.0.1:4000, http://localhost:4000`；开内网保护模式时可追加允许列表。

### 9.3 跨平台支持
- **浏览器访问（主入口，全平台通用）**：Chrome 120+ / Safari 17+ / Edge 120+ / Firefox 122+。
- **桌面单二进制双击即用（@yao-pkg/pkg，与 Melosian 同款）**：
  - 首发 macOS 12+（Universal Binary：x64 + arm64）—— `airtone-server`
  - 随后 Windows 10/11 x64 —— `airtone-server.exe`
  - Linux 社区支持：Ubuntu 20.04+ / Debian 11+ 单二进制 tar.gz
- **Docker 一键部署（工作室/内网）**：`docker-compose up -d`，暴露 4000 端口 + 可选 API Key 保护。

### 9.4 Melosian 生态一致性（无 SSO，本地目录级互通）
- **UI 令牌 100% 同步**：Amber #f59e0b 强调色、侧栏激活 `border-l-2` 白边 + 青蓝半透明底色、组件圆角/间距/字体层级 —— 与 Melosian 同一套 CSS 变量，未来可抽 npm 包共享。
- **目录级素材互通（P1）**：设置页配置「Melosian 素材根目录」→ AirTone 「从目录选择」起点与 Melosian 导演工作台本地素材 100% 同源，音频处理完可一键写入配置的「Melosian 导入输出目录」，不依赖 SSO 账号。
- **文件级模板互通**：模板导出 JSON 文件格式与 Melosian 创作者模板包兼容，未来两产品的模板中心可以互相导入。
- **打包链路一致**：与 Melosian AI Director 同款 `@yao-pkg/pkg` 打包脚本 + macOS notarytool 公证流程，共享 CI/CD 签名流水线。

---

## 10. 里程碑规划（单机零登录 · 全 TypeScript B 方案）

| 阶段 | 周期 | 交付内容 |
|---|---|---|
| **P0 - MVP Web 单机闭环** | **3 周**（去登录后工期从 3.5 缩到 3 周） | ① 全 TS Monorepo：pnpm workspace + packages/shared（Zod DTO 前后端零重复）<br>② 前端 Radix+CVA 基础组件库 + Sony Industrial 主题 tokens 三套 CSS<br>③ NestJS + SQLite + BullMQ（内存队列·单机免装 Redis 也能跑）<br>④ 🔧 **Simple Auth Guard**（可选 API Key Header；默认空=免鉴权，无 JWT 无注册页无 cookie）<br>⑤ 母带 + AeroTone 两大模块（拖拽上传/本地 showDirectoryPicker 批量 → 入队 → 处理 → 下载 → Finder 打开目录）DSP 全部 fluent-ffmpeg 兜底<br>⑥ Dashboard + 任务中心（跨模块筛选/批量操作）+ 模板 CRUD 导入导出<br>⑦ 设置页 6 Tab：目录 / 引擎 / 外观 / 通知 / 数据 / 关于 · 含内网保护 API Key 高级项<br>⑧ 诊断 API + selftest 锚点 MD5（引擎音质回归基线）<br>⑨ Dockerfile + docker-compose + ✅ @yao-pkg/pkg 打包 macOS/Windows 单二进制 airtone-server |
| **P1 - 纯 TS DSP 替换 + Melosian 目录互通** | 2 周 | ① 纯 TS DSP 替换：母带动态塑形 + AeroTone HP/LP/BP/失真/限幅<br>② 纯 TS DSP 替换：Chorus LFO + IR FFT OLA 卷积（双盲 95% 通过 + 3 分钟 ≤ 8s）<br>③ 曲谱生成：@spotify/basic-pitch + music21j 五线谱+简谱 PDF/PNG<br>④ IR 拖拽上传 + 自定义目录扫描 + 预览试听<br>⑤ 📁 Melosian 目录互通：设置根目录 → 创建页目录树懒加载 → 输出一键写回 Melosian 导入目录<br>⑥ IRSelector Tab：内置 / 我的上传 / 自定义目录扫描 |
| **P2 - 高级 & 发行级** | 2 周 | ① React Flow DSP 链可视化编辑器 + 15s BullMQ 高优先级预览<br>② Docker/内网部署文档：反代 + API Key 内网保护最佳实践<br>③ macOS 签名 notarytool 公证 + Windows EV Code Sign MSIX（与 Melosian 流水线一致）<br>④ 自动更新（Squirrel：可选联网 · 默认关闭）<br>⑤ 多语言日本語 JA + 简体/英文 UI 100% 覆盖<br>⑥ AssemblyScript WASM DSP 性能优化：追平 Python numpy 版 |

---

## 10. 里程碑规划（独立应用版）

| 阶段 | 周期 | 交付内容 |
|---|---|---|
| **P0 - 桌面 MVP 闭环** | 3 周 | Python 本地服务 + PyWebView 壳 + 两大模块本地文件输入/处理/下载 + 任务中心 + 系统设置（目录/输出/引擎） |
| **P1 - 体验与增强** | 2 周 | 用户模板导入导出、响度报告多平台目标、曲谱生成、IR 自定义目录、音频库树浏览、批量文件夹扫描 |
| **P2 - 高级 + 打包** | 2 周 | 可视化 DSP 链、快捷键、托盘后台处理、macOS 签名+公证（Developer ID）、Windows MSIX 签名安装包、诊断包导出、自动更新框架（Sparkle/WinSparkle） |
