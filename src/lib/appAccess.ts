import {
  collection,
  doc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  writeBatch,
} from 'firebase/firestore';
import { evaluateGrowthRecord } from '../data/whoKemenkesStandards';
import { db, handleFirestoreError, OperationType } from './firebase';

export const APP_OWNER_EMAIL = 'hamdaniclan@gmail.com';

export const DUMMY_CHILD_IDS = [
  'dummy_anak_laki_3th',
  'dummy_anak_perempuan_4th',
] as const;

export function getDummyChildIdsForUser(uid: string): [string, string] {
  const safeUid = uid.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 28) || 'user';
  return [`dummy_${safeUid}_boy`, `dummy_${safeUid}_girl`];
}

export function isAppOwnerEmail(email?: string | null): boolean {
  return (email || '').trim().toLowerCase() === APP_OWNER_EMAIL;
}

export function isDummyChildId(childId?: string | null): boolean {
  if (!childId) return false;
  if ((DUMMY_CHILD_IDS as readonly string[]).includes(childId)) return true;
  return childId.startsWith('dummy_') && (childId.endsWith('_boy') || childId.endsWith('_girl'));
}

export function isDevPreviewHost(): boolean {
  if (typeof window === 'undefined') return false;
  return window.location.origin.includes('://ais-dev-');
}

export function getPublicAppOrigin(preferPublished = false): string {
  if (typeof window === 'undefined') return '';
  const origin = window.location.origin;
  if (preferPublished && origin.includes('://ais-dev-')) {
    return origin.replace('://ais-dev-', '://ais-pre-');
  }
  return origin;
}

export function emailToInviteId(email: string): string {
  return email
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '_');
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

