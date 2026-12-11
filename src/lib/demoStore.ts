import { evaluateGrowthRecord } from '../data/whoKemenkesStandards';
import type {
  ChildProfile,
  GrowthLog,
  MilestoneCheck,
  SymptomEpisode,
  VitalSymptomLog,
} from '../types/kia';

export const DEMO_USER_UID = 'demo_parent_uid';
export const DEMO_IDLE_TIMEOUT_MS = 5 * 60 * 1000; // 5 menit
const DEMO_STORAGE_KEY = 'sikecil_demo_session_v1';

export interface DemoWorkspaceState {
  children: ChildProfile[];
  growthLogsByChild: Record<string, GrowthLog[]>;
  milestonesByChild: Record<string, MilestoneCheck[]>;
  episodesByChild: Record<string, SymptomEpisode[]>;
  vitalLogsByEpisode: Record<string, VitalSymptomLog[]>;
}

interface StoredDemoSession {
  active: boolean;
  lastActiveAt: number;
  state: DemoWorkspaceState;
}

function addMonthsIso(birthDateStr: string, monthsToAdd: number): string {
  const [y, m, d] = birthDateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1 + monthsToAdd, d));
  return dt.toISOString().slice(0, 10);
}

function yearsAgoIso(years: number): string {
  const now = new Date();
  const dt = new Date(
    Date.UTC(now.getUTCFullYear() - years, now.getUTCMonth(), now.getUTCDate())
  );
  return dt.toISOString().slice(0, 10);
}

function daysAgoIso(days: number): string {
  const dt = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
  return dt.toISOString().slice(0, 10);
}

