import type { Gender, MeasurementPosition, MilestoneResultStatus } from '../types/kia';

export interface GrowthStandardPoint {
  month: number;
  sd_neg3: number;
  sd_neg2: number;
  median: number;
  sd_pos2: number;
  sd_pos3: number;
  l: number;
  m: number;
  s: number;
}

// WHO / Kemenkes RI (Permenkes No. 2 Tahun 2020) Anchor LMS Tables (0-60 months)
// Interpolated smoothly for every integer month 0..60
type LmsAnchor = [number, number, number, number]; // [month, L, M, S]

const BOYS_WFA_ANCHORS: LmsAnchor[] = [
  [0, 0.3487, 3.3464, 0.14602],
  [1, 0.2297, 4.4709, 0.13395],
  [2, 0.1970, 5.5675, 0.12385],
  [3, 0.1738, 6.3762, 0.11727],
  [4, 0.1553, 7.0023, 0.11316],
  [5, 0.1395, 7.5105, 0.11080],
  [6, 0.1257, 7.9340, 0.10958],
  [9, 0.0916, 8.9004, 0.10902],
  [12, 0.0631, 9.6479, 0.11018],
  [15, 0.0376, 10.3075, 0.11172],
  [18, 0.0141, 10.9355, 0.11334],
  [21, -0.0079, 11.5471, 0.11495],
  [24, -0.0287, 12.1515, 0.11653],
  [30, -0.0666, 13.3084, 0.11955],
  [36, -0.1003, 14.3429, 0.12242],
  [42, -0.1302, 15.3239, 0.12525],
  [48, -0.1566, 16.3489, 0.12817],
  [54, -0.1794, 17.3426, 0.13127],
  [60, -0.1982, 18.3366, 0.13457],
];

const GIRLS_WFA_ANCHORS: LmsAnchor[] = [
  [0, 0.3809, 3.2322, 0.14171],
  [1, 0.1714, 4.1873, 0.13724],
  [2, 0.0962, 5.1282, 0.13000],
  [3, 0.0402, 5.8458, 0.12619],
  [4, -0.0050, 6.4237, 0.12402],
  [5, -0.0430, 6.8985, 0.12274],
  [6, -0.0756, 7.2970, 0.12204],
  [9, -0.1512, 8.2254, 0.12142],
  [12, -0.2055, 8.9481, 0.12174],
  [15, -0.2449, 9.6019, 0.12241],
  [18, -0.2735, 10.2259, 0.12321],
  [21, -0.2940, 10.8495, 0.12412],
  [24, -0.3085, 11.4775, 0.12516],
  [30, -0.3247, 12.6902, 0.12755],
  [36, -0.3304, 13.8503, 0.13031],
  [42, -0.3292, 14.9899, 0.13339],
  [48, -0.3232, 16.0697, 0.13672],
  [54, -0.3137, 17.1520, 0.14021],
  [60, -0.3017, 18.2193, 0.14378],
];

const BOYS_HFA_ANCHORS: LmsAnchor[] = [
  [0, 1, 49.8842, 0.03795],
  [1, 1, 54.7244, 0.03557],
  [2, 1, 58.4249, 0.03424],
  [3, 1, 61.4292, 0.03328],
  [4, 1, 63.8860, 0.03257],
  [5, 1, 65.9026, 0.03204],
  [6, 1, 67.6236, 0.03165],
  [9, 1, 71.9687, 0.03117],
  [12, 1, 75.7488, 0.03125],
  [15, 1, 79.1458, 0.03172],
  [18, 1, 82.2587, 0.03237],
  [21, 1, 85.1448, 0.03314],
  [24, 1, 87.1161, 0.03480], // standing transition (-0.7cm)
  [30, 1, 91.9082, 0.03651],
  [36, 1, 96.0835, 0.03801],
  [42, 1, 99.8551, 0.03940],
  [48, 1, 103.3273, 0.04069],
  [54, 1, 106.6634, 0.04190],
  [60, 1, 109.9912, 0.04303],
];

