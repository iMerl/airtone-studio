import { z } from "zod";
export declare const MASTERING_PLATFORM_TARGETS: readonly [{
    readonly key: "spotify";
    readonly name: "Spotify";
    readonly target_lufs: -14;
    readonly ceiling: -1;
    readonly channel_count: 2;
}, {
    readonly key: "apple";
    readonly name: "Apple Music";
    readonly target_lufs: -16;
    readonly ceiling: -1;
    readonly channel_count: 2;
}, {
    readonly key: "youtube";
    readonly name: "YouTube";
    readonly target_lufs: -14;
    readonly ceiling: -1;
    readonly channel_count: 2;
}, {
    readonly key: "tiktok";
    readonly name: "短视频 (抖音/视频号)";
    readonly target_lufs: -14;
    readonly ceiling: -0.8;
    readonly channel_count: 2;
}, {
    readonly key: "broadcast";
    readonly name: "广播电视 EBU R128";
    readonly target_lufs: -23;
    readonly ceiling: -1;
    readonly channel_count: 2;
}, {
    readonly key: "podcast";
    readonly name: "播客 (Audible)";
    readonly target_lufs: -16;
    readonly ceiling: -1;
    readonly channel_count: 1;
}, {
    readonly key: "custom";
    readonly name: "自定义";
    readonly target_lufs: -14;
    readonly ceiling: -1;
    readonly channel_count: 2;
}];
export type MasteringPlatformKey = typeof MASTERING_PLATFORM_TARGETS[number]["key"];
export declare const MASTERING_PRESET_LIST: readonly ["default", "pop_bright", "hiphop_punch", "warm_vintage", "vocal_focus", "punch_drums", "cinematic_huge", "classical_balance"];
export type MasteringPreset = typeof MASTERING_PRESET_LIST[number];
export declare const SMART_MASTERING_PAYLOAD_SCHEMA: z.ZodObject<{
    preset: z.ZodDefault<z.ZodEnum<["default", "pop_bright", "hiphop_punch", "warm_vintage", "vocal_focus", "punch_drums", "cinematic_huge", "classical_balance"]>>;
    air_db: z.ZodDefault<z.ZodNumber>;
    dynamic_amount: z.ZodDefault<z.ZodNumber>;
    makeup_gain_db: z.ZodDefault<z.ZodNumber>;
    target_lufs: z.ZodDefault<z.ZodNumber>;
    ceiling_db: z.ZodDefault<z.ZodNumber>;
    eq_low_shelf_db: z.ZodDefault<z.ZodNumber>;
    eq_mid_peak_db: z.ZodDefault<z.ZodNumber>;
    eq_high_shelf_db: z.ZodDefault<z.ZodNumber>;
    enable_deesser: z.ZodDefault<z.ZodBoolean>;
    enable_sheet_music: z.ZodDefault<z.ZodBoolean>;
}, "strip", z.ZodTypeAny, {
    preset: "default" | "pop_bright" | "hiphop_punch" | "warm_vintage" | "vocal_focus" | "punch_drums" | "cinematic_huge" | "classical_balance";
    air_db: number;
    dynamic_amount: number;
    makeup_gain_db: number;
    target_lufs: number;
    ceiling_db: number;
    eq_low_shelf_db: number;
    eq_mid_peak_db: number;
    eq_high_shelf_db: number;
    enable_deesser: boolean;
    enable_sheet_music: boolean;
}, {
    preset?: "default" | "pop_bright" | "hiphop_punch" | "warm_vintage" | "vocal_focus" | "punch_drums" | "cinematic_huge" | "classical_balance" | undefined;
    air_db?: number | undefined;
    dynamic_amount?: number | undefined;
    makeup_gain_db?: number | undefined;
    target_lufs?: number | undefined;
    ceiling_db?: number | undefined;
    eq_low_shelf_db?: number | undefined;
    eq_mid_peak_db?: number | undefined;
    eq_high_shelf_db?: number | undefined;
    enable_deesser?: boolean | undefined;
    enable_sheet_music?: boolean | undefined;
}>;
export type SmartMasteringPayload = z.infer<typeof SMART_MASTERING_PAYLOAD_SCHEMA>;
export declare const EXPORT_FORMAT_SCHEMA: z.ZodEnum<["mp3_320", "mp3_V0", "aac_256", "wav_16_44k", "wav_24_48k", "wav_24_96k", "flac_16_44k", "flac_24_96k", "stem_zip"]>;
export type ExportFormat = z.infer<typeof EXPORT_FORMAT_SCHEMA>;
export declare const CREATE_MASTERING_BODY_SCHEMA: z.ZodObject<{
    title: z.ZodString;
    input_object_key: z.ZodString;
    output_formats: z.ZodDefault<z.ZodArray<z.ZodEnum<["mp3_320", "mp3_V0", "aac_256", "wav_16_44k", "wav_24_48k", "wav_24_96k", "flac_16_44k", "flac_24_96k", "stem_zip"]>, "many">>;
    payload: z.ZodObject<{
        preset: z.ZodDefault<z.ZodEnum<["default", "pop_bright", "hiphop_punch", "warm_vintage", "vocal_focus", "punch_drums", "cinematic_huge", "classical_balance"]>>;
        air_db: z.ZodDefault<z.ZodNumber>;
        dynamic_amount: z.ZodDefault<z.ZodNumber>;
        makeup_gain_db: z.ZodDefault<z.ZodNumber>;
        target_lufs: z.ZodDefault<z.ZodNumber>;
        ceiling_db: z.ZodDefault<z.ZodNumber>;
        eq_low_shelf_db: z.ZodDefault<z.ZodNumber>;
        eq_mid_peak_db: z.ZodDefault<z.ZodNumber>;
        eq_high_shelf_db: z.ZodDefault<z.ZodNumber>;
        enable_deesser: z.ZodDefault<z.ZodBoolean>;
        enable_sheet_music: z.ZodDefault<z.ZodBoolean>;
    }, "strip", z.ZodTypeAny, {
        preset: "default" | "pop_bright" | "hiphop_punch" | "warm_vintage" | "vocal_focus" | "punch_drums" | "cinematic_huge" | "classical_balance";
        air_db: number;
        dynamic_amount: number;
        makeup_gain_db: number;
        target_lufs: number;
        ceiling_db: number;
        eq_low_shelf_db: number;
        eq_mid_peak_db: number;
        eq_high_shelf_db: number;
        enable_deesser: boolean;
        enable_sheet_music: boolean;
    }, {
        preset?: "default" | "pop_bright" | "hiphop_punch" | "warm_vintage" | "vocal_focus" | "punch_drums" | "cinematic_huge" | "classical_balance" | undefined;
        air_db?: number | undefined;
        dynamic_amount?: number | undefined;
        makeup_gain_db?: number | undefined;
        target_lufs?: number | undefined;
        ceiling_db?: number | undefined;
        eq_low_shelf_db?: number | undefined;
        eq_mid_peak_db?: number | undefined;
        eq_high_shelf_db?: number | undefined;
        enable_deesser?: boolean | undefined;
        enable_sheet_music?: boolean | undefined;
    }>;
}, "strip", z.ZodTypeAny, {
    title: string;
    input_object_key: string;
    output_formats: ("mp3_320" | "wav_16_44k" | "mp3_V0" | "aac_256" | "wav_24_48k" | "wav_24_96k" | "flac_16_44k" | "flac_24_96k" | "stem_zip")[];
    payload: {
        preset: "default" | "pop_bright" | "hiphop_punch" | "warm_vintage" | "vocal_focus" | "punch_drums" | "cinematic_huge" | "classical_balance";
        air_db: number;
        dynamic_amount: number;
        makeup_gain_db: number;
        target_lufs: number;
        ceiling_db: number;
        eq_low_shelf_db: number;
        eq_mid_peak_db: number;
        eq_high_shelf_db: number;
        enable_deesser: boolean;
        enable_sheet_music: boolean;
    };
}, {
    title: string;
    input_object_key: string;
    payload: {
        preset?: "default" | "pop_bright" | "hiphop_punch" | "warm_vintage" | "vocal_focus" | "punch_drums" | "cinematic_huge" | "classical_balance" | undefined;
        air_db?: number | undefined;
        dynamic_amount?: number | undefined;
        makeup_gain_db?: number | undefined;
        target_lufs?: number | undefined;
        ceiling_db?: number | undefined;
        eq_low_shelf_db?: number | undefined;
        eq_mid_peak_db?: number | undefined;
        eq_high_shelf_db?: number | undefined;
        enable_deesser?: boolean | undefined;
        enable_sheet_music?: boolean | undefined;
    };
    output_formats?: ("mp3_320" | "wav_16_44k" | "mp3_V0" | "aac_256" | "wav_24_48k" | "wav_24_96k" | "flac_16_44k" | "flac_24_96k" | "stem_zip")[] | undefined;
}>;
export type CreateMasteringBody = z.infer<typeof CREATE_MASTERING_BODY_SCHEMA>;
export declare const LOUDNESS_REPORT_PER_PLATFORM_SCHEMA: z.ZodObject<{
    platform: z.ZodString;
    integrated_lufs: z.ZodNullable<z.ZodNumber>;
    lra: z.ZodNullable<z.ZodNumber>;
    true_peak_db: z.ZodNullable<z.ZodNumber>;
    passed: z.ZodBoolean;
}, "strip", z.ZodTypeAny, {
    platform: string;
    integrated_lufs: number | null;
    lra: number | null;
    true_peak_db: number | null;
    passed: boolean;
}, {
    platform: string;
    integrated_lufs: number | null;
    lra: number | null;
    true_peak_db: number | null;
    passed: boolean;
}>;
export declare const LOUDNESS_REPORT_SCHEMA: z.ZodObject<{
    input_duration_sec: z.ZodNumber;
    output_duration_sec: z.ZodNumber;
    integrated_lufs: z.ZodNumber;
    lra_lu: z.ZodNumber;
    true_peak_db: z.ZodNumber;
    per_platform: z.ZodArray<z.ZodObject<{
        platform: z.ZodString;
        integrated_lufs: z.ZodNullable<z.ZodNumber>;
        lra: z.ZodNullable<z.ZodNumber>;
        true_peak_db: z.ZodNullable<z.ZodNumber>;
        passed: z.ZodBoolean;
    }, "strip", z.ZodTypeAny, {
        platform: string;
        integrated_lufs: number | null;
        lra: number | null;
        true_peak_db: number | null;
        passed: boolean;
    }, {
        platform: string;
        integrated_lufs: number | null;
        lra: number | null;
        true_peak_db: number | null;
        passed: boolean;
    }>, "many">;
    sheet_music_pdf_path: z.ZodOptional<z.ZodString>;
    sheet_music_mid_path: z.ZodOptional<z.ZodString>;
    processing_wall_ms: z.ZodNumber;
    engine: z.ZodEnum<["ffmpeg", "native"]>;
    md5_output: z.ZodOptional<z.ZodString>;
}, "strip", z.ZodTypeAny, {
    integrated_lufs: number;
    true_peak_db: number;
    input_duration_sec: number;
    output_duration_sec: number;
    lra_lu: number;
    per_platform: {
        platform: string;
        integrated_lufs: number | null;
        lra: number | null;
        true_peak_db: number | null;
        passed: boolean;
    }[];
    processing_wall_ms: number;
    engine: "ffmpeg" | "native";
    sheet_music_pdf_path?: string | undefined;
    sheet_music_mid_path?: string | undefined;
    md5_output?: string | undefined;
}, {
    integrated_lufs: number;
    true_peak_db: number;
    input_duration_sec: number;
    output_duration_sec: number;
    lra_lu: number;
    per_platform: {
        platform: string;
        integrated_lufs: number | null;
        lra: number | null;
        true_peak_db: number | null;
        passed: boolean;
    }[];
    processing_wall_ms: number;
    engine: "ffmpeg" | "native";
    sheet_music_pdf_path?: string | undefined;
    sheet_music_mid_path?: string | undefined;
    md5_output?: string | undefined;
}>;
export type LoudnessReport = z.infer<typeof LOUDNESS_REPORT_SCHEMA>;
//# sourceMappingURL=mastering.dto.d.ts.map