export function buildFreshDemoState(): DemoWorkspaceState {
  const boyId = 'demo_anak_laki_3th';
  const girlId = 'demo_anak_perempuan_4th';
  const boyBirth = yearsAgoIso(3);
  const girlBirth = yearsAgoIso(4);
  const todayStr = new Date().toISOString().slice(0, 10);

  const boyChild: ChildProfile = {
    id: boyId,
    parent_id: DEMO_USER_UID,
    shared_emails: [],
    full_name: 'Rafka Pratama (Demo)',
    birth_date: boyBirth,
    gender: 'L',
    blood_type: 'O',
    allergies: ['Debu rumah'],
    immunization_notes: [
      'HB0',
      'BCG',
      'OPV1',
      'DPT1',
      'OPV2',
      'PCV1',
      'RV1',
      'DPT2',
      'OPV3',
      'PCV2',
      'DPT3',
      'OPV4',
      'IPV1',
      'MR1',
      'IPV2',
      'PCV3',
    ],
  };

  const girlChild: ChildProfile = {
    id: girlId,
    parent_id: DEMO_USER_UID,
    shared_emails: [],
    full_name: 'Nayla Putri (Demo)',
    birth_date: girlBirth,
    gender: 'P',
    blood_type: 'A',
    allergies: ['Susu sapi'],
    immunization_notes: [
      'HB0',
      'BCG',
      'OPV1',
      'DPT1',
      'OPV2',
      'PCV1',
      'DPT2',
      'OPV3',
      'DPT3',
      'OPV4',
      'IPV1',
      'MR1',
      'IPV2',
      'PCV3',
      'DPT_B',
      'MR2',
    ],
  };

  const buildGrowthLogs = (
    gender: 'L' | 'P',
    birthDate: string,
    rows: Array<{
      id: string;
      months: number;
      weight: number;
      height: number;
      hc: number;
      pos: 'recumbent' | 'standing';
      note: string;
    }>
  ): GrowthLog[] => {
    let prevWeight: number | null = null;
    return rows.map((row) => {
      const recDate = addMonthsIso(birthDate, row.months);
      const evalRes = evaluateGrowthRecord({
        gender,
        birthDate,
        recordedAt: recDate,
        weightKg: row.weight,
        heightCm: row.height,
        position: row.pos,
        previousWeightKg: prevWeight,
      });
      prevWeight = row.weight;
      return {
        id: row.id,
        created_by_uid: DEMO_USER_UID,
        recorded_at: recDate,
        entry_type: row.months < 36 ? 'historical_kia' : 'realtime',
        age_days_at_record: evalRes.age_days_at_record,
        age_months_at_record: evalRes.age_months_at_record,
        weight_kg: row.weight,
        height_cm: row.height,
        measurement_position: row.pos,
        head_circumference_cm: row.hc,
        z_score_bb_u: evalRes.z_score_bb_u,
        z_score_pb_tb_u: evalRes.z_score_pb_tb_u,
        status_gizi: evalRes.status_gizi,
        weight_trend_alert: evalRes.weight_trend_alert,
        scan_kia_image_url: '',
        notes: row.note,
      };
    });
  };

  const boyGrowth = buildGrowthLogs('L', boyBirth, [
    { id: 'd_b_0', months: 0, weight: 3.3, height: 50.0, hc: 34.5, pos: 'recumbent', note: 'Lahir sehat di RS' },
    { id: 'd_b_6', months: 6, weight: 7.9, height: 67.8, hc: 43.2, pos: 'recumbent', note: 'Mulai MPASI awal' },
    { id: 'd_b_12', months: 12, weight: 9.7, height: 76.0, hc: 46.0, pos: 'recumbent', note: 'Posyandu Melati' },
    { id: 'd_b_24', months: 24, weight: 12.2, height: 87.5, hc: 48.2, pos: 'standing', note: 'Kontrol 2 tahun' },
    { id: 'd_b_36', months: 36, weight: 14.4, height: 96.2, hc: 49.5, pos: 'standing', note: 'Timbang berkala usia 3 tahun' },
  ]);

  const girlGrowth = buildGrowthLogs('P', girlBirth, [
    { id: 'd_g_0', months: 0, weight: 3.2, height: 49.2, hc: 34.0, pos: 'recumbent', note: 'Lahir cukup bulan' },
    { id: 'd_g_12', months: 12, weight: 8.9, height: 74.0, hc: 45.2, pos: 'recumbent', note: 'Posyandu Anggrek' },
    { id: 'd_g_24', months: 24, weight: 11.5, height: 85.8, hc: 47.4, pos: 'standing', note: 'Kontrol 2 tahun' },
    { id: 'd_g_36', months: 36, weight: 13.9, height: 95.0, hc: 48.8, pos: 'standing', note: 'Kontrol 3 tahun' },
    { id: 'd_g_48', months: 48, weight: 16.0, height: 102.8, hc: 49.8, pos: 'standing', note: 'Timbang berkala usia 4 tahun' },
  ]);

  const epId = 'demo_ep1';
  const sevenDaysStartStr = daysAgoIso(6);
  const boyEpisode: SymptomEpisode = {
    id: epId,
    created_by_uid: DEMO_USER_UID,
    title: 'Demam Ringan & Batuk Pilek (7 Hari)',
    started_at: `${sevenDaysStartStr}T06:30`,
    ended_at: '',
    status: 'active',
    red_flags_detected: [],
  };

  const dailySlots = [
    { time: '06:30', tempOffset: 0.2 },
    { time: '10:00', tempOffset: 0.6 },
    { time: '13:30', tempOffset: -0.1 },
    { time: '17:30', tempOffset: 0.4 },
    { time: '21:00', tempOffset: -0.3 },
  ];
  const dayProfiles = [
    {
      baseTemp: 38.0,
      rr: 25,
      symptoms: ['Demam', 'Pilek / Hidung Tersumbat'],
      medAtSlot1: true,
      note: 'Awal keluhan: demam mulai naik dan hidung berair.',
    },
    {
      baseTemp: 38.5,
      rr: 26,
      symptoms: ['Demam', 'Batuk', 'Pilek / Hidung Tersumbat', 'Nafsu Makan Turun'],
      medAtSlot1: true,
      note: 'Demam puncak, diberikan obat penurun panas & cairan cukup.',
    },
    {
      baseTemp: 38.2,
      rr: 25,
      symptoms: ['Demam', 'Batuk', 'Pilek / Hidung Tersumbat'],
      medAtSlot1: true,
      note: 'Demam mulai berangsur mereda setelah minum obat.',
    },
    {
      baseTemp: 37.7,
      rr: 24,
      symptoms: ['Batuk', 'Pilek / Hidung Tersumbat'],
      medAtSlot1: false,
      note: 'Demam ringan (subfebris), anak mulai mau makan bubur hangat.',
    },
    {
      baseTemp: 37.4,
      rr: 23,
      symptoms: ['Batuk', 'Pilek / Hidung Tersumbat'],
      medAtSlot1: false,
      note: 'Batuk berkurang, tidak ada demam tinggi.',
    },
    {
      baseTemp: 37.0,
      rr: 22,
      symptoms: ['Pilek / Hidung Tersumbat'],
      medAtSlot1: false,
      note: 'Kondisi semakin membaik, tidur nyenyak.',
    },
    {
      baseTemp: 36.8,
      rr: 22,
      symptoms: [],
      medAtSlot1: false,
      note: 'Suhu stabil normal, anak kembali aktif.',
    },
  ];

  const vitals: VitalSymptomLog[] = [];
  for (let dayIdx = 0; dayIdx < 7; dayIdx++) {
    const daysAgo = 6 - dayIdx;
    const dateStr = daysAgoIso(daysAgo);
    const profile = dayProfiles[dayIdx];
    for (let slotIdx = 0; slotIdx < 5; slotIdx++) {
      const slot = dailySlots[slotIdx];
      const tempVal = Number((profile.baseTemp + slot.tempOffset).toFixed(1));
      const giveMed =
        (profile.medAtSlot1 && slotIdx === 1) || (dayIdx === 1 && slotIdx === 3);
      vitals.push({
        id: `demo_v_${dayIdx + 1}_${slotIdx + 1}`,
        created_by_uid: DEMO_USER_UID,
        logged_at: `${dateStr}T${slot.time}`,
        temperature_c: tempVal,
        measurement_site: 'axillary',
        respiratory_rate_bpm: profile.rr,
        symptoms: profile.symptoms,
        hydration_status: {
          bak_frequency_per_day: dayIdx <= 1 ? 5 : 6,
          urine_color: 'Jernih/Normal',
          bab_frequency_per_day: 1,
          stool_consistency: 'Normal',
          vomit_count: 0,
          intake_level: dayIdx === 1 ? 'Menurun' : 'Baik/Mau Minum',
        },
        medication_given: giveMed
          ? { name: 'Parasetamol Sirup', dose: '5 ml', given_at: slot.time }
          : { name: '', dose: '', given_at: '' },
        clinical_photo_url: '',
        notes: profile.note,
      });
    }
  }

  // Second child (Nayla) resolved episode so both demo children have full curves & history
  const girlEpId = 'demo_girl_ep1';
  const girlEpisode: SymptomEpisode = {
    id: girlEpId,
    created_by_uid: DEMO_USER_UID,
    title: 'Demam Subfebris & Batuk (Selesai)',
    started_at: `${daysAgoIso(5)}T07:00`,
    ended_at: `${daysAgoIso(3)}T19:00`,
    status: 'resolved',
    red_flags_detected: [],
  };

  const girlVitalOffsets = [
    { daysAgo: 5, time: '07:00', temp: 37.9, rr: 23, sym: ['Demam', 'Batuk'], med: 'Parasetamol Sirup 6 ml', note: 'Mulai hangat pagi hari.' },
    { daysAgo: 5, time: '14:00', temp: 38.6, rr: 24, sym: ['Demam', 'Batuk', 'Nafsu Makan Turun'], med: 'Parasetamol Sirup 6 ml', note: 'Minum banyak air putih dan kompres hangat.' },
    { daysAgo: 5, time: '20:30', temp: 37.6, rr: 22, sym: ['Batuk'], med: '', note: 'Suhu berangsur turun.' },
    { daysAgo: 4, time: '07:30', temp: 37.4, rr: 22, sym: ['Batuk', 'Pilek / Hidung Tersumbat'], med: '', note: 'Sudah mau sarapan bubur ayam.' },
    { daysAgo: 4, time: '14:30', temp: 37.2, rr: 21, sym: ['Batuk'], med: '', note: 'Anak ceria bermain di rumah.' },
    { daysAgo: 4, time: '20:00', temp: 36.9, rr: 21, sym: [], med: '', note: 'Suhu normal.' },
    { daysAgo: 3, time: '08:00', temp: 36.7, rr: 20, sym: [], med: '', note: 'Pulih penuh dan aktif.' },
  ];

  const girlVitals: VitalSymptomLog[] = girlVitalOffsets.map((item, idx) => ({
    id: `demo_gv_${idx + 1}`,
    created_by_uid: DEMO_USER_UID,
    logged_at: `${daysAgoIso(item.daysAgo)}T${item.time}`,
    temperature_c: item.temp,
    measurement_site: 'axillary',
    respiratory_rate_bpm: item.rr,
    symptoms: item.sym,
    hydration_status: {
      bak_frequency_per_day: 6,
      urine_color: 'Jernih/Normal',
      bab_frequency_per_day: 1,
      stool_consistency: 'Normal',
      vomit_count: 0,
      intake_level: item.temp >= 38.5 ? 'Menurun' : 'Baik/Mau Minum',
    },
    medication_given: item.med
      ? { name: 'Parasetamol Sirup', dose: '6 ml', given_at: item.time }
      : { name: '', dose: '', given_at: '' },
    clinical_photo_url: '',
    notes: item.note,
  }));

  return {
    children: [boyChild, girlChild],
    growthLogsByChild: {
      [boyId]: boyGrowth,
      [girlId]: girlGrowth,
    },
    milestonesByChild: {
      [boyId]: [
        {
          id: 'demo_kpsp_36',
          created_by_uid: DEMO_USER_UID,
          checked_at: todayStr,
          age_group_months: 36,
          answers: {
            k36_1: true,
            k36_2: true,
            k36_3: true,
            k36_4: true,
            k36_5: true,
            k36_6: true,
          },
          yes_count: 6,
          total_count: 6,
          result_status: 'Sesuai (S)',
        },
      ],
      [girlId]: [
        {
          id: 'demo_kpsp_60',
          created_by_uid: DEMO_USER_UID,
          checked_at: todayStr,
          age_group_months: 60,
          answers: {
            k60_1: true,
            k60_2: true,
            k60_3: true,
            k60_4: true,
            k60_5: true,
            k60_6: true,
          },
          yes_count: 6,
          total_count: 6,
          result_status: 'Sesuai (S)',
        },
      ],
    },
    episodesByChild: {
      [boyId]: [boyEpisode],
      [girlId]: [girlEpisode],
    },
    vitalLogsByEpisode: {
      [epId]: vitals,
      [girlEpId]: girlVitals,
    },
  };
}