const GIRLS_HFA_ANCHORS: LmsAnchor[] = [
  [0, 1, 49.1477, 0.03790],
  [1, 1, 53.6872, 0.03640],
  [2, 1, 57.0673, 0.03568],
  [3, 1, 59.8029, 0.03520],
  [4, 1, 62.0899, 0.03486],
  [5, 1, 64.0301, 0.03463],
  [6, 1, 65.7311, 0.03448],
  [9, 1, 70.1435, 0.03439],
  [12, 1, 74.0150, 0.03456],
  [15, 1, 77.5236, 0.03491],
  [18, 1, 80.7079, 0.03537],
  [21, 1, 83.6584, 0.03590],
  [24, 1, 85.7153, 0.03764],
  [30, 1, 90.7135, 0.03890],
  [36, 1, 95.0515, 0.03999],
  [42, 1, 98.9721, 0.04096],
  [48, 1, 102.6621, 0.04182],
  [54, 1, 106.1566, 0.04260],
  [60, 1, 109.4233, 0.04330],
];

function lmsToValue(z: number, l: number, m: number, s: number): number {
  if (Math.abs(l) < 1e-6) {
    return Number((m * Math.exp(s * z)).toFixed(2));
  }
  const base = 1 + l * s * z;
  if (base <= 0) return Number((m * 0.4).toFixed(2));
  return Number((m * Math.pow(base, 1 / l)).toFixed(2));
}

function interpolateAnchors(anchors: LmsAnchor[]): GrowthStandardPoint[] {
  const result: GrowthStandardPoint[] = [];
  for (let month = 0; month <= 60; month++) {
    let lower = anchors[0];
    let upper = anchors[anchors.length - 1];
    for (let i = 0; i < anchors.length - 1; i++) {
      if (month >= anchors[i][0] && month <= anchors[i + 1][0]) {
        lower = anchors[i];
        upper = anchors[i + 1];
        break;
      }
    }
    const span = upper[0] - lower[0];
    const t = span === 0 ? 0 : (month - lower[0]) / span;
    const l = lower[1] + (upper[1] - lower[1]) * t;
    const m = lower[2] + (upper[2] - lower[2]) * t;
    const s = lower[3] + (upper[3] - lower[3]) * t;

    result.push({
      month,
      l: Number(l.toFixed(4)),
      m: Number(m.toFixed(4)),
      s: Number(s.toFixed(5)),
      sd_neg3: lmsToValue(-3, l, m, s),
      sd_neg2: lmsToValue(-2, l, m, s),
      median: lmsToValue(0, l, m, s),
      sd_pos2: lmsToValue(2, l, m, s),
      sd_pos3: lmsToValue(3, l, m, s),
    });
  }
  return result;
}

export const WHO_KEMENKES_STANDARDS: Record<
  Gender,
  {
    weight_for_age: GrowthStandardPoint[];
    length_height_for_age: GrowthStandardPoint[];
  }
> = {
  L: {
    weight_for_age: interpolateAnchors(BOYS_WFA_ANCHORS),
    length_height_for_age: interpolateAnchors(BOYS_HFA_ANCHORS),
  },
  P: {
    weight_for_age: interpolateAnchors(GIRLS_WFA_ANCHORS),
    length_height_for_age: interpolateAnchors(GIRLS_HFA_ANCHORS),
  },
};

export function interpolateLmsAtMonth(
  series: GrowthStandardPoint[],
  exactMonths: number
): { l: number; m: number; s: number } {
  const clamped = Math.max(0, Math.min(60, exactMonths));
  const lowIdx = Math.floor(clamped);
  const highIdx = Math.min(60, lowIdx + 1);
  const frac = clamped - lowIdx;
  const p0 = series[lowIdx];
  const p1 = series[highIdx];
  return {
    l: p0.l + (p1.l - p0.l) * frac,
    m: p0.m + (p1.m - p0.m) * frac,
    s: p0.s + (p1.s - p0.s) * frac,
  };
}

