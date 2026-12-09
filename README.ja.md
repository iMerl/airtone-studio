# AirTone Studio

> **スタンドアロン / イントラネット向け音声制作・配信ワークステーション** — スマートマスタリング、AeroTone 音色強化、ステム分離、オフライン歌詞文字起こし、AI 音楽フォレンジック、グローバル DSP 配信

[简体中文](README.md) · [English](README.en.md) · [日本語](README.ja.md)

![Version](https://img.shields.io/badge/version-0.3.1-amber)
![Architecture](https://img.shields.io/badge/architecture-B%2FS-amber)
![Stack](https://img.shields.io/badge/stack-TypeScript-amber)
![License](https://img.shields.io/badge/license-EULA%20v1.0.0-amber)
![Platform](https://img.shields.io/badge/platform-Desktop%20%7C%20Intranet-amber)

---

## 概要

AirTone Studio は、AIGC クリエイター、MCN、インディーズミュージシャン向けに、**制作 → 品質検査 → 配信** の一連の流れを提供します。アップロード、スマートマスタリング、AeroTone による物理的な音色強化、Demucs ステム分離、ローカル歌詞文字起こし、AI 音楽フォレンジックとビープ音浄化、そして Melosian Workplace と連携したグローバル DSP 配信ワークフローをカバーします。

B/S アーキテクチャにより、ローカル単体運用とイントラネットでの複数端末協業の両方に対応します。デスクトップ版は単一バイナリで配布され、追加のランタイム依存はありません。

- **著作権**：Melosian Creation（ソフトウェア本体）
- **配布元**：IMERL NETWORK LIMITED
- **ライセンス**：EULA v1.0.0（ローカル単体利用、再配布・SaaS 化は禁止）
- **デザイン**：Sony Industrial · アンバー `#f59e0b`

---

## ダウンロード / リンク

| チャネル | URL |
|------|------|
| GitHub リポジトリ | https://github.com/iMerl/airtone-studio |
| GitHub Releases（インストーラー） | https://github.com/iMerl/airtone-studio/releases |
| GitHub Pages（サイトミラー） | https://imerl.github.io/airtone-studio/ |
| 公式ダウンロードページ | https://airtone.melosian.com/download.html |

- 現在のバージョン：**v0.3.1**（macOS Apple Silicon 版を公開済み、Windows 版は必要に応じてビルド）
- 公式 `version.json` がアップデート確認の正規マニフェストで、GitHub Releases はミラー配布チャネルです
- [airtone.melosian.com](airtone.melosian.com) ディレクトリは [.github/workflows/pages.yml](.github/workflows/pages.yml) により GitHub Pages へ自動公開されます

---

## 技術スタック

| レイヤー | 採用技術 |
|------|----------|
| **バックエンド** | NestJS 11 + Fastify |
| **フロントエンド** | React 19 + Vite 6 · React Router 7 |
| **スタイル** | Tailwind CSS v4 · Radix UI · Framer Motion · lucide-react |
| **型共有** | Zod DTO · `@airtone/shared`（tsup ビルド） |
| **ジョブキュー** | BullMQ（`redis` モード）、`memory` モード（デスクトップ版）はプロセス内で直接実行 |
| **永続化** | SQLite（`sql.js` · WASM、ネイティブ ABI 依存なし）· TypeORM migrations |
| **DSP エンジン** | 純 TypeScript DSP（RBJ biquad / コンプレッサー / リミッター / IR 畳み込み / EBU R128 / デエッサー）+ FFmpeg |
| **ステム分離** | Meta HT-Demucs（`onnxruntime-node`、fp32 ローカル推論、Python 不要） |
| **歌詞文字起こし** | Xenova Transformers.js + Whisper ONNX INT8（WASM SIMD、ローカル推論） |
| **音楽フォレンジック** | 7 種類の音響特徴（高域ロールオフ、ステレオコヒーレンス、トランジェント微小タイミング、構造反復、ラウドネスダイナミクス、エッジフェード、コンテナメタデータ） |
| **配信連携** | Melosian Workplace API（バックエンドプロキシ、認証情報は端末外に出ません） |
| **リアルタイム** | WebSocket（タスク進捗のリアルタイム配信） |
| **ビルド** | Turborepo · pnpm workspaces |
| **デスクトップ配布** | `@yao-pkg/pkg` 単一バイナリ（macOS / Windows） |
| **EULA** | EULA v1.0.0 · localStorage + バージョン紐付け確認 |

---

## 動作環境

| 依存 | 最低バージョン |
|------|----------|
| Node.js | `>= 22.0.0` |
| pnpm | `>= 9.5.0` |
| FFmpeg | PATH 上、または `.env` で明示指定 |

---

## Monorepo 構成

```
airtone-studio/
├── apps/
│   ├── api/                   # NestJS バックエンド（:4000 · BullMQ + SQLite + FFmpeg）
│   │   ├── src/
│   │   │   ├── dsp/           # 純 TS DSP：mastering / aerotone / demucs / forensics / cleanup
│   │   │   ├── database/      # TypeORM data-source + migrations
│   │   │   └── modules/       # mastering / aerotone / stem / lyrics / forensics
│   │   │                      # distribution / app-info / license / queue / realtime ...
│   │   └── .env.example
│   ├── web/                   # React フロントエンド（:4001）
│   │   └── src/
│   │       ├── components/    # AppLayout · EulaModal · UpdateChecker · DropZone ...
│   │       ├── contexts/      # Theme / Settings / ApiKey / License / Distribution
│   │       ├── i18n/          # zh / en / ja 辞書
│   │       └── pages/         # Dashboard / Mastering / AeroTone / Stem / Lyrics
│   │                          # Forensics / Distribution / Tasks / Settings
│   └── model/                 # Demucs モデル置き場（htdemucs.onnx、git 管理外）
├── packages/
│   └── shared/                # Zod DTO · 型共有
├── airtone.melosian.com/      # 公式サイト（GitHub Pages にも公開）
├── scripts/                   # 起動 / セルフテスト / デスクトップパッケージ用スクリプト
├── tools/                     # ライセンスキー発行ツール（内部用）
├── docs/                      # PRD · アーキテクチャ · 配信設計ドキュメント
└── .github/workflows/         # GitHub Pages デプロイワークフロー
```

---

## クイックスタート

### 1. 依存関係のインストール

```bash
pnpm install
```

> `postinstall` で [scripts/patch-deps.cjs](scripts/patch-deps.cjs) が実行され、`ioredis-mock` / `bullmq` にパッチを適用します。`memory` モードでも BullMQ の Lua スクリプトが動作します。

### 2. 環境変数の設定

```bash
cp apps/api/.env.example apps/api/.env
```

主な設定項目（詳細は [apps/api/.env.example](apps/api/.env.example)）：

| 変数 | 説明 | 既定値 |
|------|------|--------|
| `PORT` | API ポート | `4000` |
| `AIRTONE_DATA_DIR` | データルート（SQLite + アップロード + 出力） | `{WORKSPACE}/workspace/data` |
| `BULLMQ_MODE` | キューモード：`memory` / `redis` | `memory` |
| `AIRTONE_API_KEY` | イントラネット用 API キー（空 = 認証なし） | — |
| `FFMPEG_PATH` / `FFPROBE_PATH` | FFmpeg 実行ファイル（空 = PATH 検索） | — |
| `AIRTONE_UPDATE_GITHUB_REPO` | GitHub Releases を更新元にする場合 `owner/repo` | — |

#### ステム分離モデルのダウンロード（ステム分離のみ必須）

```bash
mkdir -p apps/model
curl -L -o apps/model/htdemucs.onnx \
  https://huggingface.co/StemSplitio/htdemucs-onnx/resolve/main/htdemucs.onnx
```

> `apps/model/` は git 管理外です。デスクトップ版のパッケージにはリソースとして同梱されます。

### 3. 開発環境の起動

```bash
# フルスタック（API :4000 + Web :4001、Ctrl-C で両方停止）
pnpm dev

# API のみ（launcher が onnx PATH / builtin models / shared の環境を注入）
pnpm dev:api

# Web のみ（Vite が /api → :4000 へプロキシ）
pnpm dev:web
```

**アクセス先**：

- Web UI：`http://127.0.0.1:4001`
- API：`http://127.0.0.1:4000/api`
- WebSocket 進捗：`ws://127.0.0.1:4000/task-progress`
- 状態確認 / セルフテスト：`pnpm status` · `pnpm selftest-once`

> ⚠️ `nest start --watch` や `turbo run dev --parallel` で API を起動しないでください。歌詞文字起こしは `AIRTONE_BUILTIN_MODELS_DIR`、onnxruntime DLL の `PATH`、`NODE_PATH` の 3 つの注入が必要で、すべて [scripts/launch-api-wrapper.cjs](scripts/launch-api-wrapper.cjs) が処理します。

### 4. 初回起動時の EULA

本ソフトウェアは **EULA v1.0.0** に従います：

- 初回起動時に全画面の EULA を表示
- 最下部までスクロールし、同意チェックを入れる必要があります
- 同意情報は localStorage（`airtone.eula.accepted`、バージョン紐付け）に保存
- EULA のバージョンを上げると、既存ユーザーも次回起動時に再確認

同意の撤回：**設定 → このアプリについて → 同意を撤回して再起動**。

---

## モジュール

### オーディオパイプライン

| モジュール | ルート | 説明 |
|------|------|------|
| **AeroTone** | `/aerotone/create` | 6 段 DSP：プリアンプ → RBJ 4 バンド EQ → テープウォームス → デエッサー → チューブサチュレーション → IR 畳み込み |
| **スマートマスタリング** | `/mastering/create` | プリセット + 配信先 → EBU R128 ラウドネス調整 + トゥルーピークリミッティング + メタデータ除去 |
| **ステム分離** | `/stem/create` | Demucs ローカル推論 → ドラム / ベース / その他 / ボーカルの WAV |
| **歌詞文字起こし** | `/lyrics/create` | Whisper オフライン変換 → LRC / SRT / VTT / JSON / TXT |
| **AI 音楽フォレンジック** | `/forensics/create` | 7 種類の音響特徴 → 疑わしさスコア、信頼度、根拠 |
| **ビープ音浄化** | `/forensics/cleanup` | 狭帯域ビープ音の自動/手動検出 + スペクトル補修 |
| **タスク** | `/mastering/tasks` · `/tasks/:id` | 状態、ダウンロード、プレビュー、レポート |

### 配信（DISTRIBUTION）

Melosian Workplace と連携します。上流へのリクエストはすべてバックエンドプロキシ経由で、認証情報と業務データはローカルに保存して ID マッピングを行います。

| サブモジュール | ルート | 説明 |
|------|------|------|
| **配信アカウント** | `/distribution/account` | Workplace アカウント連携と接続状態 |
| **クォータ / チャージ** | `/distribution/quota` | 配信枠の確認、チャージ遷移、利用明細の書き出し |
| **収益** | `/distribution/revenue` | 収益データと精算ビュー |
| **エンティティ** | `/distribution/entities` | アーティスト / レーベル / パブリッシャーの管理と DSP 連携同期 |
| **リリース一覧** | `/distribution/releases` | 下書きと審査・配信進捗 |
| **新規リリース** | `/distribution/release/new` | 4 ステップ：コア識別 → メタデータとエンティティ → 素材アップロード → 提出とプリチェック |
| **YouTube ホワイトリスト** | `/distribution/youtube-whitelist` | 申請とステータス追跡 |
| **通知** | `/distribution/notifications` | 審査・配信・システム通知（未読バッジ） |

**進捗の基準**：プログレスバーは上流 MMD の状態（`offline → ready → approval → locked → delivering → distributed → live`）に従い、失敗時または上流状態がない場合のみローカルトラックにフォールバックします。

### システム

- **設定**：ディレクトリ / DSP エンジン / テーマ / 通知 / データメンテナンス / このアプリについて（EULA バージョン管理 + アップデート確認）

---

## 主要モジュール詳細

### マスタリング

- チェーン：3 バンド EQ → コンプレッサー → デエッサー → ハイシェルフ Air → EBU R128 loudnorm → トゥルーピークリミッター → メタデータ除去
- v0.3.0 でラウドネス計算を修正し、マスタリングプリセットを 4 つ追加。バッチアップロードと進捗のリアルタイム更新に対応
- BullMQ による非同期処理、WebSocket で進捗配信
- 実装：[mastering-chain.ts](apps/api/src/dsp/mastering-chain.ts) · [lufs.ts](apps/api/src/dsp/lufs.ts) · [deesser.ts](apps/api/src/dsp/deesser.ts)

### AeroTone

1. プリアンプゲイン + ソフトクリッピング
2. RBJ BiQuad 4 バンドパラメトリック EQ
3. テープウォームス（低域 THD + 15 kHz ロールオフ）
4. デエッサー（5 kHz 以上の分割 + エンベロープ減衰）
5. チューブサチュレーション（偶数次高調波 + ソフトリミッティング）
6. IR 畳み込み（CC0 の実キャビネット IR、既定ではオフ）

### ステム分離

- Meta HT-Demucs fp32、純 TypeScript 推論（Python 不要）
- チャンク分割オーバーラップ加算で長尺曲にも対応
- 4 本のステム WAV + 元音源バックアップを出力
- 実装：[demucs.ts](apps/api/src/dsp/demucs.ts) · [modules/stem](apps/api/src/modules/stem)

### 歌詞文字起こし

- 完全ローカル ASR（Transformers.js + Whisper ONNX INT8、WASM SIMD）
- Tiny / Base モデルを同梱。その他サイズはダウンロードまたは手動インポート
- タイムスタンプ付き LRC / SRT / VTT / JSON / TXT
- 20 言語対応（ラテンアメリカスペイン語・ブラジルポルトガル語を含む）＋自動判定
- ステム分離と連携し、`vocals.wav` を優先して変換

### フォレンジック & 浄化

- 7 シグナル：`hf_rolloff` / `stereo_coherence` / `transient_microtiming` / `structure_repetition` / `loudness_dynamics` / `edge_fade` / `container_meta`
- `suspicion`（疑わしさ）、信頼度、`human_leaning / inconclusive / ai_leaning` の傾向を出力。根拠の提示のみで、著作権帰属の判定ではありません
- `quick` / `full` の 2 モード
- 浄化は `auto_narrowband`（狭帯域ビープの自動検出）と `manual_region`（手動範囲のスペクトル補修）に対応

### 配信連携

- Workplace API をバックエンドでプロキシ。認証情報は上流へ書き戻さず、フロントにも公開しません
- エンティティは `canonical_id` で正規エンティティに紐付け、DSP 連携は `notes.dsp` に保存
- ACR コンテンツ一致アラート、曲ごとの音声アップロード、クレジット・ジャンルの一括継承
- 提出前 QC：曲数、ストア規則、宣言、カバー画像などの必須チェック

### EULA（v1.0.0）

- 二重条件：最下部までスクロール + 同意チェック
- バージョン付き保存 `{ version, acceptedAt, signature }`、署名検証付き
- 定数：[eula.ts](apps/web/src/constants/eula.ts) · Hook：[useEula.tsx](apps/web/src/hooks/useEula.tsx)

### 診断

固定 `seed=12345` のホワイトノイズを DSP チェーンに通し、MD5 アンカーと比較して決定性を検証します。

```bash
pnpm selftest
```

---

## ルート一覧（Web UI）

```
/                                      → /dashboard
/dashboard                             → ダッシュボード
/mastering/create                      → スマートマスタリング
/mastering/tasks                       → マスタリングタスク一覧
/mastering/tasks/:taskId               → マスタリングタスク詳細
/aerotone/create                       → AeroTone
/stem/create                           → ステム分離
/lyrics/create                         → 歌詞文字起こし
/forensics/create                      → AI 音楽フォレンジック
/forensics/tasks                       → フォレンジックタスク一覧
/forensics/tasks/:taskId               → フォレンジックタスク詳細
/forensics/cleanup                     → ビープ音浄化
/tasks/:taskId                         → 汎用タスク詳細
/distribution/account                  → 配信アカウント
/distribution/quota                    → クォータ / チャージ
/distribution/revenue                  → 収益
/distribution/entities                 → エンティティ
/distribution/releases                 → リリース一覧
/distribution/releases/:id             → リリース詳細
/distribution/release/new              → 新規リリース（4 ステップ）
/distribution/youtube-whitelist        → YouTube ホワイトリスト
/distribution/notifications            → 通知
/settings                              → 設定
*                                      → 404 Not Found
```

エントリ：[App.tsx](apps/web/src/App.tsx)、`RouteErrorBoundary` により描画エラー時の全画面白化を防止します。

---

## よく使うコマンド

```bash
# ================ 開発 ================
pnpm dev                 # フルスタック（API :4000 + Web :4001）
pnpm dev:api             # API のみ（launcher が環境を注入）
pnpm dev:web             # Web のみ
pnpm status              # プロセス + ポート + モデル + selftest の概要
pnpm stop                # クリーン終了（ポート解放も検証）

# ================ ビルド / チェック ================
pnpm build               # 全体ビルド（shared → api → web）
pnpm typecheck           # 型チェック
pnpm lint                # Lint
pnpm clean               # 生成物の削除

# ================ マイグレーション ================
pnpm --filter @airtone/api run migration:generate -- src/database/migrations/<Name>
pnpm --filter @airtone/api run migration:run
pnpm --filter @airtone/api run migration:revert

# ================ セルフテスト ================
pnpm selftest            # API 起動待ち後に 14 項目を実行
pnpm selftest-once       # 即時実行
pnpm diagnose-models --warmup

# ================ デスクトップパッケージ / リリース ================
pnpm desktop:pack:mac -- --arm64   # macOS Apple Silicon 版
pnpm desktop:pack:win              # Windows 版
gh release upload v0.3.1 release/AirTone-Studio-*-macOS-AppleSilicon-arm64.zip
```

---

## アーキテクチャ上の制約と知見

| 制約 / 知見 | 内容 |
|------|------|
| **シングルユーザーモード** | ログイン不要。任意で `SimpleApiKeyGuard`（`X-API-KEY`）による保護が可能 |
| **DTO のゼロコスト共有** | 型は `@airtone/shared` の Zod スキーマから導出 |
| **決定性のある DSP** | 同一入力 + 同一パラメータは同一 MD5（セルフテストの基準） |
| **BullMQ memory モード** | デスクトップ版は memory-runner でプロセス内実行。パッチは `postinstall` が維持 |
| **キューの依存関係は固定** | `bullmq` / `ioredis-mock` のバージョンは固定。更新前に `patch-deps.cjs` のアンカーを確認 |
| **TypeORM は .js のみ走査** | 本番は `.js` マイグレーションのみ読み込み、`.ts` 残存による SyntaxError を回避 |
| **SQLite WASM** | `sql.js` は `main.ts` で WASM を初期化し、ネイティブ ABI 競合を回避 |
| **描画時の防御** | ページ単位の Zod 解析は `safeParse` + フォールバック、上位で `RouteErrorBoundary` |
| **バージョンの単一情報源** | API の `app-version.ts` が解決。UI にハードコードしない |
| **配信モジュールのプロキシ** | 上流呼び出しはすべてサーバー側プロキシ。ローカルに先に保存し ID マッピングを構築 |
| **公開リポジトリの衛生** | `.env`、モデル、ビルド成果物、内部メモは `.gitignore` で除外 |

---

## パッケージングと配布

デスクトップ版は `@yao-pkg/pkg` で NestJS バックエンド、Vite ビルド成果物、Node ランタイム、IR リソース、モデルを単一バイナリにまとめます：

- **macOS**：`.app` + zip、ad-hoc 署名（Developer ID + notarize に置き換え可能）
- **Windows**：`.exe` + zip、任意で SHA-256 署名
- 起動すると `127.0.0.1:4000` でサービスを開始し、既定のブラウザを開きます

成果物名にはアーキテクチャと日付が入ります（例：`AirTone-Studio-20261209-macOS-AppleSilicon-arm64.zip`）。

アップデート確認：デスクトップ版は `/api/app/update-check` を呼び、公式マニフェスト `https://airtone.melosian.com/version.json` を参照します。GitHub Releases を更新元にする場合は、パッケージ時に `AIRTONE_UPDATE_GITHUB_REPO=iMerl/airtone-studio` を設定してください。

---

## ドキュメント

| ドキュメント | パス |
|------|------|
| 製品要件定義 v2.0 | [docs/AirTone-Studio-PRD-v2.0.md](docs/AirTone-Studio-PRD-v2.0.md) |
| 技術アーキテクチャ v2.0 | [docs/AirTone-Studio-Tech-Arch-v2.0.md](docs/AirTone-Studio-Tech-Arch-v2.0.md) |
| 配信モジュール PRD | [docs/AirTone-Studio-Distribution-PRD-v1.0.md](docs/AirTone-Studio-Distribution-PRD-v1.0.md) |
| 配信モジュール技術設計 | [docs/AirTone-Studio-Distribution-Tech-Design-v1.0.md](docs/AirTone-Studio-Distribution-Tech-Design-v1.0.md) |
| デスクトップパッケージ手順書 | [docs/AirTone-Studio-Desktop-Packaging-Handbook-v1.0.md](docs/AirTone-Studio-Desktop-Packaging-Handbook-v1.0.md) |
| ライセンス / アクティベーション仕様 | [docs/AirTone-Studio-License-Auth-Spec-v1.0.md](docs/AirTone-Studio-License-Auth-Spec-v1.0.md) |
| マスタリングプリセット | [docs/AirTone-Studio-Mastering-Presets.md](docs/AirTone-Studio-Mastering-Presets.md) |

---

## 著作権

AirTone Studio は **Melosian Creation** システムの一部であり、音楽制作、最適化、著作権登録、グローバル DSP 配信、YouTube 音楽アセット管理、収益集計などを提供します。

- ソフトウェア著作権（DSP / UI / プリセット）：Melosian Creation
- 配布主体：IMERL NETWORK LIMITED
- ライセンス：EULA v1.0.0（ローカル、非独占、譲渡不可、再配布・SaaS 化不可）
- 第三者リソース：CC0 キャビネット IR サンプル、HT-Demucs ONNX モデルの著作権は Meta に帰属

© AirTone Studio · Melosian Creation · IMERL NETWORK LIMITED
