# AirTone Studio · 智能母带预设模版

> 模块：智能母带（Smart Mastering） · 纯 TS 处理链：EQ → 齿音消除 → 压缩器 → loudnorm(EBU R128) → 限幅器
> 本文档与 `mastering-presets.json` 数据同步，字段定义见 [mastering.dto.ts](../packages/shared/src/mastering.dto.ts)，EQ 实现见 [mastering-chain.ts](../apps/api/src/dsp/mastering-chain.ts)。

## 一、预设总览（12 个）

| preset | label_en | 中文 | 适用场景 |
|---|---|---|---|
| `default` | DEFAULT | 默认均衡 | 全能平衡；流媒体发行首选 |
| `pop_bright` | POP BRIGHT | 流行亮眼 | 高频提亮、人声靠前 |
| `hiphop_punch` | HIPHOP PUNCH | 嘻哈重击 | 低频扎实、动态收束 |
| `warm_vintage` | WARM VINTAGE | 温暖复古 | 磁带模拟、中频饱满 |
| `vocal_focus` | VOCAL FOCUS | 人声优先 | 播客/有声书场景 |
| `punch_drums` | PUNCH DRUMS | 鼓点冲击 | EDM / 电子舞曲 |
| `cinematic_huge` | CINEMATIC | 电影宏大 | 超低频 + 宽声场 |
| `classical_balance` | CLASSICAL | 古典平衡 | 低动态、高保真 |
| `rock_arena` | ROCK ARENA | 竞技场摇滚 | 中频饱满、双吉他清晰、保留鼓的冲击 |
| `metal_tight` | METAL TIGHT | 金属紧实 | 低频收紧、高频锋利、瞬态不糊 |
| `acoustic_folk` | ACOUSTIC FOLK | 民谣原声 | 自然动态、琴体共鸣 |
| `jazz_club` | JAZZ CLUB | 爵士现场 | 接近无压缩、保留乐器呼吸 |

> **2026-12-06 修订**：修复积分响度少算 3 dB 的声道求平均问题（`dsp/lufs.ts`）；`ceiling_db` 默认由 -2.0 改为 -1.0 并取消强制收紧；限幅释放 60→200 ms；压缩器映射放缓；`makeup_gain_db` 统一归零。预设新增 `rock_arena`/`metal_tight`/`acoustic_folk`/`jazz_club`。

## 二、每个预设的详细参数

| preset | air_db | dynamic_amount | makeup_gain_db | eq_low_shelf | eq_mid_peak | eq_high_shelf | deesser |
|---|---|---|---|---|---|---|---|
| `default` | 1.5 | 25 | 0.0 | 0.0 | 0.0 | 0.5 | ✅ |
| `pop_bright` | 1.5 | 30 | 0.0 | 0.0 | 1.0 | 2.0 | ✅ |
| `hiphop_punch` | 1.0 | 35 | 0.0 | 2.0 | -0.5 | 0.5 | ❌ |
| `warm_vintage` | 0.5 | 15 | 0.0 | 1.5 | -1.5 | -1.0 | ✅ |
| `vocal_focus` | 2.5 | 30 | 0.0 | -1.5 | 3.0 | 1.5 | ✅ |
| `punch_drums` | 0.5 | 30 | 0.0 | 4.0 | 0.0 | 1.0 | ❌ |
| `cinematic_huge` | 1.5 | 35 | 0.0 | 3.5 | -1.0 | 1.5 | ✅ |
| `classical_balance` | 1.0 | 10 | 0.0 | 0.5 | 0.5 | 0.5 | ❌ |
| `rock_arena` | 1.5 | 25 | 0.0 | 0.5 | 0.5 | 1.0 | ✅ |
| `metal_tight` | 2.0 | 20 | 0.0 | 1.0 | 0.0 | 1.0 | ✅ |
| `acoustic_folk` | 1.5 | 10 | 0.0 | 0.5 | 0.5 | 1.0 | ❌ |
| `jazz_club` | 1.0 | 8 | 0.0 | 0.5 | 0.0 | 0.5 | ❌ |

## 三、每个预设的专属 EQ 曲线

后端在通用三段均衡之上，叠加预设专属 EQ（格式：`类型 频率Hz / Q / 增益dB`）：