export function calculateZScoreLMS(value: number, l: number, m: number, s: number): number {
  if (value <= 0 || m <= 0 || s <= 0) return 0;
  let z: number;
  if (Math.abs(l) < 1e-6) {
    z = Math.log(value / m) / s;
  } else {
    z = (Math.pow(value / m, l) - 1) / (l * s);
  }
  // WHO restricted Z-score adjustment beyond +/- 3 SD
  if (z > 3) {
    const sd3pos = lmsToValue(3, l, m, s);
    const sd23pos = sd3pos - lmsToValue(2, l, m, s);
    if (sd23pos > 0) z = 3 + (value - sd3pos) / sd23pos;
  } else if (z < -3) {
    const sd3neg = lmsToValue(-3, l, m, s);
    const sd23neg = lmsToValue(-2, l, m, s) - sd3neg;
    if (sd23neg > 0) z = -3 + (value - sd3neg) / sd23neg;
  }
  return Number(Math.max(-9.9, Math.min(9.9, z)).toFixed(2));
}

export function calculateAgeAtDate(
  birthDateStr: string,
  recordedAtStr: string
): { days: number; months: number; label: string } {
  const birth = new Date(`${birthDateStr}T00:00:00Z`);
  const rec = new Date(`${recordedAtStr}T00:00:00Z`);
  const diffMs = Math.max(0, rec.getTime() - birth.getTime());
  const days = Math.round(diffMs / (1000 * 60 * 60 * 24));
  const months = Number((days / 30.4375).toFixed(1));
  const fullMonths = Math.floor(days / 30.4375);
  const years = Math.floor(fullMonths / 12);
  const remMonths = fullMonths % 12;
  const label =
    years > 0
      ? `${years} thn ${remMonths} bln`
      : fullMonths > 0
      ? `${fullMonths} bln (${days} hr)`
      : `${days} hari`;
  return { days, months, label };
}

export function classifyNutritionalStatus(zBBU: number, zPBU: number): string {
  let bbLabel = 'BB Normal';
  if (zBBU < -3) bbLabel = 'BB Sangat Kurang';
  else if (zBBU < -2) bbLabel = 'BB Kurang';
  else if (zBBU > 1) bbLabel = 'Risiko BB Lebih';

  let tbLabel = 'TB Normal';
  if (zPBU < -3) tbLabel = 'Sangat Pendek';
  else if (zPBU < -2) tbLabel = 'Pendek (Stunting Risk)';
  else if (zPBU > 3) tbLabel = 'Tinggi';

  return `${bbLabel} · ${tbLabel}`;
}

export function evaluateGrowthRecord(params: {
  gender: Gender;
  birthDate: string;
  recordedAt: string;
  weightKg: number;
  heightCm: number;
  position: MeasurementPosition;
  previousWeightKg?: number | null;
}) {
  const age = calculateAgeAtDate(params.birthDate, params.recordedAt);
  const std = WHO_KEMENKES_STANDARDS[params.gender];
  const wLms = interpolateLmsAtMonth(std.weight_for_age, age.months);
  const hLms = interpolateLmsAtMonth(std.length_height_for_age, age.months);

  // WHO standard adjustment if measured recumbent >= 24m (-0.7 cm) or standing < 24m (+0.7 cm)
  let adjustedHeight = params.heightCm;
  if (age.months < 24 && params.position === 'standing') {
    adjustedHeight += 0.7;
  } else if (age.months >= 24 && params.position === 'recumbent') {
    adjustedHeight -= 0.7;
  }

  const zBBU = calculateZScoreLMS(params.weightKg, wLms.l, wLms.m, wLms.s);
  const zPBU = calculateZScoreLMS(adjustedHeight, hLms.l, hLms.m, hLms.s);
  const statusGizi = classifyNutritionalStatus(zBBU, zPBU);

  // Weight faltering check: weight did not gain or dropped compared to previous log, or Z-score < -2
  const weightTrendAlert =
    (typeof params.previousWeightKg === 'number' && params.weightKg <= params.previousWeightKg) ||
    zBBU < -2;

  return {
    age_days_at_record: age.days,
    age_months_at_record: age.months,
    z_score_bb_u: zBBU,
    z_score_pb_tb_u: zPBU,
    status_gizi: statusGizi,
    weight_trend_alert: weightTrendAlert,
  };
}