export async function seedDummyChildrenForUser(uid: string): Promise<void> {
  const boyBirth = yearsAgoIso(3); // tepat 3 tahun (36 bulan)
  const girlBirth = yearsAgoIso(4); // tepat 4 tahun (48 bulan)

  const boyLogs = [
    { id: 'dummy_g0', months: 0, weight: 3.3, height: 50.0, hc: 34.5, pos: 'recumbent' as const, note: 'Lahir sehat di RS' },
    { id: 'dummy_g1', months: 12, weight: 9.5, height: 75.5, hc: 46.0, pos: 'recumbent' as const, note: 'Posyandu 12 bulan (Buku KIA)' },
    { id: 'dummy_g2', months: 24, weight: 12.1, height: 87.2, hc: 48.2, pos: 'standing' as const, note: 'Penimbangan berkala 2 tahun' },
    { id: 'dummy_g3', months: 30, weight: 13.2, height: 91.6, hc: 48.8, pos: 'standing' as const, note: 'Penimbangan Posyandu' },
    { id: 'dummy_g4', months: 36, weight: 14.3, height: 96.0, hc: 49.4, pos: 'standing' as const, note: 'Pemeriksaan usia 3 tahun' },
  ];

  const girlLogs = [
    { id: 'dummy_g0', months: 0, weight: 3.2, height: 49.2, hc: 34.0, pos: 'recumbent' as const, note: 'Lahir cukup bulan' },
    { id: 'dummy_g1', months: 24, weight: 11.4, height: 85.8, hc: 47.4, pos: 'standing' as const, note: 'Penimbangan usia 2 tahun' },
    { id: 'dummy_g2', months: 36, weight: 13.8, height: 94.8, hc: 48.5, pos: 'standing' as const, note: 'Penimbangan usia 3 tahun' },
    { id: 'dummy_g3', months: 42, weight: 14.9, height: 99.1, hc: 49.0, pos: 'standing' as const, note: 'Kontrol PAUD & Posyandu' },
    { id: 'dummy_g4', months: 48, weight: 16.0, height: 102.8, hc: 49.5, pos: 'standing' as const, note: 'Pemeriksaan usia 4 tahun' },
  ];

  const [boyId, girlId] = getDummyChildIdsForUser(uid);

  try {
    // Batch 1: parent child documents so they exist on the server before subcollection writes/reads
    const parentBatch = writeBatch(db);
    parentBatch.set(doc(db, 'children', boyId), {
      parent_id: uid,
      shared_emails: [],
      full_name: 'Rafka Pratama (Dummy)',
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
      created_at: serverTimestamp(),
      updated_at: serverTimestamp(),
    });

    parentBatch.set(doc(db, 'children', girlId), {
      parent_id: uid,
      shared_emails: [],
      full_name: 'Nayla Putri (Dummy)',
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
      created_at: serverTimestamp(),
      updated_at: serverTimestamp(),
    });
    await parentBatch.commit();

    // Batch 2: subcollection records after parent docs are committed on server
    const subBatch = writeBatch(db);

    const addGrowthSet = (
      childId: string,
      gender: 'L' | 'P',
      birthDate: string,
      rows: typeof boyLogs
    ) => {
      let prevWeight: number | null = null;
      for (const row of rows) {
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
        subBatch.set(doc(db, 'children', childId, 'growth_logs', row.id), {
          created_by_uid: uid,
          recorded_at: recDate,
          created_at: serverTimestamp(),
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
        });
      }
    };

    addGrowthSet(boyId, 'L', boyBirth, boyLogs);
    addGrowthSet(girlId, 'P', girlBirth, girlLogs);

    const todayStr = new Date().toISOString().slice(0, 10);
    subBatch.set(doc(db, 'children', boyId, 'milestone_checks', 'dummy_kpsp_36'), {
      created_by_uid: uid,
      checked_at: todayStr,
      created_at: serverTimestamp(),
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
    });

    subBatch.set(doc(db, 'children', girlId, 'milestone_checks', 'dummy_kpsp_60'), {
      created_by_uid: uid,
      checked_at: todayStr,
      created_at: serverTimestamp(),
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
    });

    const sevenDaysStartStr = daysAgoIso(6);
    subBatch.set(doc(db, 'children', boyId, 'symptom_episodes', 'dummy_ep1'), {
      created_by_uid: uid,
      title: 'Demam Ringan & Batuk Pilek (7 Hari)',
      started_at: `${sevenDaysStartStr}T06:30`,
      ended_at: '',
      status: 'active',
      red_flags_detected: [],
      created_at: serverTimestamp(),
      updated_at: serverTimestamp(),
    });

    subBatch.set(doc(db, 'children', girlId, 'symptom_episodes', 'dummy_girl_ep1'), {
      created_by_uid: uid,
      title: 'Demam Subfebris & Batuk (Selesai)',
      started_at: `${daysAgoIso(5)}T07:00`,
      ended_at: `${daysAgoIso(3)}T19:00`,
      status: 'resolved',
      red_flags_detected: [],
      created_at: serverTimestamp(),
      updated_at: serverTimestamp(),
    });

    await subBatch.commit();

    // Batch 3: 7 days x 5 logs/day (35 points for Rafka) + 7 points for Nayla
    const vitalBatch = writeBatch(db);
    const dailySlots = [
      { time: '06:30', tempOffset: 0.2 },
      { time: '10:00', tempOffset: 0.6 },
      { time: '13:30', tempOffset: -0.1 },
      { time: '17:30', tempOffset: 0.4 },
      { time: '21:00', tempOffset: -0.3 },
    ];
    const dayProfiles: Array<{
      baseTemp: number;
      rr: number;
      symptoms: string[];
      medAtSlot1: boolean;
      note: string;
    }> = [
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

    for (let dayIdx = 0; dayIdx < 7; dayIdx++) {
      const daysAgo = 6 - dayIdx;
      const dateStr = daysAgoIso(daysAgo);
      const profile = dayProfiles[dayIdx];

      for (let slotIdx = 0; slotIdx < 5; slotIdx++) {
        const slot = dailySlots[slotIdx];
        const tempC = Number(
          Math.min(40.0, Math.max(36.4, profile.baseTemp + slot.tempOffset)).toFixed(1)
        );
        const giveMed =
          (profile.medAtSlot1 && (slotIdx === 1 || slotIdx === 3)) || tempC >= 38.3;
        const vitalId = `dummy_d${dayIdx + 1}_s${slotIdx + 1}`;

        vitalBatch.set(
          doc(
            db,
            'children',
            boyId,
            'symptom_episodes',
            'dummy_ep1',
            'vital_symptom_logs',
            vitalId
          ),
          {
            created_by_uid: uid,
            logged_at: `${dateStr}T${slot.time}`,
            created_at: serverTimestamp(),
            temperature_c: tempC,
            measurement_site: 'axillary',
            respiratory_rate_bpm: profile.rr,
            symptoms: profile.symptoms,
            hydration_status: {
              bak_frequency_per_day: 6,
              urine_color: 'Jernih/Normal',
              bab_frequency_per_day: 1,
              stool_consistency: 'Normal',
              vomit_count: 0,
              intake_level: tempC >= 38.3 ? 'Menurun' : 'Baik/Mau Minum',
            },
            medication_given: giveMed
              ? {
                  name: 'Paracetamol Sirup',
                  dose: '5 ml (160 mg)',
                  given_at: slot.time,
                }
              : { name: '', dose: '', given_at: '' },
            clinical_photo_url: '',
            notes: profile.note,
          }
        );
      }
    }

    const girlVitalOffsets = [
      { daysAgo: 5, time: '07:00', temp: 37.9, rr: 23, sym: ['Demam', 'Batuk'], med: true, note: 'Mulai hangat pagi hari.' },
      { daysAgo: 5, time: '14:00', temp: 38.6, rr: 24, sym: ['Demam', 'Batuk', 'Nafsu Makan Turun'], med: true, note: 'Minum banyak air putih dan kompres hangat.' },
      { daysAgo: 5, time: '20:30', temp: 37.6, rr: 22, sym: ['Batuk'], med: false, note: 'Suhu berangsur turun.' },
      { daysAgo: 4, time: '07:30', temp: 37.4, rr: 22, sym: ['Batuk', 'Pilek / Hidung Tersumbat'], med: false, note: 'Sudah mau sarapan bubur ayam.' },
      { daysAgo: 4, time: '14:30', temp: 37.2, rr: 21, sym: ['Batuk'], med: false, note: 'Anak ceria bermain di rumah.' },
      { daysAgo: 4, time: '20:00', temp: 36.9, rr: 21, sym: [], med: false, note: 'Suhu normal.' },
      { daysAgo: 3, time: '08:00', temp: 36.7, rr: 20, sym: [], med: false, note: 'Pulih penuh dan aktif.' },
    ];

    girlVitalOffsets.forEach((item, idx) => {
      vitalBatch.set(
        doc(
          db,
          'children',
          girlId,
          'symptom_episodes',
          'dummy_girl_ep1',
          'vital_symptom_logs',
          `dummy_gv_${idx + 1}`
        ),
        {
          created_by_uid: uid,
          logged_at: `${daysAgoIso(item.daysAgo)}T${item.time}`,
          created_at: serverTimestamp(),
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
            ? {
                name: 'Paracetamol Sirup',
                dose: '6 ml',
                given_at: item.time,
              }
            : { name: '', dose: '', given_at: '' },
          clinical_photo_url: '',
          notes: item.note,
        }
      );
    });

    await vitalBatch.commit();

    if (typeof window !== 'undefined') {
      window.localStorage.removeItem(`sikecil_dummy_dismissed_${uid}`);
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'children/dummy_seed');
  }
}

export const seedDummyChildrenForOwner = seedDummyChildrenForUser;

export async function deleteDummyChildrenForUser(
  uid: string,
  extraChildIds: string[] = []
): Promise<void> {
  try {
    const batch = writeBatch(db);
    const targetIds = Array.from(
      new Set([
        ...getDummyChildIdsForUser(uid),
        ...extraChildIds.filter((id) => isDummyChildId(id)),
      ])
    );

    for (const childId of targetIds) {
      const epSnap = await getDocs(
        query(collection(db, 'children', childId, 'symptom_episodes'), limit(50))
      );
      for (const epDoc of epSnap.docs) {
        const vitSnap = await getDocs(
          query(
            collection(
              db,
              'children',
              childId,
              'symptom_episodes',
              epDoc.id,
              'vital_symptom_logs'
            ),
            limit(100)
          )
        );
        for (const v of vitSnap.docs) {
          batch.delete(v.ref);
        }
        batch.delete(epDoc.ref);
      }

      const simpleSubcols = ['growth_logs', 'milestone_checks', 'medical_reports'] as const;
      for (const sub of simpleSubcols) {
        const subSnap = await getDocs(
          query(collection(db, 'children', childId, sub), limit(100))
        );
        for (const d of subSnap.docs) {
          batch.delete(d.ref);
        }
      }

      batch.delete(doc(db, 'children', childId));
    }

    await batch.commit();

    if (typeof window !== 'undefined') {
      window.localStorage.setItem(`sikecil_dummy_dismissed_${uid}`, '1');
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, 'children/dummy_delete');
  }
}

export const deleteDummyChildrenForOwner = deleteDummyChildrenForUser;
