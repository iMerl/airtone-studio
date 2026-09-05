# CC0 / Public Domain Impulse Responses (IR)

本目录下所有 `.wav` 文件均从**明确声明为 CC0 1.0 Universal 或 Public Domain**
（贡献者放弃全部版权，允许商用、修改、再分发，无需署名）的来源下载。

---

## Source Catalog (来源明细)

### 1) 0xFX Cabinet IR (bundled) — Public Domain (released by zoyd)

-   **Upstream repo:** https://github.com/averagenative/0xFX/tree/master/resources/ir/bundled
-   **Origin:** musical-artifacts.com/artifacts/252 — "650 Assorted Cabinet Impulses"
-   **License:** Public Domain (original contributor `zoyd` explicitly released the pack into the public domain). 0xFX redistributes 4 files here unchanged and mirrors the README provenance.
-   **Files in this directory:**
    -   `cab_1x12_open.wav`     → Cambridge 1x12 open-back cabinet
    -   `cab_2x12_closed.wav`   → Allston 2x12 closed cabinet
    -   `cab_4x12_straight.wav` → Northbridge 4x12 straight cabinet
    -   `cab_4x12_slant.wav`    → Worcester 4x12 slant stack cabinet

### 2) soundspool.com real-world IR (延遲擴展 / not yet downloaded)

-   **Site:** https://soundspool.com/ (every asset is explicitly tagged CC0 Public Domain).
-   **Planned files (WIP):** `room_chamber_stereo.wav`, `room_small_bedroom.wav`, `monitor_living_room_speakers.wav`.
-   These require browser-based click-through download because Soundspool hides the asset URL behind a click button. They can be added later; the 4 cabinet IRs plus the 4 synthetic IRs in the parent directory already cover the 8-tone default palette for AeroTone DSP.

---

## Usage (使用说明)

Load any `*.wav` in this folder directly via:

```python
from pedalboard import Pedalboard, Convolution

board = Pedalboard([
    Convolution(
        impulse_response_filename="modules/aerotone/static/ir_samples/cc0_public_domain/cab_2x12_closed.wav",
        mix=0.32,
    ),
])
```

**No attribution required, no royalty.** The CC0/Public-Domain terms permit commercial release, derivative work, re-distribution, and inclusion in SaaS / server-side DSP pipelines. If you re-distribute the raw WAVs outside this project we encourage you to keep this LICENSE file alongside them so downstream recipients also know the provenance.

---

## Validation (时域/频域校验快照)

Captured 2026-07-29 at AeroTone DSP module bootstrap:

| File                          | Shape   | SR    | Dur(s) | Peak  | RMS     | RMS-T30 (ms) | -20 dB bandwidth (Hz) |
|-------------------------------|---------|-------|--------|-------|---------|-------------|-----------------------|
| cab_1x12_open.wav             | 743x2   | 44100 | 0.017  | 1.000 | 0.08359 | 15          | 59 ~ 4,867             |
| cab_2x12_closed.wav           | 877x2   | 44100 | 0.020  | 1.000 | 0.08736 | 15          | 50 ~ 5,280             |
| cab_4x12_straight.wav         | 832x2   | 44100 | 0.019  | 1.000 | 0.09320 | 15          | 53 ~ 5,512             |
| cab_4x12_slant.wav            | 800x2   | 44100 | 0.018  | 1.000 | 0.08550 | 15          | 55 ~ 5,788             |

All files are PCM-16 WAV (stereo), sample-rate matched to 44.1 kHz, peak-normalised. They drop directly into `pedalboard.Convolution` without resampling.