// =========================================================================
// PMBA & Kemenkes / WHO Nutrition Guidance
// =========================================================================
export interface NutritionGuidance {
  phaseTitle: string;
  texture: string;
  frequency: string;
  portion: string;
  keyPrinciples: string[];
  homeCareTips: string[];
  alertMessage: string | null;
}

export function getNutritionRecommendations(
  ageMonths: number,
  weightTrendAlert: boolean,
  zScoreBBU: number
): NutritionGuidance {
  let alertMessage: string | null = null;
  if (weightTrendAlert || zScoreBBU < -2) {
    alertMessage =
      'Terdeteksi risiko Weight Faltering (berat badan tidak naik sesuai tren atau berada di bawah -2 SD). Evaluasi kecukupan energi & protein hewani harian dan jadwalkan pemeriksaan ke Puskesmas / Dokter Anak sedini mungkin.';
  }

  const homeCareTips = [
    'Lengkapi Imunisasi Rutin sesuai jadwal Buku KIA agar kekebalan optimal.',
    'Saat diare/muntah: teruskan ASI/cairan dan berikan Oralit sesuai panduan tenaga kesehatan sambil memantau frekuensi BAK.',
    'Saat demam: kompres hangat sesuai kenyamanan, cukupi cairan, catat jam & dosis obat penurun panas sesuai anjuran dokter.',
    'Cuci tangan pakai sabun dengan air mengalir sebelum menyiapkan makan dan menjaga kebersihan alat makan.',
  ];

  if (ageMonths < 6) {
    return {
      phaseTitle: 'Usia 0–6 Bulan: ASI Eksklusif',
      texture: 'Hanya ASI (tanpa air putih, madu, atau makanan tambahan kecuali indikasi medis)',
      frequency: 'Sesuai keinginan bayi (on demand), minimal 8–12 kali per 24 jam',
      portion: 'Menyusu efektif hingga payudara terasa lebih kosong',
      keyPrinciples: [
        'Pastikan posisi dan pelekatan menyusu efektif (dagu menempel, areola sebagian besar masuk).',
        'Pantau kenaikan berat badan rutin di Posyandu/faskes setiap bulan.',
        'Jangan berikan makanan atau cairan tambahan sebelum usia 6 bulan.',
      ],
      homeCareTips,
      alertMessage,
    };
  }

  if (ageMonths < 9) {
    return {
      phaseTitle: 'Usia 6–8 Bulan: MPASI Awal Adekuat',
      texture: 'Bubur kental / lumat (puree halus, tidak encer seperti air)',
      frequency: '2–3 kali makan utama + 1–2 kali selingan bila perlu, lanjutkan ASI',
      portion: 'Mulai 2–3 sendok makan bertahap hingga setengah mangkuk (125 ml)',
      keyPrinciples: [
        'Tepat waktu di usia 6 bulan dengan karbohidrat, protein hewani (telur, ikan, ayam, daging) setiap makan.',
        'Tambahkan lemak sehat (minyak/mentega/santan) untuk densitas kalori.',
        'Prioritaskan bahan kaya zat besi & seng serta terapkan pemberian makan responsif.',
      ],
      homeCareTips,
      alertMessage,
    };
  }

  if (ageMonths < 12) {
    return {
      phaseTitle: 'Usia 9–11 Bulan: Naik Tekstur Cincang Halus',
      texture: 'Makanan dicincang halus / lembik / finger food yang mudah digenggam',
      frequency: '3–4 kali makan utama + 1–2 kali selingan sehat, teruskan ASI',
      portion: 'Setengah hingga tiga perempat mangkuk ukuran 250 ml (125–200 ml)',
      keyPrinciples: [
        'Variasikan sumber protein hewani setiap hari (ikan kembung, telur, hati ayam, daging).',
        'Latih keterampilan mengunyah dan makan sendiri dengan pengawasan.',
        'Hindari gula/garam berlebih serta makanan ultra-proses.',
      ],
      homeCareTips,
      alertMessage,
    };
  }

  if (ageMonths < 24) {
    return {
      phaseTitle: 'Usia 12–23 Bulan: Makanan Keluarga Bertahap',
      texture: 'Makanan keluarga diiris kecil/lunak sesuai kemampuan kunyah anak',
      frequency: '3–4 kali makan utama + 1–2 kali selingan bernutrisi, lanjutkan ASI hingga 2 tahun',
      portion: 'Tiga perempat hingga satu mangkuk penuh (175–250 ml)',
      keyPrinciples: [
        'Terapkan gizi seimbang dengan protein hewani di setiap porsi makan.',
        'Pastikan anak aktif makan bersama keluarga dalam suasana tenang tanpa gawai.',
        'Pantau BB dan TB tiap bulan pada kurva KIA.',
      ],
      homeCareTips,
      alertMessage,
    };
  }

  return {
    phaseTitle: 'Usia 24–60 Bulan: Gizi Seimbang Pra-Sekolah',
    texture: 'Makanan keluarga lengkap beragam (Isi Piringku)',
    frequency: '3 kali makan utama teratur + 2 kali selingan sehat (buah/kacang/produk susu)',
    portion: '1 porsi piring anak seimbang sesuai nafsu makan aktif',
    keyPrinciples: [
      'Pastikan protein hewani (telur, ikan, daging, susu) dan sayur/buah berwarna hadir tiap hari.',
      'Batasi minuman manis kemasan dan camilan tinggi garam/gula.',
      'Ajak anak aktif bergerak minimal 60 menit per hari dan tidur cukup.',
    ],
    homeCareTips,
    alertMessage,
  };
}

