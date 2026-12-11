export type Gender = 'L' | 'P';
export type BloodType = 'A' | 'B' | 'AB' | 'O' | 'Belum diketahui';
export type MeasurementPosition = 'recumbent' | 'standing';
export type GrowthEntryType = 'realtime' | 'historical_kia';
export type MeasurementSite = 'axillary' | 'forehead' | 'ear';
export type ReportType = 'illness_episode' | 'growth_kia' | 'all_in_one';
export type MilestoneResultStatus = 'Sesuai (S)' | 'Meragukan (M)' | 'Penyimpangan (P)';

export interface UserProfile {
  uid: string;
  name: string;
  email: string;
  role: 'parent' | 'doctor';
  created_at?: unknown;
  updated_at?: unknown;
}

export interface ChildProfile {
  id: string;
  parent_id: string;
  shared_emails: string[];
  full_name: string;
  birth_date: string; // YYYY-MM-DD
  gender: Gender;
  blood_type: BloodType;
  allergies: string[];
  immunization_notes: string[];
  created_at?: unknown;
  updated_at?: unknown;
}

export interface GrowthLog {
  id: string;
  created_by_uid: string;
  recorded_at: string; // YYYY-MM-DD
  created_at?: unknown;
  entry_type: GrowthEntryType;
  age_days_at_record: number;
  age_months_at_record: number;
  weight_kg: number;
  height_cm: number;
  measurement_position: MeasurementPosition;
  head_circumference_cm: number;
  z_score_bb_u: number;
  z_score_pb_tb_u: number;
  status_gizi: string;
  weight_trend_alert: boolean;
  scan_kia_image_url: string;
  notes: string;
}

export interface MilestoneCheck {
  id: string;
  created_by_uid: string;
  checked_at: string; // YYYY-MM-DD
  created_at?: unknown;
  age_group_months: number;
  answers: Record<string, boolean>;
  yes_count: number;
  total_count: number;
  result_status: MilestoneResultStatus;
}

export interface SymptomEpisode {
  id: string;
  created_by_uid: string;
  title: string;
  started_at: string;
  ended_at: string;
  status: 'active' | 'resolved';
  red_flags_detected: string[];
  created_at?: unknown;
  updated_at?: unknown;
}

export interface HydrationStatus {
  bak_frequency_per_day: number;
  urine_color: 'Jernih/Normal' | 'Kuning Pekat' | 'Jarang/Kering';
  bab_frequency_per_day: number;
  stool_consistency: 'Normal' | 'Lembek' | 'Cair/Diare' | 'Berdarah/Lendir' | 'Keras';
  vomit_count: number;
  intake_level: 'Baik/Mau Minum' | 'Menurun' | 'Menolak Minum/ASI';
}

export interface MedicationGiven {
  name: string;
  dose: string;
  given_at: string;
}

export interface VitalSymptomLog {
  id: string;
  created_by_uid: string;
  logged_at: string; // ISO datetime
  created_at?: unknown;
  temperature_c: number;
  measurement_site: MeasurementSite;
  respiratory_rate_bpm: number;
  symptoms: string[];
  hydration_status: HydrationStatus;
  medication_given: MedicationGiven;
  clinical_photo_url: string;
  notes: string;
}

export interface MedicalReport {
  id: string;
  created_by_uid: string;
  report_type: ReportType;
  title: string;
  generated_at?: unknown;
  episode_id: string;
  share_id: string;
  is_revoked: boolean;
  expires_at?: unknown;
}

export interface SharedReportSummaryPayload {
  child_name: string;
  gender: Gender;
  birth_date: string;
  age_label: string;
  blood_type: string;
  allergies: string[];
  immunizations_completed: string[];
  report_title: string;
  generated_label: string;
  growth_summary?: Array<{
    recorded_at: string;
    age_months: number;
    weight_kg: number;
    height_cm: number;
    z_bb_u: number;
    z_pb_u: number;
    status_gizi: string;
    trend_alert: boolean;
  }>;
  latest_kpsp?: {
    checked_at: string;
    age_group_months: number;
    result_status: string;
    yes_count: number;
    total_count: number;
  } | null;
  episode_summary?: {
    title: string;
    started_at: string;
    status: string;
    window_days?: 1 | 3 | 7;
    red_flags: string[];
    vitals: Array<{
      logged_at: string;
      temperature_c: number;
      site: string;
      rr_bpm: number;
      symptoms: string[];
      med: string;
      hydration: string;
      notes: string;
      photo_url?: string;
    }>;
  } | null;
  nutrition_advice?: string;
}

export interface SharedReport {
  id: string;
  parent_id: string;
  child_id: string;
  report_type: ReportType;
  summary_payload: SharedReportSummaryPayload;
  is_revoked: boolean;
  created_at?: unknown;
  expires_at?: unknown;
}

export type AppGeneralAccessMode = 'restricted' | 'anyone_with_link';

export interface AppAccessConfig {
  general_access: AppGeneralAccessMode;
  updated_by_uid: string;
  updated_at?: unknown;
}

export interface AppInvite {
  id: string;
  email: string;
  note: string;
  status: 'active' | 'revoked';
  invited_by_uid: string;
  created_at?: unknown;
  updated_at?: unknown;
}

