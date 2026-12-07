import type { Dispatch, SetStateAction } from "react";
import type { ContributorDto } from "@airtone/shared";

/** 翻译函数（react-i18next `t` 的简化签名）。 */
export type Tr = (k: string, o?: any) => string;

export type Step = 1 | 2 | 3 | 4;

/** 发行级表单（对齐上游 `form` 对象，仅保留草稿可编辑字段）。 */
export interface ReleaseForm {
  title: string;
  release_type: string;
  primary_artist_id: string;
  label_id: string;
  publisher_id: string;
  publisher: string;
  publisher_year: string;
  copyright_holder: string;
  copyright_holder_year: string;
  release_date: string;
  original_date: string;
  language: string;
  primary_genre: string;
  move_music_subgenre: string;
  catalogue_number: string;
  explicit: boolean;
  youtube_declaration: boolean;
  youtube_cid_strategy: string;
  territory: string;
  countries: string[];
  exclusive_shop: string;
  exclusive_date: string;
  dolby_atmos: boolean;
  content_declaration: number | null;
  contributors: ContributorDto[];
  move_music_stores: string[];
}

export interface TrackFields {
  title: string;
  language: string;
  genre: string;
  subgenre: string;
  ai: string;
  explicit: boolean;
  albumOnly: boolean;
  mixName: string;
  keywords: string;
  caption: string;
  isrc: string;
}

export type CreditIssue = { role: string; kind: "missing" | "entity" | "type" | "sync" };

export interface UploadQueueItem {
  id: number;
  name: string;
  statusText: string;
  progress: number;
}

export interface StepProps {
  form: ReleaseForm;
  setForm: Dispatch<SetStateAction<ReleaseForm | null>>;
  tr: Tr;
  disabled: boolean;
}