// =========================================================================
// Buku KIA Immunization Schedule
// =========================================================================
export const KIA_IMMUNIZATION_LIST = [
  { id: 'HB0', label: 'HB-0 (< 24 jam)', ageHint: 'Lahir', minMonth: 0, stage: 'Lahir & 0–1 Bulan' },
  { id: 'BCG', label: 'BCG', ageHint: '0–1 bln', minMonth: 0, stage: 'Lahir & 0–1 Bulan' },
  { id: 'OPV1', label: 'Polio Tetes 1 (OPV 1)', ageHint: '1 bln', minMonth: 1, stage: 'Lahir & 0–1 Bulan' },
  { id: 'DPT1', label: 'DPT-HB-Hib 1', ageHint: '2 bln', minMonth: 2, stage: 'Usia 2–4 Bulan' },
  { id: 'OPV2', label: 'Polio Tetes 2 (OPV 2)', ageHint: '2 bln', minMonth: 2, stage: 'Usia 2–4 Bulan' },
  { id: 'PCV1', label: 'PCV 1', ageHint: '2 bln', minMonth: 2, stage: 'Usia 2–4 Bulan' },
  { id: 'RV1', label: 'Rotavirus 1', ageHint: '2 bln', minMonth: 2, stage: 'Usia 2–4 Bulan' },
  { id: 'DPT2', label: 'DPT-HB-Hib 2', ageHint: '3 bln', minMonth: 3, stage: 'Usia 2–4 Bulan' },
  { id: 'OPV3', label: 'Polio Tetes 3 (OPV 3)', ageHint: '3 bln', minMonth: 3, stage: 'Usia 2–4 Bulan' },
  { id: 'PCV2', label: 'PCV 2', ageHint: '3 bln', minMonth: 3, stage: 'Usia 2–4 Bulan' },
  { id: 'RV2', label: 'Rotavirus 2', ageHint: '3 bln', minMonth: 3, stage: 'Usia 2–4 Bulan' },
  { id: 'DPT3', label: 'DPT-HB-Hib 3', ageHint: '4 bln', minMonth: 4, stage: 'Usia 2–4 Bulan' },
  { id: 'OPV4', label: 'Polio Tetes 4 (OPV 4)', ageHint: '4 bln', minMonth: 4, stage: 'Usia 2–4 Bulan' },
  { id: 'IPV1', label: 'Polio Suntik (IPV 1)', ageHint: '4 bln', minMonth: 4, stage: 'Usia 2–4 Bulan' },
  { id: 'RV3', label: 'Rotavirus 3', ageHint: '4 bln', minMonth: 4, stage: 'Usia 2–4 Bulan' },
  { id: 'MR1', label: 'Campak-Rubela (MR) 1', ageHint: '9 bln', minMonth: 9, stage: 'Usia 9–18 Bulan (Lanjutan)' },
  { id: 'IPV2', label: 'Polio Suntik (IPV 2)', ageHint: '9 bln', minMonth: 9, stage: 'Usia 9–18 Bulan (Lanjutan)' },
  { id: 'PCV3', label: 'PCV 3', ageHint: '12 bln', minMonth: 12, stage: 'Usia 9–18 Bulan (Lanjutan)' },
  { id: 'DPT_B', label: 'DPT-HB-Hib Lanjutan', ageHint: '18 bln', minMonth: 18, stage: 'Usia 9–18 Bulan (Lanjutan)' },
  { id: 'MR2', label: 'Campak-Rubela (MR) Lanjutan', ageHint: '18 bln', minMonth: 18, stage: 'Usia 9–18 Bulan (Lanjutan)' },
];