export function loadDemoSession(): StoredDemoSession | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(DEMO_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StoredDemoSession;
    if (!parsed?.active || !parsed.lastActiveAt || !parsed.state) {
      window.localStorage.removeItem(DEMO_STORAGE_KEY);
      return null;
    }
    if (Date.now() - parsed.lastActiveAt > DEMO_IDLE_TIMEOUT_MS) {
      window.localStorage.removeItem(DEMO_STORAGE_KEY);
      return null;
    }
    return parsed;
  } catch {
    window.localStorage.removeItem(DEMO_STORAGE_KEY);
    return null;
  }
}

export function startFreshDemoSession(): StoredDemoSession {
  const session: StoredDemoSession = {
    active: true,
    lastActiveAt: Date.now(),
    state: buildFreshDemoState(),
  };
  if (typeof window !== 'undefined') {
    window.localStorage.setItem(DEMO_STORAGE_KEY, JSON.stringify(session));
  }
  return session;
}

export function saveDemoSession(state: DemoWorkspaceState, touch = true): number {
  const existing = loadDemoSession();
  const lastActiveAt = touch ? Date.now() : existing?.lastActiveAt || Date.now();
  if (typeof window !== 'undefined') {
    const payload: StoredDemoSession = {
      active: true,
      lastActiveAt,
      state,
    };
    window.localStorage.setItem(DEMO_STORAGE_KEY, JSON.stringify(payload));
  }
  return lastActiveAt;
}

export function clearDemoSession() {
  if (typeof window !== 'undefined') {
    window.localStorage.removeItem(DEMO_STORAGE_KEY);
  }
}