| preset | 专属 EQ |
|---|---|
| `default` | peaking 110Hz/Q1.0/+1.5 · peaking 2500Hz/Q1.0/+1.0 · peaking 9500Hz/Q0.8/+1.5 |
| `pop_bright` | peaking 2800Hz/Q1.2/+3.5 · peaking 6500Hz/Q1.0/+2.5 · peaking 12000Hz/Q0.7/+4.0 |
| `hiphop_punch` | peaking 60Hz/Q0.8/+4.0 · peaking 120Hz/Q0.9/+3.0 · peaking 3000Hz/Q1.2/-2.0 · peaking 9000Hz/Q0.8/+1.5 |
| `warm_vintage` | lowpass 12000Hz · peaking 120Hz/Q1.0/+3.0 · peaking 300Hz/Q1.0/+2.0 · peaking 2500Hz/Q1.2/-2.5 |
| `vocal_focus` | highpass 90Hz · peaking 200Hz/Q1.0/-2.0 · peaking 2500Hz/Q1.5/+4.0 · peaking 5000Hz/Q1.2/+3.0 · peaking 9000Hz/Q0.9/+1.5 |
| `punch_drums` | peaking 55Hz/Q0.8/+5.0 · peaking 150Hz/Q0.9/+3.5 · peaking 3500Hz/Q1.2/-2.0 · peaking 8000Hz/Q0.9/+2.0 |
| `cinematic_huge` | peaking 35Hz/Q0.7/+4.0 · peaking 110Hz/Q0.9/+3.0 · peaking 1000Hz/Q1.2/-2.5 · peaking 7000Hz/Q0.7/+2.5 |
| `classical_balance` | highpass 28Hz · peaking 80Hz/Q0.9/+1.5 · peaking 2000Hz/Q1.0/+1.0 · peaking 9000Hz/Q0.8/+1.0 |

## 四、目标平台响度规范

| 平台 | target_lufs | ceiling_db | 声道 |
|---|---|---|---|
| Spotify | -14 | -1.0 | 2 |
| Apple Music | -16 | -1.0 | 2 |
| YouTube | -14 | -1.0 | 2 |
| 短视频（抖音/视频号） | -14 | -0.8 | 2 |
| 广播电视 EBU R128 | -23 | -1.0 | 2 |
| 播客 (Audible) | -16 | -1.0 | 1 |
| 自定义 | -14 | -1.0 | 2 |

## 五、字段说明与取值范围

| 字段 | 含义 | 范围 | 默认 |
|---|---|---|---|
| `preset` | 预设标识（12 选 1） | enum | `default` |
| `air_db` | 高频空气感（12kHz highshelf） | 0 ~ 5 dB | 1.5 |
| `dynamic_amount` | 动态压缩强度（阈值 -16~-8 dB / 比率 1.2~2.8:1 / 启动 20~40 ms） | 0 ~ 100 % | 25 |
| `makeup_gain_db` | 补偿增益（已废弃，响度闭环会自动补，保持 0） | 0 ~ 6 dB | 0 |
| `target_lufs` | 目标集成响度 | -24 ~ -5 LUFS | -14 |
| `ceiling_db` | 真峰值上限（不再被内部强制收紧到 -2.0） | -2 ~ -0.1 dBTP | -1.0 |
| `eq_low_shelf_db` | 低频均衡（200Hz shelf） | -6 ~ 6 dB | 0.0 |
| `eq_mid_peak_db` | 中频均衡（2000Hz peak） | -6 ~ 6 dB | 0.0 |
| `eq_high_shelf_db` | 高频均衡（8000Hz shelf） | -6 ~ 6 dB | 0.5 |
| `enable_deesser` | 齿音消除（6kHz 交叉 / -30dB / 3:1） | bool | true |
| `enable_sheet_music` | 曲谱转谱（MIDI + 五线谱 PDF） | bool | false |

## 六、处理链顺序

```
EQ（预设专属 + 低频/中频/高频三段均衡 + 空气感）
  → 齿音消除（enable_deesser）
  → 压缩器（dynamic_amount / makeup_gain_db）
  → loudnorm（集成 LUFS 归一化到 target_lufs）
  → 限幅器（ceiling_db）
```