// =========================================================================
// Digital KPSP Checklist (Kemenkes RI)
// =========================================================================
export interface KpspGroup {
  ageGroupMonths: number;
  label: string;
  questions: Array<{ id: string; domain: string; text: string }>;
}

export const KPSP_GROUPS: KpspGroup[] = [
  {
    ageGroupMonths: 6,
    label: 'Usia 6 Bulan',
    questions: [
      { id: 'k6_1', domain: 'Motorik Kasar', text: 'Apakah bayi dapat berbalik dari telungkup ke terlentang sendiri?' },
      { id: 'k6_2', domain: 'Motorik Kasar', text: 'Apakah bayi dapat mempertahankan posisi kepala tetap tegak saat didudukkan dengan bantuan?' },
      { id: 'k6_3', domain: 'Motorik Halus', text: 'Apakah bayi dapat meraih dan menggenggam mainan yang diletakkan di depannya?' },
      { id: 'k6_4', domain: 'Motorik Halus', text: 'Apakah bayi memindahkan benda dari satu tangan ke tangan lainnya?' },
      { id: 'k6_5', domain: 'Bicara & Bahasa', text: 'Apakah bayi mengeluarkan suara ocehan (babbling) seperti "ma-ma", "ba-ba", atau tertawa keras?' },
      { id: 'k6_6', domain: 'Sosialisasi', text: 'Apakah bayi menoleh ke arah sumber suara atau tersenyum saat diajak berinteraksi?' },
    ],
  },
  {
    ageGroupMonths: 12,
    label: 'Usia 12 Bulan',
    questions: [
      { id: 'k12_1', domain: 'Motorik Kasar', text: 'Apakah anak dapat duduk sendiri tanpa bantuan?' },
      { id: 'k12_2', domain: 'Motorik Kasar', text: 'Apakah anak dapat berdiri berpegangan atau melangkah berpegangan pada perabot?' },
      { id: 'k12_3', domain: 'Motorik Halus', text: 'Apakah anak dapat mengambil benda kecil seperti potongan biskuit menggunakan ibu jari dan telunjuk (menjimpit)?' },
      { id: 'k12_4', domain: 'Bicara & Bahasa', text: 'Apakah anak dapat mengucapkan minimal 1–2 kata bermakna seperti "mama", "papa", atau menirukan suara?' },
      { id: 'k12_5', domain: 'Sosialisasi', text: 'Apakah anak melambaikan tangan ("dadah") atau bertepuk tangan saat diajak bermain?' },
      { id: 'k12_6', domain: 'Sosialisasi', text: 'Apakah anak menunjuk benda yang diinginkannya dan melihat respons orang tua?' },
    ],
  },
  {
    ageGroupMonths: 24,
    label: 'Usia 24 Bulan',
    questions: [
      { id: 'k24_1', domain: 'Motorik Kasar', text: 'Apakah anak dapat berjalan stabil tanpa berpegangan atau berlari kecil tanpa sering jatuh?' },
      { id: 'k24_2', domain: 'Motorik Kasar', text: 'Apakah anak dapat menendang bola ke depan tanpa kehilangan keseimbangan?' },
      { id: 'k24_3', domain: 'Motorik Halus', text: 'Apakah anak dapat menyusun menara minimal 4 kubus/balok?' },
      { id: 'k24_4', domain: 'Motorik Halus', text: 'Apakah anak dapat mencoret-coret menggunakan krayon atau pensil di atas kertas?' },
      { id: 'k24_5', domain: 'Bicara & Bahasa', text: 'Apakah anak dapat merangkai minimal 2 kata bermakna (misal: "mau minum", "bola mama")?' },
      { id: 'k24_6', domain: 'Sosialisasi', text: 'Apakah anak meniru kegiatan orang dewasa sehari-hari seperti menyapu atau menyuapi boneka?' },
    ],
  },
  {
    ageGroupMonths: 36,
    label: 'Usia 36 Bulan (3 Tahun)',
    questions: [
      { id: 'k36_1', domain: 'Motorik Kasar', text: 'Apakah anak dapat melompat dengan kedua kaki terangkat bersamaan?' },
      { id: 'k36_2', domain: 'Motorik Kasar', text: 'Apakah anak dapat menaiki tangga dengan langkah bergantian (satu kaki satu anak tangga) dengan berpegangan ringan?' },
      { id: 'k36_3', domain: 'Motorik Halus', text: 'Apakah anak dapat menggambar garis lurus atau meniru lingkaran sederhana?' },
      { id: 'k36_4', domain: 'Bicara & Bahasa', text: 'Apakah anak dapat menyebutkan nama lengkapnya atau bercerita dengan kalimat 3–4 kata yang dipahami orang lain?' },
      { id: 'k36_5', domain: 'Bicara & Bahasa', text: 'Apakah anak memahami perintah dua langkah seperti "Ambil bola lalu taruh di meja"?' },
      { id: 'k36_6', domain: 'Sosialisasi', text: 'Apakah anak dapat memakai baju/celana sederhana dengan sedikit bantuan dan bermain bersama teman sebaya?' },
    ],
  },
  {
    ageGroupMonths: 60,
    label: 'Usia 48–60 Bulan (4–5 Tahun)',
    questions: [
      { id: 'k60_1', domain: 'Motorik Kasar', text: 'Apakah anak dapat berdiri dengan satu kaki selama minimal 3–5 detik tanpa berpegangan?' },
      { id: 'k60_2', domain: 'Motorik Kasar', text: 'Apakah anak dapat menangkap bola besar yang dilemparkan dengan kedua tangannya?' },
      { id: 'k60_3', domain: 'Motorik Halus', text: 'Apakah anak dapat menggambar orang (minimal 3 bagian tubuh) atau menggunting kertas mengikuti garis?' },
      { id: 'k60_4', domain: 'Bicara & Bahasa', text: 'Apakah anak dapat bercerita runtut, mengenal minimal 4 warna, dan menghitung benda?' },
      { id: 'k60_5', domain: 'Sosialisasi', text: 'Apakah anak dapat berpakaian sendiri, ke toilet mandiri, dan mengikuti aturan permainan kelompok?' },
      { id: 'k60_6', domain: 'Sosialisasi', text: 'Apakah anak menunjukkan empati atau berkomunikasi dua arah secara jelas dengan orang baru?' },
    ],
  },
];

