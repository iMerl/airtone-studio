# P1 阶段：FFmpeg DSP 落地 + Selftest 全链路 + Smart Mastering HTTP 闭环

## Repository Research

### 当前实现现状（P0 完成后快照）

1. **Monorepo 全链路 build 通过**：turbo run build 3/3 —— shared (tsup) / web (tsc+bite) / api (nest build) 全部 0 错。
2. **API 启动 diagnostics 已通**：
   - `GET /api/diagnostics/ping` → `{ pong: "ok" }`
   - `GET /api/diagnostics/selftest?skip_queue=1` → 只跑 dry.wav 白噪声生成 → `ok:true` + `anchors.match:true`（但 `actual` 是 `dry-<md5 of dry>` 占位，不走 BullMQ）
   - `skip_queue=false` / 默认：走 DiagnosticsService L74-85 占位，`actual=""` + `match=false` + `skipped=true` + `skip_reason="full selftest 需要 Processor 实现完成后启用"`
3. **Processor 骨架完整，但内容是 sleep**：
   - [MasteringProcessor](file:///Users/jamesxia/workplace/airtone-studio/apps/api/src/modules/mastering/processors/mastering.processor.ts#L14-L131)：7 个 step 里前 5 + 6 都是 `setTimeout(40ms × 5)` 空等；`stepExport` L66-L82 直接 `fs.copyFile(ctx.input → out)`，若 copy 失败则写 0.5s 全零 placeholder WAV；`stepReport` L84-L106 写假的 `integrated_lufs=target_lufs`、`lra_lu=7.2`、`per_platform=[spotify,apple] passed:true`，md5_output 用 copy 后文件算。
   - [AeroToneProcessor](file:///Users/jamesxia/workplace/airtone-studio/apps/api/src/modules/aerotone/processors/aerotone.processor.ts#L14-L93)：前 5 step 全部 `setTimeout(35ms ×5)`；stepFinal L56-L77 也是 copyFile→placeholderWav，然后 statsDiff 假 `-18→-15/−17` LUFS 数据。
4. **fluent-ffmpeg 依赖已装但未用**：apps/api/package.json L32 `"fluent-ffmpeg": "^2.1.3"` + L44 `"@types/fluent-ffmpeg": "^2.1.27"`，但整个 src 里 grep `ffmpeg` 除了 settings 里 findBin 外，Mastering/AeroTone 两处 processor 零 import。
5. **ffmpeg 全局已探测 OK**：settings.service.ts 的 findBin() 命中 `/usr/local/bin/ffmpeg` v5.1.2 + `/usr/local/bin/ffprobe` v5.1.2，环境 100% 可用。
6. **BullMQ memory 模式已通 WorkerHost**：`BULLMQ_MODE=memory` 下 `BullModule.forRoot({connection: ioredis-mock-singleton, sharedConnection: true})`；Worker 绑定 `process(job)` 是 @nestjs/bullmq@11 要求的方法名（非旧 `handle`）；Processor 继承 WorkerHost 满足 bull.explorer.js:67 `InvalidProcessorClassError` 契约。
7. **IR 种子占位**：迁移 0001-Initial 里 `ir_assets` 表 ID 1-4 为 `"Studio Hall / Class A Tube / Vintage Spring / Neo Binaural"`，但 `file_path_abs` 是占位，BLOB 内容未写。
8. **MasteringService 入队已通**：MasteringService.create L37-59 写 `tasks` 表 → `queue.add('task-<id>', payload)`，但还没端到端测过从入队→出队→status→completed 的状态跃迁（diagnostics selftest 没调它）。
9. **AeroTone IR 卷积必需 IR 真实文件**：AeroTonePayload 上有 `ir_asset_id` + `ir_mix`，但 Processor 当前没读 ir_assets / 没拼 `aconvolve`，P1 必须先把 IR 种子换成真实 WAV 才能做真卷积。

### 架构约束（冻结不变）
- 不碰 Python / conda；纯 TS
- 单机 B/S，不打包桌面壳
- better-sqlite3 + BullMQ memory = ioredis-mock（不要起真 Redis）
- 琥珀金 #f59e0b 主题不碰
- 所有缓存/数据目录保持 `/tmp/airtone-studio/*`（sandbox `~/Library` EPERM）

## Files and Modules

### 模块 A：IR 种子 + Dry WAV 真实化（P1-B 基础层）
- [apps/api/src/database/migrations/1700000000001-Initial.ts](file:///Users/jamesxia/workplace/airtone-studio/apps/api/src/database/migrations/1700000000001-Initial.ts)
  - 在现有的 4 条 `INSERT INTO ir_assets VALUES (1..4)` 之后，直接 **用 Node Buffer 写 4 个小 WAV**（0.8s 衰减正弦 / 指数衰减 IR，每种风格参数差异化）到 `ir_assets.file_path_abs`，避免空占位；同时保证 IR 能被 fluent-ffmpeg `aconvolve` 读入。
- [apps/api/src/modules/diagnostics/diagnostics.service.ts](file:///Users/jamesxia/workplace/airtone-studio/apps/api/src/modules/diagnostics/diagnostics.service.ts#L11-L15)
  - SELFTEST_ANCHORS.mastering_md5 / aerotone_md5：把占位值（`a7d2c9f8...`、`1f3e5a79...`）换成 **第一次本地跑通 P1 后的真实 MD5**（会在验证步骤里产出再回填）。

### 模块 B：MasteringProcessor 真 DSP + Loudnorm（P1-A 核心）
- [apps/api/src/modules/mastering/processors/mastering.processor.ts](file:///Users/jamesxia/workplace/airtone-studio/apps/api/src/modules/mastering/processors/mastering.processor.ts#L38-L106)
  - 新增 `import ffmpeg from "fluent-ffmpeg"`；在 MasteringService constructor 调用 `ffmpeg.setFfmpegPath(settings.ffmpeg_bin)`；用 SettingsService（DI 注入）拿 ffmpeg/ffprobe 路径。
  - `stepAnalyze`：真 `ffprobe -v quiet -print_format json -show_format -show_streams input` 拿 duration / bit_rate / sample_rate；写 `ctx._probe`。
  - `stepResample`：真 `-ar 44100 -ac 2 -sample_fmt s16`。
  - `stepEqCompressor`：真 `equalizer=f=100:t=q:w=1:g=2, equalizer=f=10k:t=q:w=1:g=1, compand=...` 链（跟 payload.eq_profile / compressor_strength 参数联动）。
  - `stepLoudnorm`：真 **双 Pass loudnorm**（Pass1 拿 `input_i / input_tp / input_lra` → Pass2 `measured_I/T/LRA` 设置 + `target_lufs / ceiling_db` 应用）；报告字段用 Pass2 的 JSON。
  - `stepExport`：按 payload.output_formats 循环真转码：`-c:a libmp3lame -q:a 2` / `-c:a pcm_s16le` / `-c:a flac` / `-c:a aac -b:a 256k`；staticUrl 用 `/static/...` + FastifyStatic（已装 @fastify/static L21，还没注册 → 下面模块 D 补一下）。
  - `stepReport`：真拿 ffprobe 测 integrated_lufs / true_peak_db，`per_platform` 各平台阈值过不过要真实判断（Spotify ≤-14LUFS，Apple ≤-16LUFS）。
- 依赖项：Inject SettingsService 拿 ffmpeg_bin / ffprobe_bin → base-dsp.processor 可以加 ffmpegPath 字段，或 Processor 直接 DI。

### 模块 C：AeroToneProcessor 真 DSP（P1-A 核心）
- [apps/api/src/modules/aerotone/processors/aerotone.processor.ts](file:///Users/jamesxia/workplace/airtone-studio/apps/api/src/modules/aerotone/processors/aerotone.processor.ts#L37-L93)
  - 同样 DI SettingsService + InjectRepository IrAssetEntity
  - `stepFilter`：真 `highpass=f=${hp}Hz, lowpass=f=${lp}Hz`
  - `stepDist`：真 `aeval` / `afftdn` 按 payload.distortion_type 选（`tape`/`tube`/`diode`）
  - `stepChorus`：真 `aecho=...` / `flanger` 按 payload.chorus_strength
  - `stepIr`：真 `ir_assets.id = payload.ir_asset_id` 读 file_path_abs → `amovie=ir.wav, aformat=sample_fmts=..., aconvolve` + `ir_mix` dry/wet mix（`amix=duration=first:weights=...`）
  - `stepNoise`：`anoisesrc=a=0.002:c=pink` + 按 payload.noise_profile 叠加
  - `stepFinal`：真 `alimiter` 限制峰值 + 转码多格式 + `statsDiff` 真 ffprobe 测 LUFS 差值
- 依赖项：ir_assets 真实 WAV 种子（模块 A 先做）

### 模块 D：Diagnostics 走真 BullMQ 入队 + Selftest 锚点更新
- [apps/api/src/modules/diagnostics/diagnostics.service.ts](file:///Users/jamesxia/workplace/airtone-studio/apps/api/src/modules/diagnostics/diagnostics.service.ts#L48-L88)
  - 注入 `@InjectQueue("mastering") masteringQueue: Queue` + `@InjectQueue("aerotone") aerotoneQueue: Queue` + `TasksService` + `InjectRepository TaskEntity`
  - `run({ skipQueue })`：当 `!skipQueue` 时：
    1. generateDryWav（同现在的 deterministic 白噪声，seed=12345 保证稳定）
    2. 分别构造 mastering & aerotone 任务：`tasksRepo.save → queue.add`
    3. 轮询 tasksRepo 等两条 status=completed，最多 180s 超时 → 超时算 `ok=false`
    4. 拿 `reports.md5_output` / `reports.stats_diff.md5_output` 跟 SELFTEST_ANCHORS 对比，match=true 才 ok=true
    5. finally 清临时文件 & 可选删除两条 selftest task（保留也行，设置 `queue_mode=selftest` 标记，dashboard 里 avg 就忽略它）
  - `skip_queue=true` 分支保留为快速健康检查模式（改 description 为"快速冒烟检测，未走队列"）
- [apps/api/src/app.module.ts](file:///Users/jamesxia/workplace/airtone-studio/apps/api/src/app.module.ts)：已装 @fastify/static（package.json L21），但 main.ts 里还没 `app.register(require('@fastify/static'))`，**补注册**：root=`AIRTONE_EXPORT_DIR` → prefix=`/static` → 这样 Processor 输出的 `/static/<basename>` 真能被浏览器下载。

### 模块 E：Smart Mastering HTTP 闭环（P1-C）
- 新建脚本：`scripts/p1-selftest.sh` 或 `scripts/e2e-mastering.e2e.cjs`（Node 单文件脚本直接 spawn curl/fetch）
  - 步骤：
    1. 先确保 API 跑着（或自己 spawn，结束后 kill）
    2. 用 DiagnosticsService.generateDeterministicWhiteNoiseWav 的同算法在客户端生成 1s WAV（或直接拷贝 data-dir/temp/selftest 下）
    3. `POST /api/smart-mastering/upload` multipart/form-data 上传 → 拿到 `input_object_key`
    4. `POST /api/smart-mastering/create` `{title:"e2e-test-1",input_object_key,output_formats:["wav","mp3"],payload:{target_lufs:-16,ceiling_db:-1}}`
    5. 轮询 `GET /api/tasks/:id` 到 status=completed 或 120s 超时
    6. 验证：`progress=100`、`reports.loudness.per_platform[*].passed=true`、`outputs["wav"]` 下载能命中 200（走 /static 映射）
    7. 最后调用 `GET /api/tasks/dashboard`：total ≥1（有一条 completed 记录）

### 模块 F：build 产物 + TypeCheck 维持
- [apps/api/tsconfig.json](file:///Users/jamesxia/workplace/airtone-studio/apps/api/tsconfig.json)：新增 fluent-ffmpeg 用法后不用改，@types/fluent-ffmpeg 自动 include。
- [apps/api/package.json](file:///Users/jamesxia/workplace/airtone-studio/apps/api/package.json#L15)：selftest 脚本可改默认 GET `/api/diagnostics/selftest`（不加 skip_queue），等 P1 完就变成"全链路 selftest"。

## Implementation Steps（严格依赖顺序）

### Step 1：IR + Dry WAV 真实化（先做，模块 A）
1. 编辑 0001-Initial.ts 里的 `INSERT INTO ir_assets` 四条语句后面，**直接在 migration up() 里用 fs.writeFileSync 写 4 条 IR WAV** 到 `AIRTONE_DATA_DIR/ir/ir-1-studio-hall.wav` / ir-2 / ir-3 / ir-4：
   - 每条 IR 0.8s 44.1kHz s16 mono，形状差异化：
     - ID=1 Studio Hall：指数衰减正弦叠加长尾巴（-6dB 50Hz+）
     - ID=2 Class A Tube：奇次谐波衰减（三阶失真 IR 样）
     - ID=3 Vintage Spring：多反射梳状（弹簧混响特征）
     - ID=4 Neo Binaural：左右双耳延时差 0.6ms + 高频衰减
   - 写的时候 `mkdir -p "${AIRTONE_DATA_DIR}/ir"`，然后把 file_path_abs 同步到 ir_assets.file_path_abs 里（之前的占位路径替换掉）。
2. 清旧 db（`rm /tmp/airtone-studio/data/airtone.db`），让 TypeORM 重跑 migration；验证：打开 `/tmp/airtone-studio/data/ir/ir-1*.wav` 有 size > 0。
3. 验证 DiagnosticsService L99 的 dry.wav 生成：它现在就有，把它生成一次，记录当前 dry 的 md5（它是确定值 seed=12345），后面 Step 4 会用它作为 Selftest 的输入，保持稳定。

### Step 2：注册 @fastify/static（模块 D 一部分，早做）
在 apps/api/src/main.ts bootstrap 里：
1. `import fastifyStatic from "@fastify/static";`
2. Nest 应用 ready 之后：`await app.register(fastifyStatic, { root: process.env.AIRTONE_EXPORT_DIR ?? path.join(os.homedir(),".airtone-studio","exports"), prefix: "/static/", decorateReply: false });`
3. 确认 path/os import 已存在。

### Step 3：Processor 真 DSP（B + C，核心耗时）
3-1. 改 MasteringProcessor：
   - DI：`constructor(... , private readonly settings: SettingsService)` 注入拿 settingsService.getRaw()[kFFMPEG_BIN_KEY] / kFFPROBE_BIN_KEY；
   - `fluent-ffmpeg` import；`stepAnalyze → ffprobe(input)` 拿 duration，写 ctx._probe；
   - `stepResample → ffmpeg(input).audioCodec('pcm_s16le').audioFrequency(44100).audioChannels(2).save(temp/2-resampled.wav)`，写到 outputDir/tmp；
   - `stepEqCompressor → ffmpeg(resampled).audioFilters([equalizer, compand]).save(temp/3-compressed.wav)`；
   - `stepLoudnorm`：双 pass：
     - Pass1：`ffmpeg(compressed).outputOptions(['-af loudnorm=I=-16:TP=-1:LRA=11:print_format=json', '-f null', '-']).on('end',...)` 捕获 JSON 存 Pass1 测量值；
     - Pass2：`loudnorm=I=-16:TP=-1:LRA=11:measured_I=X:measured_TP=Y:measured_LRA=Z:measured_thresh=W:offset=V:linear=true:print_format=summary`；
   - `stepExport`：循环 formats 每个真转码到 `${outDir}/${taskId}.${ext}`，更新 outputs[k] = `/static/${basename}`；
   - `stepReport`：ffprobe(output.wav) + loudnorm JSON 填报告，per_platform 真判断。
3-2. 改 AeroToneProcessor：
   - 同样 DI SettingsService + `@InjectRepository(IrAssetEntity) irRepo`；
   - stepFilter / stepDist / stepChorus / stepNoise 每个都用 `.audioFilters(...)` 挂 fluent-ffmpeg 链，中间文件都写到 `ctx.outputDir/tmp/*.wav`；
   - stepIr：`irRepo.findOneBy({id: ctx.payload.ir_asset_id})`，没选（null）→ 跳过；选了 → `aconvolve` + dry/wet amix：
     ```
     [0:a]asplit=2[dry][wet];
     [wet]amovie='${escape(ir.file_path_abs)}':s=8k,aformat=sample_rates=44100:sample_fmts=s16:channel_layouts=stereo[imp];
     [wet][imp]aconvolve[conv];
     [conv]volume=${ir_mix}[wet_mix];
     [dry][wet_mix]amix=duration=first:normalize=0[aout]
     ```
   - stepFinal：`alimiter=limit=-1dB:level=disabled` 保护，按 formats 转码；statsDiff 真测量。
3-3. 跑 `pnpm --filter @airtone/api typecheck`：确保 `fluent-ffmpeg` 的所有调用都不 TS 错（@types/fluent-ffmpeg 有 audioFilters/on/setFfmpegPath/setFfprobePath 全类型）。

### Step 4：Selftest 全链路落地（模块 D）
4-1. 改 DiagnosticsService.constructor：注入 `@InjectQueue("mastering") mq: Queue` + `@InjectQueue("aerotone") aq: Queue` + TasksService；
4-2. 改 `run({ skipQueue })` 非 skip 分支：
   - generate dry → 写入 tempDir/dry.wav；
   - 构造一条 mastering 任务（output_formats=["wav"], payload=SMART_MASTERING_PAYLOAD_SCHEMA 缺省值的 factory（target_lufs=-16 ceiling_db=-1 eq_profile=podcast compressor_strength=0.6）+ create 一条 aerotone 任务（output_formats=["wav"], payload=AEROTONE_PAYLOAD_SCHEMA 缺省（ir_asset_id=1 ir_mix=0.5 hp=80 lp=18000 distortion=0.1 chorus=0.2 noise=vinyl）
   - 两条分别 tasksRepo.save（queue_mode='selftest' 标记）+ queue.add；
   - `while (Date.now() - t0 < 180000)` 轮询两 task 的 status；
   - 两条都 completed → 取 reports[*].md5_output 跟 SELFTEST_ANCHORS 比；
   - `ok = mastering_match && aerotone_match`；
4-3. skip_queue=true 分支保留，把 `actual="dry-"+md5` 字段 + `skipped=true` 描述改成"快速冒烟（未入队列）"；
4-4. **本地第一次跑** `GET /api/diagnostics/selftest`（无 query），记下实际输出的 mastering_md5 / aerotone_md5 → **回填到 SELFTEST_ANCHORS**，再跑一次确认 match=true & ok=true。

### Step 5：E2E Smart Mastering HTTP 闭环（模块 E）
5-1. 在 repo 外 scripts/ 写 `scripts/e2e-mastering.cjs`（Node CommonJS，无依赖直接 `require('http') / require('fs')`），不用装新 deps。
5-2. 脚本执行 Step E 列出的 7 步。
5-3. 本地跑脚本，断言 HTTP 200 / task.status=completed / dashboard.total≥1。

### Step 6：turbo run build 保持 3/3 + Turbo typecheck（模块 F）
6-1. `pnpm turbo run build --cache-dir=/tmp/turbo-cache`：必须还是 3/3，因为 P1 改 api 不会动 shared/web（除非改 shared schema，不改就 cached）。
6-2. `pnpm --filter @airtone/api typecheck`、`pnpm --filter @airtone/web typecheck` 两个都 0 错。
6-3. 最后再跑一次 P0 原 `turbo run build` + `selftest(skip_queue=false)`，全绿收工。

## Dependencies and Considerations
1. **fluent-ffmpeg 对 ffmpeg 路径的要求**：必须 `.setFfmpegPath()` / `.setFfprobePath()`，settings.service 已经把 findBin() 结果写进 setting_kv，直接读。ffmpeg v5.1.2 跟 `loudnorm`（ffmpeg 4.1+）、`aconvolve`（ffmpeg 3.0+）、`compand`、`alimiter` 全支持，无版本风险。
2. **aconvolve IR 文件路径转义**：Windows/macOS 路径带空格的话要 `amovie='file\:/Users/xxx'` 形式，P1 写进 audioFilter 字符串时做 `file://` 前缀 + 单引号转义。
3. **Loudnorm 双 Pass JSON 解析**：Pass1 的 `print_format=json` 会打到 stderr，要 `ffmpeg(...).on('stderr', line => { if (line.startsWith('{') || inJson) collectJSON... })`，因为 fluent-ffmpeg 默认不吐 stdout 的 `-f null -`。
4. **BullMQ 内存模式 ioredis-mock**：不要在 selftest 里 fork 多进程，保持同进程内 queue.add → processor.process 自动消费（共享单例 mock Redis 状态）；验证 Runner 和上次一样在同一 Node 实例启动就行。
5. **沙箱 EPERM**：所有 tmp / ir / export / upload 都保持 `/tmp/airtone-studio/*`，不要写任何 `${HOME}/Library/*`。
6. **IR 种子写入时机**：migration 里 fs.writeFileSync 可能遇到"migration 跑时 data-dir 还没 mkdir"，所以 0001-Initial.ts 顶部的 AIRTONE_DATA_DIR 定义后立即 `fs.mkdirSync(path.join(AIRTONE_DATA_DIR, "ir"),{recursive:true})`，保证写入前目录存在。
7. **MD5 稳定性**：同一个输入 + 同一个 FFmpeg 参数（同一 ffmpeg 版本/同机器）通常输出 MD5 稳定，**第一次跑通后记录下来**，但在换环境（升级 ffmpeg）时锚点会变，P1 文档里也给 `anchors.match=false` 的兜底说明（ok=false 时把 actual 打出来方便人改锚点）。

## Validation
- **Step 1 验证**：`ls -la /tmp/airtone-studio/data/ir/ir-*.wav` 4 条 >0 bytes；sqlite3 查 `SELECT id,name,file_path_abs FROM ir_assets;` 4 条都存在。
- **Step 2 验证**：`curl -I /static/any-file` → 404（而不是 500/fastify 路由未注册），说明路由注册了。
- **Step 3 验证**：`pnpm --filter @airtone/api typecheck` 0 错；手动 POST /smart-mastering/upload + create 一条真实任务，轮询 completed，检查输出目录下 WAV 不是全零 placeholder 大小正常 ≥ 44B header + samples。
- **Step 4 验证**：`curl /api/diagnostics/selftest` → `{ok:true, skipped:false, anchors.*.match:true, durations_ms.total > 0}`，第二次跑仍然 ok=true（说明 MD5 稳定）。
- **Step 5 验证**：`node scripts/e2e-mastering.cjs` 退出码 0，打印 `DASHBOARD_TOTAL_GE_1=1` 等断言结果。
- **Step 6 验证**：`turbo run build 3/3` + `typecheck 0/0`。

## Risks
| 风险 | 级别 | 处理 |
|------|------|------|
| fluent-ffmpeg `.on('stderr')` 抓 loudnorm JSON 时由于 stderr 切 line 丢花括号 | 中 | 收集所有 stderr 行到 buf，完成后用 regex `/\{[\s\S]*"input_i"[\s\S]*\}/` 抓匹配块，再 `JSON.parse` |
| BullMQ ioredis-mock 在单次 selftest 中两条 queue 任务互相 race（同 WorkerHost 实例并发） | 低 | `concurrency: 2` 本来就支持两条并行，若 dashboard 里 avg_mastering_ms 错 → 过滤 `queue_mode='selftest'` |
| aconvolve 单声道 IR vs 立体声输入 channel_layout 不匹配抛 FFmpeg error | 中 | audioFilter 前显式 aformat 对齐 IR：`aformat=sample_rates=44100:channel_layouts=stereo:sample_fmts=s16`；双声道 IR 用 `pan=stereo|c0=c0|c1=c0` 先双声道再 aconvolve |
| 本地 FFmpeg 编译缺 librubberband/libsoxr 导致 filter 不支持 | 低 | 先 `ffmpeg -filters 2>/dev/null | grep loudnorm` 检查；不支持 → 用 `-af volume=...` 近似代替 loudnorm，P2 再补，或安装 brew ffmpeg 完整版本（当前环境已测全局 v5.1.2 自带） |
| Migration 里 fs.writeFileSync 被 TypeORM 事务包裹抛 "cannot run inside transaction" | 中 | `queryRunner.query` 的 DDL + `INSERT` 都包在 queryRunner，而 Node `fs.*` 不是 SQL，不会进事务；若真遇到 → 在 migration 里把 IR 写入移到 `up()` 函数最末尾所有 query 结束之后用 `setTimeout 0`（Node nextTick）延迟写入；或者不写在 migration，改成 SettingsService.onModuleInit 种子化（次优）|
