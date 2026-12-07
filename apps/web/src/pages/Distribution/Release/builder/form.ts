import type { ReleaseDraftDto, ReleaseDraftTrackDto, ReleasePatchDto } from "@airtone/shared";
import type { ReleaseForm, TrackFields } from "./types";

export function formFromDraft(d: ReleaseDraftDto): ReleaseForm {
  return {
    title: d.title === "Untitled Release" ? "" : d.title,
    release_type: d.release_type,
    primary_artist_id: d.primary_artist_id != null ? String(d.primary_artist_id) : "",
    label_id: d.label_id != null ? String(d.label_id) : "",
    publisher_id: d.publisher_id != null ? String(d.publisher_id) : "",
    publisher: d.publisher ?? "",
    publisher_year: d.publisher_year ?? "",
    copyright_holder: d.copyright_holder ?? "",
    copyright_holder_year: d.copyright_holder_year ?? "",
    release_date: d.release_date ?? "",
    original_date: d.original_date ?? "",
    language: d.language ?? "",
    primary_genre: d.primary_genre ?? "",
    move_music_subgenre: d.move_music_subgenre ?? "",
    catalogue_number: d.catalogue_number ?? "",
    explicit: d.explicit,
    youtube_declaration: d.youtube_declaration,
    youtube_cid_strategy: d.youtube_cid_strategy || "MONETIZE",
    territory: d.territory ?? "worldwide",
    countries: d.countries ?? [],
    exclusive_shop: d.exclusive_shop != null ? String(d.exclusive_shop) : "",
    exclusive_date: d.exclusive_date ?? "",
    dolby_atmos: d.dolby_atmos,
    content_declaration: d.content_declaration,
    contributors: d.contributors,
    move_music_stores: d.move_music_stores ?? [],
  };
}

export function buildReleasePatch(f: ReleaseForm): ReleasePatchDto {
  return {
    title: f.title.trim(),
    release_type: f.release_type,
    primary_artist_id: f.primary_artist_id ? Number(f.primary_artist_id) : null,
    label_id: f.label_id ? Number(f.label_id) : null,
    publisher_id: f.publisher_id ? Number(f.publisher_id) : null,
    publisher: f.publisher.trim() || null,
    publisher_year: f.publisher_year.trim() || null,
    copyright_holder: f.copyright_holder.trim() || null,
    copyright_holder_year: f.copyright_holder_year.trim() || null,
    release_date: f.release_date || null,
    original_date: f.original_date || null,
    language: f.language || null,
    primary_genre: f.primary_genre || null,
    catalogue_number: f.catalogue_number.trim() || null,
    explicit: f.explicit,
    youtube_declaration: f.youtube_declaration,
    youtube_cid_strategy: f.youtube_cid_strategy,
    territory: f.territory || null,
    countries: f.territory === "worldwide" ? null : f.countries,
    exclusive_shop: f.exclusive_shop ? Number(f.exclusive_shop) : null,
    exclusive_date: f.exclusive_date || null,
    dolby_atmos: f.dolby_atmos,
    content_declaration: f.content_declaration,
    contributors: f.contributors,
    move_music_meta: {
      move_music_subgenre: f.move_music_subgenre || null,
      move_music_stores: f.move_music_stores,
    },
  };
}

export function fieldsFromTrack(t: ReleaseDraftTrackDto): TrackFields {
  return {
    title: t.title,
    // 上游返回大写语言码（如 ZH），选项是 ISO 小写码，统一小写避免下拉匹配失败
    language: (t.language ?? "").toLowerCase(),
    genre: t.genre_code ?? "",
    subgenre: t.subgenre_code ?? "",
    ai: t.ai_declaration ?? "",
    explicit: t.explicit,
    albumOnly: t.album_only,
    mixName: t.mix_name ?? "",
    keywords: t.keywords ?? "",
    caption: t.caption ?? "",
    isrc: (t.isrc ?? "").toUpperCase(),
  };
}

/** 组装曲目局部更新：meta_data 上游是整体替换，须合并现值；AI 声明只存在于 meta_data。 */
export function buildTrackPatch(f: TrackFields, t: ReleaseDraftTrackDto, includeIsrc: boolean): Record<string, unknown> {
  const meta: Record<string, unknown> = { ...(t.meta_data ?? {}) };
  if (f.subgenre) {
    meta.subgenre_code = f.subgenre;
    delete meta.subgenre;
  } else {
    delete meta.subgenre_code;
    delete meta.subgenre;
  }
  meta.explicit = f.explicit;
  meta.album_only = f.albumOnly;
  meta.mix_name = f.mixName.trim() || null;
  if (f.ai) meta.ai_declaration = f.ai;
  else delete meta.ai_declaration;

  const patch: Record<string, unknown> = {
    // 上游把 null 视为「不更新」，置空必须传空字符串才会真正清空
    language: f.language,
    genre_code: f.genre,
    keywords: f.keywords.trim(),
    caption: f.caption.trim(),
    meta_data: meta,
  };
  if (f.title.trim()) patch.title = f.title.trim();
  // ISRC 只在用户真正改动时提交，避免把系统分配的 ISRC 一并回传而被上游拒绝
  if (includeIsrc) patch.isrc = f.isrc.trim().toUpperCase();
  return patch;
}