export function scoreKpsp(yesCount: number, totalCount: number): MilestoneResultStatus {
  if (yesCount >= totalCount - 1) return 'Sesuai (S)';
  if (yesCount >= Math.ceil(totalCount * 0.6)) return 'Meragukan (M)';
  return 'Penyimpangan (P)';
}

// =========================================================================
// Red Flags & Respiratory Rate IMCI (MTBS) Detector
// =========================================================================
export const COMMON_SYMPTOMS = [
  'Demam',
  'Batuk',
  'Pilek / Hidung Tersumbat',
  'Diare / BAB Cair',
  'Muntah',
  'Ruam Kulit',
  'Nyeri Telinga / Rewel',
  'Nafsu Makan Turun',
];

export const RED_FLAG_SYMPTOMS = [
  'Tidak mau minum atau menyusu sama sekali',
  'Muntah terus-menerus setiap makan/minum',
  'Kejang',
  'Tampak sangat lemas, lunglai, atau sulit dibangunkan',
  'Sesak napas / tarikan dinding dada ke dalam',
];

export function detectRedFlags(params: {
  ageMonths: number;
  temperatureC: number;
  respiratoryRateBpm: number;
  selectedRedFlags: string[];
  intakeLevel: string;
  vomitCount: number;
  bakFrequency: number;
}): string[] {
  const flags: string[] = [...params.selectedRedFlags];

  // Temperature danger thresholds
  if (params.ageMonths < 3 && params.temperatureC >= 38.0) {
    flags.push(`Demam pada bayi usia < 3 bulan (${params.temperatureC.toFixed(1)}°C) memerlukan evaluasi medis segera`);
  } else if (params.temperatureC >= 40.0) {
    flags.push(`Demam sangat tinggi (${params.temperatureC.toFixed(1)}°C)`);
  }

  // Respiratory Rate (WHO / Kemenkes MTBS thresholds)
  if (params.respiratoryRateBpm > 0) {
    if (params.ageMonths < 2 && params.respiratoryRateBpm >= 60) {
      flags.push(`Napas cepat bayi < 2 bln (${params.respiratoryRateBpm}x/mnt >= 60)`);
    } else if (params.ageMonths >= 2 && params.ageMonths < 12 && params.respiratoryRateBpm >= 50) {
      flags.push(`Napas cepat bayi 2–11 bln (${params.respiratoryRateBpm}x/mnt >= 50)`);
    } else if (params.ageMonths >= 12 && params.respiratoryRateBpm >= 40) {
      flags.push(`Napas cepat anak ≥ 12 bln (${params.respiratoryRateBpm}x/mnt >= 40)`);
    }
  }

  if (params.intakeLevel === 'Menolak Minum/ASI') {
    flags.push('Anak menolak minum / menyusu');
  }
  if (params.vomitCount >= 4) {
    flags.push(`Muntah berulang (${params.vomitCount}x) — risiko dehidrasi`);
  }
  if (params.bakFrequency <= 2) {
    flags.push('Frekuensi buang air kecil sangat jarang (risiko dehidrasi)');
  }

  return Array.from(new Set(flags));
}
