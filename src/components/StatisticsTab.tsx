import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertOctagon,
  ArrowUpRight,
  Check,
  Copy,
  Eye,
  FileDown,
  ImageDown,
  Loader2,
  Maximize2,
  Minus,
  Share2,
  TrendingDown,
  TrendingUp,
  X,
} from 'lucide-react';
import {
  calculateAgeAtDate,
  getNutritionRecommendations,
  KIA_IMMUNIZATION_LIST,
} from '../data/whoKemenkesStandards';
import { useBodyScrollLock } from '../hooks/useBodyScrollLock';
import { downloadMedicalReportPdf } from '../lib/pdfReport';
import {
  generateSymptomShareImage,
  type GeneratedSymptomImage,
} from '../lib/symptomShareImage';
import type {
  ChildProfile,
  GrowthLog,
  MilestoneCheck,
  ReportType,
  SharedReportSummaryPayload,
  SymptomEpisode,
  VitalSymptomLog,
} from '../types/kia';
import { GrowthChart } from './GrowthChart';
import { ImageLightbox } from './ImageLightbox';
import { TemperatureCurveChart } from './TemperatureCurveChart';

interface StatisticsTabProps {
  child: ChildProfile;
  growthLogs: GrowthLog[];
  milestoneChecks: MilestoneCheck[];
  episodes: SymptomEpisode[];
  vitalLogsByEpisode: Record<string, VitalSymptomLog[]>;
  onNavigateTab: (tab: 'growth' | 'nutrition' | 'symptoms') => void;
}

export const StatisticsTab: React.FC<StatisticsTabProps> = ({
  child,
  growthLogs,
  milestoneChecks,
  episodes,
  vitalLogsByEpisode,
  onNavigateTab,
}) => {
  const [reportType, setReportType] = useState<ReportType>('illness_episode');
  const [symptomWindowDays, setSymptomWindowDays] = useState<1 | 3 | 7>(3);

  const [generatingImg, setGeneratingImg] = useState(false);
  const [generatedImg, setGeneratedImg] = useState<GeneratedSymptomImage | null>(null);
  const [shareModalOpen, setShareModalOpen] = useState(false);
  const [shareNotice, setShareNotice] = useState('');
  const [modalNotice, setModalNotice] = useState('');
  const [copiedImage, setCopiedImage] = useState(false);
  const [nativeShareBlocked, setNativeShareBlocked] = useState(false);
  const [lightboxImg, setLightboxImg] = useState<{ src: string; caption: string } | null>(null);

  const [activeGraphModal, setActiveGraphModal] = useState<null | 'growth' | 'temperature'>(
    null
  );
  const [growthModalMetric, setGrowthModalMetric] = useState<'weight' | 'height'>('weight');
  const [growthModalRange, setGrowthModalRange] = useState<'0-24' | '24-60' | '0-60'>('0-60');
  const [tempModalWindow, setTempModalWindow] = useState<'all' | 1 | 3 | 7>(7);
  const [dashGrowthMetric, setDashGrowthMetric] = useState<'weight' | 'height'>('weight');
  const [dashGrowthRange, setDashGrowthRange] = useState<'0-24' | '24-60' | '0-60'>('0-60');

  useBodyScrollLock(Boolean(activeGraphModal) || shareModalOpen);

  useEffect(() => {
    if (!activeGraphModal && !shareModalOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setActiveGraphModal(null);
        setShareModalOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [activeGraphModal, shareModalOpen]);

  const todayStr = new Date().toISOString().slice(0, 10);
  const age = useMemo(
    () => calculateAgeAtDate(child.birth_date, todayStr),
    [child.birth_date, todayStr]
  );

  useEffect(() => {
    setDashGrowthRange(age.months <= 24 ? '0-24' : '0-60');
  }, [child.id, age.months]);

  const nutritionAdvice = useMemo(() => {
    const latest = [...growthLogs].sort((a, b) =>
      b.recorded_at.localeCompare(a.recorded_at)
    )[0];
    return getNutritionRecommendations(
      age.months,
      latest?.weight_trend_alert ?? false,
      latest?.z_score_bb_u ?? 0
    );
  }, [age.months, growthLogs]);

  const sortedGrowth = useMemo(
    () => [...growthLogs].sort((a, b) => b.recorded_at.localeCompare(a.recorded_at)),
    [growthLogs]
  );
  const latestGrowth = sortedGrowth[0] || null;
  const previousGrowth = sortedGrowth[1] || null;

  const weightDelta = useMemo(() => {
    if (!latestGrowth || !previousGrowth) return null;
    return Number((latestGrowth.weight_kg - previousGrowth.weight_kg).toFixed(2));
  }, [latestGrowth, previousGrowth]);

  const heightDelta = useMemo(() => {
    if (!latestGrowth || !previousGrowth) return null;
    return Number((latestGrowth.height_cm - previousGrowth.height_cm).toFixed(1));
  }, [latestGrowth, previousGrowth]);

  // Mini SVG sparkline for last up to 6 weight measurements (chronological)
  const weightSparkline = useMemo(() => {
    const pts = [...sortedGrowth].slice(0, 6).reverse();
    if (pts.length < 2) return null;
    const w = 68;
    const h = 22;
    const min = Math.min(...pts.map((p) => p.weight_kg));
    const max = Math.max(...pts.map((p) => p.weight_kg));
    const span = Math.max(0.2, max - min);
    const coords = pts.map((p, idx) => {
      const x = 3 + (idx / (pts.length - 1)) * (w - 6);
      const y = h - 3 - ((p.weight_kg - min) / span) * (h - 6);
      return { x, y };
    });
    const path = coords
      .map((c, idx) => `${idx === 0 ? 'M' : 'L'} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`)
      .join(' ');
    const last = coords[coords.length - 1];
    return { w, h, path, last };
  }, [sortedGrowth]);

  // Visual Z-Score gauge position (-3 to +3 SD -> 0% to 100%)
  const zBarPercent = useMemo(() => {
    if (!latestGrowth) return 50;
    const clamped = Math.max(-3, Math.min(3, latestGrowth.z_score_bb_u));
    return ((clamped + 3) / 6) * 100;
  }, [latestGrowth]);

  const immunizationPct = useMemo(() => {
    const total = KIA_IMMUNIZATION_LIST.length;
    const done = child.immunization_notes?.length || 0;
    return {
      done,
      total,
      pct: Math.round((done / total) * 100),
    };
  }, [child.immunization_notes]);

  const latestKpsp = milestoneChecks[0] || null;
  const activeEpisodesCount = episodes.filter((e) => e.status === 'active').length;

  const allTemperaturePoints = useMemo(() => {
    return episodes
      .flatMap((ep) => vitalLogsByEpisode[ep.id] || [])
      .map((v, idx) => ({
        id: v.id || `vital_${idx}_${v.logged_at}`,
        logged_at: v.logged_at,
        temperature_c: v.temperature_c,
        medication_label: v.medication_given?.name
          ? `${v.medication_given.name} ${v.medication_given.dose} ${v.medication_given.given_at}`
          : '',
      }))
      .sort((a, b) => a.logged_at.localeCompare(b.logged_at));
  }, [episodes, vitalLogsByEpisode]);

  const latestTempPoint = allTemperaturePoints[allTemperaturePoints.length - 1] || null;

  const filteredModalTempPoints = useMemo(() => {
    if (tempModalWindow === 'all') return allTemperaturePoints;
    const cutoff = new Date(
      Date.now() - (tempModalWindow - 1) * 24 * 60 * 60 * 1000
    )
      .toISOString()
      .slice(0, 10);
    return allTemperaturePoints.filter((p) => p.logged_at.slice(0, 10) >= cutoff);
  }, [allTemperaturePoints, tempModalWindow]);

  const openGrowthGraphModal = () => {
    if (growthLogs.length === 0) {
      onNavigateTab('growth');
      return;
    }
    setGrowthModalRange(age.months <= 24 ? '0-24' : '0-60');
    setActiveGraphModal('growth');
  };

  const openTemperatureGraphModal = () => {
    if (allTemperaturePoints.length === 0) {
      onNavigateTab('symptoms');
      return;
    }
    setTempModalWindow(symptomWindowDays);
    setActiveGraphModal('temperature');
  };

  const symptomSummaryData = useMemo(() => {
    const cutoffDateStr = new Date(
      Date.now() - (symptomWindowDays - 1) * 24 * 60 * 60 * 1000
    )
      .toISOString()
      .slice(0, 10);

    const matchingEpisodes = episodes.filter((ep) => {
      const epVitals = vitalLogsByEpisode[ep.id] || [];
      return (
        ep.started_at.slice(0, 10) >= cutoffDateStr ||
        epVitals.some((v) => v.logged_at.slice(0, 10) >= cutoffDateStr)
      );
    });
    const targetEpisodes = matchingEpisodes.length > 0 ? matchingEpisodes : episodes;

    const combinedVitals = targetEpisodes
      .flatMap((ep) => vitalLogsByEpisode[ep.id] || [])
      .filter((v) => v.logged_at.slice(0, 10) >= cutoffDateStr);

    const primaryEp = targetEpisodes[0] || null;
    const mergedFlags = Array.from(
      new Set(targetEpisodes.flatMap((ep) => ep.red_flags_detected || []))
    );

    return primaryEp
      ? {
          title:
            targetEpisodes.length > 1
              ? `${targetEpisodes.length} Catatan Sakit (${symptomWindowDays} Hari Terakhir)`
              : primaryEp.title,
          started_at: primaryEp.started_at,
          status: targetEpisodes.some((e) => e.status === 'active')
            ? 'active'
            : primaryEp.status,
          window_days: symptomWindowDays,
          red_flags: mergedFlags,
          vitals: [...combinedVitals]
            .sort((a, b) => b.logged_at.localeCompare(a.logged_at))
            .slice(0, 50)
            .map((v) => ({
              logged_at: v.logged_at,
              temperature_c: v.temperature_c,
              site: v.measurement_site,
              rr_bpm: v.respiratory_rate_bpm,
              symptoms: v.symptoms,
              med: v.medication_given?.name
                ? `${v.medication_given.name} ${v.medication_given.dose} ${v.medication_given.given_at}`
                : '',
              hydration: `${v.hydration_status.intake_level}, BAK ${v.hydration_status.bak_frequency_per_day}x, BAB ${v.hydration_status.bab_frequency_per_day}x (${v.hydration_status.stool_consistency}), Muntah ${v.hydration_status.vomit_count}x`,
              notes: v.notes,
              photo_url: v.clinical_photo_url ? v.clinical_photo_url.slice(0, 40000) : '',
            })),
        }
      : null;
  }, [episodes, vitalLogsByEpisode, symptomWindowDays]);

  const previewPayload = useMemo((): SharedReportSummaryPayload => {
    const nut = getNutritionRecommendations(
      age.months,
      latestGrowth?.weight_trend_alert ?? false,
      latestGrowth?.z_score_bb_u ?? 0
    );

    const titleMap: Record<ReportType, string> = {
      illness_episode: `Rekaman Suhu & Gejala Anak (${symptomWindowDays} Hari Terakhir)`,
      growth_kia: 'Laporan Tumbuh Kembang & Gizi KIA',
      all_in_one: 'Laporan Ringkas Kesehatan Anak',
    };

    const payload: SharedReportSummaryPayload = {
      child_name: child.full_name,
      gender: child.gender,
      birth_date: child.birth_date,
      age_label: age.label,
      blood_type: child.blood_type,
      allergies: child.allergies || [],
      immunizations_completed: child.immunization_notes || [],
      report_title: titleMap[reportType],
      generated_label: new Date().toLocaleString('id-ID'),
    };

    if (reportType === 'growth_kia' || reportType === 'all_in_one') {
      payload.growth_summary = sortedGrowth.slice(0, 12).map((g) => ({
        recorded_at: g.recorded_at,
        age_months: g.age_months_at_record,
        weight_kg: g.weight_kg,
        height_cm: g.height_cm,
        z_bb_u: g.z_score_bb_u,
        z_pb_u: g.z_score_pb_tb_u,
        status_gizi: g.status_gizi,
        trend_alert: g.weight_trend_alert,
      }));
      payload.latest_kpsp = latestKpsp
        ? {
            checked_at: latestKpsp.checked_at,
            age_group_months: latestKpsp.age_group_months,
            result_status: latestKpsp.result_status,
            yes_count: latestKpsp.yes_count,
            total_count: latestKpsp.total_count,
          }
        : null;
      payload.nutrition_advice = `${nut.phaseTitle} — ${nut.texture}. ${nut.alertMessage || ''}`.trim();
    }

    if (reportType === 'illness_episode' || reportType === 'all_in_one') {
      payload.episode_summary = symptomSummaryData;
    }

    return payload;
  }, [
    child,
    age,
    sortedGrowth,
    latestGrowth,
    latestKpsp,
    symptomSummaryData,
    symptomWindowDays,
    reportType,
  ]);

  const imagePayload = useMemo((): SharedReportSummaryPayload => {
    if (reportType === 'illness_episode') {
      return {
        ...previewPayload,
        report_title: `Rekaman Suhu & Gejala Anak (${symptomWindowDays} Hari Terakhir)`,
        episode_summary: symptomSummaryData,
      };
    }
    return previewPayload;
  }, [previewPayload, reportType, symptomWindowDays, symptomSummaryData]);

  const canAttemptNativeFileShare = (img: GeneratedSymptomImage | null) => {
    if (!img || nativeShareBlocked || typeof navigator === 'undefined') return false;
    const navWithShare = navigator as Navigator & {
      canShare?: (data?: ShareData) => boolean;
    };
    if (typeof navWithShare.share !== 'function' || typeof navWithShare.canShare !== 'function') {
      return false;
    }
    try {
      const file = new File([img.blob], img.filename, { type: 'image/png' });
      return navWithShare.canShare({ files: [file] });
    } catch {
      return false;
    }
  };

  const triggerImageDownload = (img: GeneratedSymptomImage) => {
    const a = document.createElement('a');
    a.href = img.dataUrl;
    a.download = img.filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  const copyImageToClipboard = async (img: GeneratedSymptomImage): Promise<boolean> => {
    if (
      typeof navigator === 'undefined' ||
      !navigator.clipboard ||
      typeof navigator.clipboard.write !== 'function' ||
      typeof ClipboardItem === 'undefined'
    ) {
      return false;
    }
    try {
      await navigator.clipboard.write([
        new ClipboardItem({ 'image/png': img.blob }),
      ]);
      setCopiedImage(true);
      window.setTimeout(() => setCopiedImage(false), 3000);
      return true;
    } catch {
      return false;
    }
  };

  const tryNativeFileShare = async (
    img: GeneratedSymptomImage
  ): Promise<'shared' | 'aborted' | 'unsupported'> => {
    const navWithShare = navigator as Navigator & {
      canShare?: (data?: ShareData) => boolean;
    };
    if (
      nativeShareBlocked ||
      typeof navigator === 'undefined' ||
      typeof navWithShare.share !== 'function' ||
      typeof navWithShare.canShare !== 'function'
    ) {
      return 'unsupported';
    }
    try {
      const file = new File([img.blob], img.filename, { type: 'image/png' });
      if (!navWithShare.canShare({ files: [file] })) {
        return 'unsupported';
      }
      await navWithShare.share({
        files: [file],
        title: `Laporan Kesehatan ${child.full_name}`,
        text: img.whatsappText,
      });
      return 'shared';
    } catch (err: unknown) {
      if (err instanceof Error && err.name === 'AbortError') {
        return 'aborted';
      }
      setNativeShareBlocked(true);
      return 'unsupported';
    }
  };

  const handlePreviewImage = async () => {
    setGeneratingImg(true);
    setShareNotice('');
    setModalNotice('');
    setCopiedImage(false);
    try {
      const img = await generateSymptomShareImage(
        imagePayload,
        symptomWindowDays,
        reportType
      );
      setGeneratedImg(img);
      setShareModalOpen(true);
    } catch {
      setShareNotice('Gagal membuat gambar pratinjau laporan.');
    } finally {
      setGeneratingImg(false);
    }
  };

  const handleDownloadImage = async () => {
    setGeneratingImg(true);
    setShareNotice('');
    try {
      const img = await generateSymptomShareImage(
        imagePayload,
        symptomWindowDays,
        reportType
      );
      setGeneratedImg(img);
      triggerImageDownload(img);
      setShareNotice(`Gambar ${img.filename} berhasil diunduh.`);
    } catch {
      setShareNotice('Gagal mengunduh gambar laporan.');
    } finally {
      setGeneratingImg(false);
    }
  };

  const handleShareWhatsApp = async () => {
    setGeneratingImg(true);
    setShareNotice('');
    setModalNotice('');
    setCopiedImage(false);
    try {
      const img = await generateSymptomShareImage(
        imagePayload,
        symptomWindowDays,
        reportType
      );
      setGeneratedImg(img);

      const status = await tryNativeFileShare(img);
      if (status === 'shared') {
        setShareNotice('Gambar berhasil disiapkan untuk dibagikan.');
        return;
      }
      if (status === 'aborted') {
        return;
      }

      const copied = await copyImageToClipboard(img);
      if (!copied) {
        triggerImageDownload(img);
      }
      setModalNotice(
        copied
          ? 'Gambar sudah disalin otomatis ke clipboard. Klik "Buka WhatsApp" lalu tempel (Ctrl+V / Paste) di chat, atau klik "Unduh PNG".'
          : 'Browser tidak mendukung kirim file langsung ke tautan WA. Gambar telah diunduh — silakan buka WhatsApp lalu lampirkan file PNG tersebut.'
      );
      setShareModalOpen(true);
    } catch {
      setShareNotice('Gagal menyiapkan gambar untuk WhatsApp.');
    } finally {
      setGeneratingImg(false);
    }
  };

  const handleModalNativeShare = async () => {
    if (!generatedImg) return;
    setModalNotice('');
    const status = await tryNativeFileShare(generatedImg);
    if (status === 'shared') {
      setModalNotice('Gambar berhasil dibagikan lewat menu berbagi perangkat.');
      return;
    }
    if (status === 'aborted') return;

    const copied = await copyImageToClipboard(generatedImg);
    if (!copied) {
      triggerImageDownload(generatedImg);
    }
    setModalNotice(
      copied
        ? 'Peramban ini membatasi lampiran file langsung. Gambar sudah disalin — klik "Buka WhatsApp" lalu tempel (Ctrl+V / Paste) di chat.'
        : 'Peramban ini tidak mendukung lampiran file langsung ke WhatsApp. File PNG sudah diunduh agar bisa dilampirkan manual di WhatsApp.'
    );
  };

  return (
    <div className="space-y-5">
      {/* Unified Compact 2x2 (Mobile) / 4-col (Desktop) Interactive Metric Strip */}
      <section className="rounded-xl border border-slate-200 bg-white overflow-hidden grid grid-cols-2 lg:grid-cols-4">
        {/* Cell 1: Weight & Height + Mini Sparkline */}
        <button
          type="button"
          onClick={openGrowthGraphModal}
          title={latestGrowth ? 'Klik untuk melihat grafik pertumbuhan penuh' : 'Catat di Tumbuh Kembang'}
          className="text-left p-3 sm:p-4 border-b border-r border-slate-200 lg:border-b-0 hover:bg-teal-50/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-teal-600 transition-colors cursor-pointer flex flex-col justify-between gap-2 group"
        >
          <div className="flex items-center justify-between gap-1 text-[11px] font-medium text-slate-500">
            <span className="truncate">Berat &amp; Tinggi</span>
            {latestGrowth ? (
              <Maximize2 className="w-3.5 h-3.5 text-teal-700 shrink-0 opacity-75 group-hover:opacity-100" />
            ) : (
              <ArrowUpRight className="w-3.5 h-3.5 text-teal-700 shrink-0" />
            )}
          </div>

          {latestGrowth ? (
            <div className="flex items-end justify-between gap-2">
              <div className="min-w-0">
                <div className="text-sm sm:text-base font-bold font-mono tabular-nums text-slate-900 leading-tight">
                  {latestGrowth.weight_kg.toFixed(1)} kg
                  <span className="text-slate-400 font-normal"> · </span>
                  {latestGrowth.height_cm.toFixed(0)} cm
                </div>
                <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] font-mono tabular-nums">
                  {weightDelta !== null && (
                    <span
                      className={`inline-flex items-center gap-0.5 font-semibold ${
                        weightDelta > 0
                          ? 'text-emerald-700'
                          : weightDelta < 0
                          ? 'text-red-600'
                          : 'text-slate-600'
                      }`}
                    >
                      {weightDelta > 0 ? (
                        <TrendingUp className="w-3 h-3 shrink-0" />
                      ) : weightDelta < 0 ? (
                        <TrendingDown className="w-3 h-3 shrink-0" />
                      ) : (
                        <Minus className="w-3 h-3 shrink-0" />
                      )}
                      {weightDelta >= 0 ? `+${weightDelta}` : weightDelta}kg
                    </span>
                  )}
                  {heightDelta !== null && (
                    <span
                      className={`inline-flex items-center gap-0.5 font-semibold ${
                        heightDelta > 0
                          ? 'text-emerald-700'
                          : heightDelta < 0
                          ? 'text-red-600'
                          : 'text-slate-600'
                      }`}
                    >
                      {heightDelta >= 0 ? `+${heightDelta}` : heightDelta}cm
                    </span>
                  )}
                </div>
              </div>
              {weightSparkline && (
                <svg
                  width={weightSparkline.w}
                  height={weightSparkline.h}
                  viewBox={`0 0 ${weightSparkline.w} ${weightSparkline.h}`}
                  className="hidden sm:block shrink-0"
                  aria-hidden="true"
                >
                  <path
                    d={weightSparkline.path}
                    fill="none"
                    stroke="#2E8B6E"
                    strokeWidth={1.8}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                  <circle
                    cx={weightSparkline.last.x}
                    cy={weightSparkline.last.y}
                    r={2.5}
                    fill="#2E8B6E"
                  />
                </svg>
              )}
            </div>
          ) : (
            <div className="text-xs font-medium text-slate-600">Belum ada ukuran</div>
          )}
        </button>

        {/* Cell 2: Nutritional Status & Visual Z-Score Gauge */}
        <button
          type="button"
          onClick={() => onNavigateTab('growth')}
          title="Klik untuk membuka halaman Tumbuh Kembang"
          className="text-left p-3 sm:p-4 border-b border-slate-200 lg:border-b-0 lg:border-r hover:bg-teal-50/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-teal-600 transition-colors cursor-pointer flex flex-col justify-between gap-2 group"
        >
          <div className="flex items-center justify-between gap-1 text-[11px] font-medium text-slate-500">
            <span className="truncate">Gizi &amp; Z-Score</span>
            <ArrowUpRight className="w-3.5 h-3.5 text-teal-700 shrink-0 opacity-75 group-hover:opacity-100" />
          </div>

          {latestGrowth ? (
            <div className="space-y-1.5">
              <div className="text-xs sm:text-sm font-bold text-slate-900 leading-snug truncate">
                {latestGrowth.status_gizi}
              </div>
              {/* Compact Z-score visual bar (-3 SD to +3 SD) */}
              <div
                className="relative h-1.5 w-full rounded-full overflow-hidden bg-gradient-to-r from-red-300 via-emerald-300 to-amber-300"
                aria-hidden="true"
              >
                <span
                  className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 h-2.5 w-2.5 rounded-full bg-slate-900 border border-white"
                  style={{ left: `${zBarPercent}%` }}
                />
              </div>
              <div className="text-[11px] font-mono tabular-nums text-slate-600 truncate">
                BB/U {latestGrowth.z_score_bb_u} · TB/U {latestGrowth.z_score_pb_tb_u}
              </div>
            </div>
          ) : (
            <div className="text-xs text-slate-500">Menunggu pengukuran</div>
          )}
        </button>

        {/* Cell 3: Immunization Progress Bar & KPSP */}
        <button
          type="button"
          onClick={() => onNavigateTab('nutrition')}
          title="Klik untuk membuka halaman Gizi & Imunisasi"
          className="text-left p-3 sm:p-4 border-r border-slate-200 hover:bg-teal-50/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-teal-600 transition-colors cursor-pointer flex flex-col justify-between gap-2 group"
        >
          <div className="flex items-center justify-between gap-1 text-[11px] font-medium text-slate-500">
            <span className="truncate">Imunisasi &amp; KPSP</span>
            <ArrowUpRight className="w-3.5 h-3.5 text-teal-700 shrink-0 opacity-75 group-hover:opacity-100" />
          </div>

          <div className="space-y-1.5">
            <div className="flex items-baseline justify-between gap-1 font-mono tabular-nums">
              <span className="text-sm sm:text-base font-bold text-slate-900">
                {immunizationPct.done}/{immunizationPct.total}
              </span>
              <span className="text-[11px] font-semibold text-teal-800">
                {immunizationPct.pct}%
              </span>
            </div>
            <div className="h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
              <div
                className="h-full bg-teal-700 rounded-full"
                style={{ width: `${immunizationPct.pct}%` }}
              />
            </div>
            <div className="text-[11px] text-slate-600 truncate">
              {latestKpsp
                ? `KPSP ${latestKpsp.age_group_months}b: ${latestKpsp.result_status}`
                : 'Belum skrining KPSP'}
            </div>
          </div>
        </button>

        {/* Cell 4: Illness & Temperature Summary */}
        <button
          type="button"
          onClick={openTemperatureGraphModal}
          title={
            allTemperaturePoints.length > 0
              ? 'Klik untuk melihat grafik kurva suhu penuh'
              : 'Buka Suhu & Gejala'
          }
          className="text-left p-3 sm:p-4 hover:bg-teal-50/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-teal-600 transition-colors cursor-pointer flex flex-col justify-between gap-2 group"
        >
          <div className="flex items-center justify-between gap-1 text-[11px] font-medium text-slate-500">
            <span className="truncate">Riwayat Sakit</span>
            {allTemperaturePoints.length > 0 ? (
              <Maximize2 className="w-3.5 h-3.5 text-teal-700 shrink-0 opacity-75 group-hover:opacity-100" />
            ) : (
              <ArrowUpRight className="w-3.5 h-3.5 text-teal-700 shrink-0" />
            )}
          </div>

          <div className="space-y-1">
            <div className="flex items-baseline gap-1.5 font-mono tabular-nums">
              <span className="text-sm sm:text-base font-bold text-slate-900">
                {latestTempPoint ? `${latestTempPoint.temperature_c.toFixed(1)}°C` : `${episodes.length}`}
              </span>
              <span className="text-[11px] font-sans text-slate-500 truncate">
                {latestTempPoint
                  ? `suhu terakhir`
                  : `catatan`}
              </span>
            </div>
            <div className="text-[11px] truncate">
              {activeEpisodesCount > 0 ? (
                <span className="font-semibold text-red-700">
                  {activeEpisodesCount} keluhan aktif ({episodes.length} total)
                </span>
              ) : (
                <span className="text-slate-600">
                  {episodes.length} catatan · Tidak ada aktif
                </span>
              )}
            </div>
          </div>
        </button>
      </section>

      {/* Top-Accessible Export & Share Action Bar */}
      <section className="rounded-xl border border-slate-200 bg-white p-3.5 sm:p-4 space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-end lg:justify-between gap-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 flex-1">
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                Jenis Laporan Ekspor
              </label>
              <select
                value={reportType}
                onChange={(e) => setReportType(e.target.value as ReportType)}
                className="w-full h-9 rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-800 focus:border-teal-600 focus:outline-none"
              >
                <option value="illness_episode">Rekaman Suhu &amp; Gejala Anak</option>
                <option value="all_in_one">Ringkas Kesehatan Anak (All-in-One)</option>
                <option value="growth_kia">Tumbuh Kembang &amp; Gizi KIA</option>
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                Rentang Data Suhu &amp; Gejala
              </label>
              <select
                value={symptomWindowDays}
                onChange={(e) =>
                  setSymptomWindowDays(Number(e.target.value) as 1 | 3 | 7)
                }
                className="w-full h-9 rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-800 focus:border-teal-600 focus:outline-none"
              >
                <option value={1}>1 Hari Terakhir (24 Jam)</option>
                <option value={3}>3 Hari Terakhir</option>
                <option value={7}>7 Hari Terakhir</option>
              </select>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={generatingImg}
              onClick={handlePreviewImage}
              className="inline-flex items-center justify-center gap-1.5 h-9 px-3 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap flex-1 sm:flex-initial cursor-pointer"
            >
              <Eye className="w-3.5 h-3.5 shrink-0" />
              <span>Pratinjau</span>
            </button>
            <button
              type="button"
              onClick={() => downloadMedicalReportPdf(previewPayload, reportType)}
              className="inline-flex items-center justify-center gap-1.5 h-9 px-3 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-800 hover:bg-slate-50 whitespace-nowrap flex-1 sm:flex-initial cursor-pointer"
            >
              <FileDown className="w-3.5 h-3.5 shrink-0" />
              <span>PDF</span>
            </button>
            <button
              type="button"
              disabled={generatingImg}
              onClick={handleDownloadImage}
              className="inline-flex items-center justify-center gap-1.5 h-9 px-3 rounded-lg border border-teal-700 bg-white text-xs font-semibold text-teal-800 hover:bg-teal-50 disabled:opacity-50 whitespace-nowrap flex-1 sm:flex-initial cursor-pointer"
            >
              {generatingImg ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
              ) : (
                <ImageDown className="w-3.5 h-3.5 shrink-0" />
              )}
              <span>PNG</span>
            </button>
            <button
              type="button"
              disabled={generatingImg}
              onClick={handleShareWhatsApp}
              className="inline-flex items-center justify-center gap-1.5 h-9 px-3.5 rounded-lg bg-apricot text-xs font-semibold text-slate-900 hover:bg-apricot-hover disabled:opacity-50 whitespace-nowrap flex-1 sm:flex-initial cursor-pointer"
            >
              <Share2 className="w-3.5 h-3.5 shrink-0" />
              <span>Share WA</span>
            </button>
          </div>
        </div>

        {shareNotice && (
          <div className="rounded-lg border border-teal-200 bg-teal-50 px-3 py-2 text-xs text-teal-900 flex items-center justify-between gap-2">
            <span>{shareNotice}</span>
            <button
              type="button"
              onClick={() => setShareNotice('')}
              className="font-semibold hover:underline shrink-0 cursor-pointer"
            >
              Tutup
            </button>
          </div>
        )}
      </section>

      {/* Visual Dashboard: 2-Column Growth & Temperature Charts */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        {/* Panel 1: Growth Curve Visualization */}
        <section className="rounded-xl border border-slate-200 bg-white p-3.5 sm:p-5 flex flex-col justify-between gap-3 min-w-0">
          <div className="space-y-2.5">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <h2 className="text-sm sm:text-base font-bold text-slate-900">
                  Kurva Pertumbuhan Anak
                </h2>
                <p className="text-[11px] text-slate-500">
                  Standar Antropometri Kemenkes RI &amp; WHO
                </p>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                {growthLogs.length > 0 && (
                  <button
                    type="button"
                    onClick={openGrowthGraphModal}
                    className="inline-flex items-center gap-1 h-7 px-2 rounded-md border border-slate-200 bg-white text-[11px] font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                  >
                    <Maximize2 className="w-3 h-3" />
                    <span className="hidden sm:inline">Perbesar</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onNavigateTab('growth')}
                  className="inline-flex items-center gap-0.5 h-7 px-2 rounded-md text-[11px] font-semibold text-teal-700 hover:bg-teal-50 cursor-pointer"
                >
                  Detail
                  <ArrowUpRight className="w-3 h-3" />
                </button>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
              <div className="grid grid-cols-2 sm:inline-flex w-full sm:w-auto items-center gap-1 rounded-lg bg-slate-100 p-1">
                <button
                  type="button"
                  onClick={() => setDashGrowthMetric('weight')}
                  className={`h-7 rounded-md px-2.5 text-[11px] font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                    dashGrowthMetric === 'weight'
                      ? 'bg-white text-teal-800 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  BB / Umur
                </button>
                <button
                  type="button"
                  onClick={() => setDashGrowthMetric('height')}
                  className={`h-7 rounded-md px-2.5 text-[11px] font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                    dashGrowthMetric === 'height'
                      ? 'bg-white text-teal-800 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  PB/TB / Umur
                </button>
              </div>

              <div className="grid grid-cols-3 sm:inline-flex w-full sm:w-auto items-center gap-1 rounded-lg bg-slate-100 p-1">
                {(['0-24', '24-60', '0-60'] as const).map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => setDashGrowthRange(r)}
                    className={`h-7 rounded-md px-2 text-[11px] font-mono font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                      dashGrowthRange === r
                        ? 'bg-white text-teal-800 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {r}b
                  </button>
                ))}
              </div>
            </div>

            {growthLogs.length === 0 ? (
              <div className="rounded-lg border border-dashed border-slate-200 bg-slate-50 p-6 text-center space-y-2">
                <p className="text-xs text-slate-500">
                  Belum ada data penimbangan untuk ditampilkan pada kurva.
                </p>
                <button
                  type="button"
                  onClick={() => onNavigateTab('growth')}
                  className="inline-flex items-center gap-1 h-8 px-3 rounded-lg bg-teal-700 text-xs font-semibold text-white hover:bg-teal-800 cursor-pointer"
                >
                  Catat Ukuran Pertama
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </button>
              </div>
            ) : (
              <GrowthChart
                gender={child.gender}
                logs={growthLogs}
                metric={dashGrowthMetric}
                zoomRange={dashGrowthRange}
                disableZoomModal
              />
            )}
          </div>

          {latestGrowth && (
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2.5 text-[11px] text-slate-600">
              <span className="font-mono tabular-nums">
                Terakhir ({latestGrowth.recorded_at}):{' '}
                <strong className="text-slate-900">
                  {latestGrowth.weight_kg.toFixed(2)} kg
                </strong>{' '}
                ·{' '}
                <strong className="text-slate-900">
                  {latestGrowth.height_cm.toFixed(1)} cm
                </strong>
              </span>
              <span className="font-semibold text-teal-800">
                {latestGrowth.status_gizi}
              </span>
            </div>
          )}
        </section>

        {/* Panel 2: Temperature Curve & Recent Symptom Vitals */}
        <section className="rounded-xl border border-slate-200 bg-white p-3.5 sm:p-5 flex flex-col justify-between gap-3 min-w-0">
          <div className="space-y-2.5">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <h2 className="text-sm sm:text-base font-bold text-slate-900">
                  Kurva Suhu &amp; Gejala
                </h2>
                <p className="text-[11px] text-slate-500 truncate">
                  {symptomSummaryData
                    ? `${symptomSummaryData.title} · ${symptomSummaryData.vitals.length} log`
                    : `Rekaman ${symptomWindowDays} hari terakhir`}
                </p>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                {allTemperaturePoints.length > 0 && (
                  <button
                    type="button"
                    onClick={openTemperatureGraphModal}
                    className="inline-flex items-center gap-1 h-7 px-2 rounded-md border border-slate-200 bg-white text-[11px] font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                  >
                    <Maximize2 className="w-3 h-3" />
                    <span className="hidden sm:inline">Perbesar</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onNavigateTab('symptoms')}
                  className="inline-flex items-center gap-0.5 h-7 px-2 rounded-md text-[11px] font-semibold text-teal-700 hover:bg-teal-50 cursor-pointer"
                >
                  Detail
                  <ArrowUpRight className="w-3 h-3" />
                </button>
              </div>
            </div>

            <div className="flex items-center justify-between gap-2">
              <div className="grid grid-cols-3 sm:inline-flex w-full sm:w-auto items-center gap-1 rounded-lg bg-slate-100 p-1">
                {([1, 3, 7] as const).map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => setSymptomWindowDays(d)}
                    className={`h-7 rounded-md px-3 text-[11px] font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                      symptomWindowDays === d
                        ? 'bg-white text-teal-800 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {d} Hr
                  </button>
                ))}
              </div>
              {symptomSummaryData && symptomSummaryData.vitals.length > 0 && (
                <span className="hidden sm:inline text-[11px] font-mono text-slate-500">
                  Tertinggi:{' '}
                  <strong className="text-slate-800">
                    {Math.max(
                      ...symptomSummaryData.vitals.map((v) => v.temperature_c)
                    ).toFixed(1)}
                    °C
                  </strong>
                </span>
              )}
            </div>

            {symptomSummaryData && symptomSummaryData.red_flags.length > 0 && (
              <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-900">
                <AlertOctagon className="w-4 h-4 text-red-700 shrink-0 mt-0.5" />
                <span>
                  Tanda Bahaya: {symptomSummaryData.red_flags.join('; ')}
                </span>
              </div>
            )}

            <TemperatureCurveChart
              points={(symptomSummaryData?.vitals || []).map((v, idx) => ({
                id: `dash_${idx}_${v.logged_at}`,
                logged_at: v.logged_at,
                temperature_c: v.temperature_c,
                medication_label: v.med,
              }))}
              emptyMessage={`Belum ada catatan suhu dalam ${symptomWindowDays} hari terakhir.`}
              disableZoomModal
            />

            {symptomSummaryData && symptomSummaryData.vitals.length > 0 && (
              <div className="rounded-lg border border-slate-200 divide-y divide-slate-100">
                {symptomSummaryData.vitals.slice(0, 3).map((v, i) => (
                  <div
                    key={i}
                    role="button"
                    tabIndex={0}
                    onClick={() => onNavigateTab('symptoms')}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        onNavigateTab('symptoms');
                      }
                    }}
                    className="px-3 py-2 text-xs flex items-center justify-between gap-2 hover:bg-slate-50 cursor-pointer"
                  >
                    <div className="min-w-0 truncate text-slate-700">
                      <span className="font-mono font-semibold text-slate-900">
                        {v.logged_at.slice(5, 16).replace('T', ' ')}
                      </span>{' '}
                      <span
                        className={`font-mono font-bold ${
                          v.temperature_c >= 38.5
                            ? 'text-red-600'
                            : v.temperature_c >= 37.5
                            ? 'text-amber-600'
                            : 'text-emerald-700'
                        }`}
                      >
                        {v.temperature_c.toFixed(1)}°C
                      </span>
                      {v.symptoms.length > 0 ? ` · ${v.symptoms.slice(0, 2).join(', ')}` : ''}
                      {v.med ? ` · ${v.med}` : ''}
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {v.photo_url && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setLightboxImg({
                              src: v.photo_url!,
                              caption: `Foto Kondisi (${v.logged_at.replace('T', ' ')})`,
                            });
                          }}
                          className="text-[11px] font-semibold text-teal-700 hover:underline cursor-zoom-in"
                        >
                          Foto
                        </button>
                      )}
                      <ArrowUpRight className="w-3.5 h-3.5 text-slate-400" />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2.5 text-[11px] text-slate-600">
            <span>
              {activeEpisodesCount > 0
                ? `${activeEpisodesCount} keluhan sedang berlangsung`
                : 'Tidak ada keluhan aktif saat ini'}
            </span>
            <button
              type="button"
              onClick={() => onNavigateTab('symptoms')}
              className="font-semibold text-teal-700 hover:underline cursor-pointer"
            >
              Lihat semua riwayat →
            </button>
          </div>
        </section>
      </div>

      {/* Bottom Compact Clinical Snapshot: Immunization, KPSP & Nutrition */}
      <section className="rounded-xl border border-slate-200 bg-white p-3.5 sm:p-4 grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-xs font-bold text-slate-800 uppercase tracking-wide">
              Imunisasi &amp; Skrining KPSP
            </h3>
            <button
              type="button"
              onClick={() => onNavigateTab('nutrition')}
              className="text-[11px] font-semibold text-teal-700 hover:underline cursor-pointer"
            >
              Kelola →
            </button>
          </div>
          <div className="flex items-center gap-3">
            <div className="flex-1 h-2 rounded-full bg-slate-100 overflow-hidden">
              <div
                className="h-full bg-teal-700 rounded-full"
                style={{ width: `${immunizationPct.pct}%` }}
              />
            </div>
            <span className="text-xs font-mono font-bold text-slate-900 shrink-0">
              {immunizationPct.done}/{immunizationPct.total} ({immunizationPct.pct}%)
            </span>
          </div>
          <p className="text-xs text-slate-600">
            {latestKpsp
              ? `KPSP terakhir (${latestKpsp.checked_at}, ${latestKpsp.age_group_months} bln): ${latestKpsp.result_status} (${latestKpsp.yes_count}/${latestKpsp.total_count} Ya).`
              : 'Belum ada catatan skrining KPSP untuk anak ini.'}
          </p>
        </div>

        <div className="space-y-1.5 border-t border-slate-100 pt-3 md:border-t-0 md:border-l md:pt-0 md:pl-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-xs font-bold text-slate-800 uppercase tracking-wide">
              Panduan Gizi / PMBA ({age.label})
            </h3>
            <button
              type="button"
              onClick={() => onNavigateTab('nutrition')}
              className="text-[11px] font-semibold text-teal-700 hover:underline cursor-pointer"
            >
              Buka Gizi →
            </button>
          </div>
          <p className="text-xs font-semibold text-slate-900">
            {nutritionAdvice.phaseTitle} · Tekstur: {nutritionAdvice.texture}
          </p>
          <p className="text-xs text-slate-600 leading-relaxed">
            {nutritionAdvice.alertMessage ||
              `Frekuensi: ${nutritionAdvice.frequency} · Alergi tercatat: ${
                child.allergies?.length ? child.allergies.join(', ') : 'Tidak ada'
              }.`}
          </p>
        </div>
      </section>

      {/* Pop-up Preview Gambar PNG + Tombol Salin, Unduh & Share WhatsApp */}
      {shareModalOpen && generatedImg && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-3 sm:p-4 overflow-hidden"
          role="dialog"
          aria-modal="true"
          aria-labelledby="share-image-modal-title"
          onClick={() => setShareModalOpen(false)}
        >
          <div
            className="w-full max-w-xl rounded-xl border border-slate-200 bg-white shadow-xl flex flex-col max-h-[90dvh] overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 border-b border-slate-100 p-4 sm:px-6 sm:pt-5 sm:pb-3 shrink-0">
              <div className="min-w-0 flex-1">
                <h3
                  id="share-image-modal-title"
                  className="text-base font-bold text-slate-900"
                >
                  Pratinjau Laporan PNG · {child.full_name}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Ketuk gambar untuk memperbesar, salin ke clipboard, unduh PNG, atau kirim ke WhatsApp
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShareModalOpen(false)}
                aria-label="Tutup pratinjau gambar"
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 shrink-0 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto overflow-x-hidden overscroll-contain p-4 sm:px-6 space-y-3">
              {modalNotice ? (
                <div className="rounded-lg border border-teal-200 bg-teal-50 px-3 py-2 text-xs text-teal-900 leading-relaxed">
                  {modalNotice}
                </div>
              ) : (
                <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-[11px] text-slate-600 leading-relaxed">
                  Tautan <span className="font-mono font-semibold">wa.me</span> hanya membawa ringkasan teks. Untuk melampirkan gambar: gunakan{' '}
                  <strong>Kirim Gambar</strong> di HP/PWA, atau klik <strong>Salin Gambar</strong> lalu tempel (<span className="font-mono">Ctrl+V</span>) di WhatsApp Web/Desktop.
                </div>
              )}

              <div className="rounded-lg border border-slate-200 bg-slate-50 p-2">
                <button
                  type="button"
                  onClick={() =>
                    setLightboxImg({
                      src: generatedImg.dataUrl,
                      caption: `Laporan Kesehatan ${child.full_name}`,
                    })
                  }
                  className="block w-full cursor-zoom-in"
                  title="Klik untuk memperbesar gambar"
                >
                  <img
                    src={generatedImg.dataUrl}
                    alt="Pratinjau Gambar Laporan Kesehatan"
                    className="w-full h-auto rounded border border-slate-200"
                  />
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-100 px-4 py-3 sm:px-6 shrink-0">
              <button
                type="button"
                onClick={async () => {
                  const ok = await copyImageToClipboard(generatedImg);
                  setModalNotice(
                    ok
                      ? 'Gambar berhasil disalin! Buka WhatsApp lalu tekan Tempel (Ctrl+V / Paste) di chat.'
                      : 'Browser membatasi salin gambar ke clipboard. Silakan klik "Unduh PNG" lalu lampirkan file di WhatsApp.'
                  );
                }}
                className="inline-flex items-center justify-center gap-1.5 h-9 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-800 hover:bg-slate-50 cursor-pointer"
              >
                {copiedImage ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-700" />
                    <span className="text-emerald-700">Tersalin</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    <span>Salin Gambar</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={() => triggerImageDownload(generatedImg)}
                className="inline-flex items-center justify-center gap-1.5 h-9 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-800 hover:bg-slate-50 cursor-pointer"
              >
                <ImageDown className="w-3.5 h-3.5" />
                <span>Unduh PNG</span>
              </button>

              {canAttemptNativeFileShare(generatedImg) ? (
                <button
                  type="button"
                  onClick={handleModalNativeShare}
                  className="inline-flex items-center justify-center gap-1.5 h-9 rounded-lg bg-emerald-700 px-3.5 text-xs font-semibold text-white hover:bg-emerald-800 cursor-pointer"
                >
                  <Share2 className="w-3.5 h-3.5" />
                  <span>Kirim Gambar ke WA</span>
                </button>
              ) : (
                <a
                  href={`https://wa.me/?text=${encodeURIComponent(generatedImg.whatsappText)}`}
                  target="_blank"
                  rel="noreferrer"
                  onClick={() => {
                    void copyImageToClipboard(generatedImg);
                  }}
                  className="inline-flex items-center justify-center gap-1.5 h-9 rounded-lg bg-emerald-700 px-3.5 text-xs font-semibold text-white hover:bg-emerald-800"
                >
                  <Share2 className="w-3.5 h-3.5" />
                  <span>Buka WhatsApp</span>
                </a>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Pop-up Full Grafik Pertumbuhan / Kurva Suhu dari Card Statistik */}
      {activeGraphModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-3 sm:p-4 overflow-hidden"
          role="dialog"
          aria-modal="true"
          aria-labelledby="stat-graph-modal-title"
          onClick={() => setActiveGraphModal(null)}
        >
          <div
            className="w-full max-w-5xl rounded-xl border border-slate-200 bg-white shadow-2xl flex flex-col max-h-[90dvh] overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 border-b border-slate-100 p-4 sm:px-6 sm:pt-5 sm:pb-3 shrink-0">
              <div className="min-w-0 flex-1">
                <h3
                  id="stat-graph-modal-title"
                  className="text-base sm:text-lg font-bold text-slate-900 leading-snug"
                >
                  {activeGraphModal === 'growth'
                    ? `Grafik Pertumbuhan · ${child.full_name}`
                    : `Kurva Suhu Anak · ${child.full_name}`}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  {activeGraphModal === 'growth'
                    ? 'Standar Kemenkes RI & WHO (0–60 Bulan). Ketuk titik untuk detail Z-Score.'
                    : 'Ketuk titik pada grafik untuk melihat jam, suhu, dan riwayat obat.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setActiveGraphModal(null)}
                aria-label="Tutup grafik penuh"
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 shrink-0 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto overflow-x-hidden overscroll-contain p-4 sm:p-6 min-w-0">

            {activeGraphModal === 'growth' ? (
              <div className="space-y-4 min-w-0">
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                  <div className="grid grid-cols-2 sm:inline-flex w-full sm:w-auto items-center gap-1 rounded-lg bg-slate-100 p-1">
                    <button
                      type="button"
                      onClick={() => setGrowthModalMetric('weight')}
                      className={`h-7 rounded-md px-3 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                        growthModalMetric === 'weight'
                          ? 'bg-white text-teal-800 shadow-sm'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      BB / Umur
                    </button>
                    <button
                      type="button"
                      onClick={() => setGrowthModalMetric('height')}
                      className={`h-7 rounded-md px-3 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                        growthModalMetric === 'height'
                          ? 'bg-white text-teal-800 shadow-sm'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      PB/TB / Umur
                    </button>
                  </div>

                  <div className="grid grid-cols-3 sm:inline-flex w-full sm:w-auto items-center gap-1 rounded-lg bg-slate-100 p-1">
                    {(['0-24', '24-60', '0-60'] as const).map((r) => (
                      <button
                        key={r}
                        type="button"
                        onClick={() => setGrowthModalRange(r)}
                        className={`h-7 rounded-md px-2.5 text-xs font-mono font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                          growthModalRange === r
                            ? 'bg-white text-teal-800 shadow-sm'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        {r} bln
                      </button>
                    ))}
                  </div>
                </div>

                <GrowthChart
                  gender={child.gender}
                  logs={growthLogs}
                  metric={growthModalMetric}
                  zoomRange={growthModalRange}
                  disableZoomModal
                />

                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3">
                  <div className="text-xs text-slate-600 font-mono tabular-nums">
                    {latestGrowth
                      ? `Terakhir (${latestGrowth.recorded_at}): BB ${latestGrowth.weight_kg.toFixed(
                          2
                        )} kg (Z ${latestGrowth.z_score_bb_u}) · TB ${latestGrowth.height_cm.toFixed(
                          1
                        )} cm (Z ${latestGrowth.z_score_pb_tb_u})`
                      : ''}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setActiveGraphModal(null);
                      onNavigateTab('growth');
                    }}
                    className="inline-flex items-center gap-1.5 h-9 rounded-lg bg-teal-700 px-4 text-xs font-semibold text-white hover:bg-teal-800 cursor-pointer"
                  >
                    Buka Tumbuh Kembang
                    <ArrowUpRight className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-4 min-w-0">
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                  <div className="grid grid-cols-4 sm:inline-flex w-full sm:w-auto items-center gap-1 rounded-lg bg-slate-100 p-1">
                    {([1, 3, 7, 'all'] as const).map((win) => (
                      <button
                        key={win}
                        type="button"
                        onClick={() => setTempModalWindow(win)}
                        className={`h-7 rounded-md px-2.5 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                          tempModalWindow === win
                            ? 'bg-white text-teal-800 shadow-sm'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        {win === 'all' ? 'Semua' : `${win} Hr`}
                      </button>
                    ))}
                  </div>
                  <div className="text-xs text-slate-500 font-mono tabular-nums">
                    {filteredModalTempPoints.length} titik suhu tercatat
                  </div>
                </div>

                <TemperatureCurveChart
                  points={filteredModalTempPoints}
                  emptyMessage="Tidak ada titik suhu pada rentang waktu ini."
                  disableZoomModal
                />

                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3">
                  <div className="text-xs text-slate-600">
                    {activeEpisodesCount > 0
                      ? `${activeEpisodesCount} keluhan sakit sedang aktif`
                      : `${episodes.length} catatan riwayat sakit tersimpan`}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setActiveGraphModal(null);
                      onNavigateTab('symptoms');
                    }}
                    className="inline-flex items-center gap-1.5 h-9 rounded-lg bg-teal-700 px-4 text-xs font-semibold text-white hover:bg-teal-800 cursor-pointer"
                  >
                    Buka Suhu &amp; Gejala
                    <ArrowUpRight className="w-4 h-4" />
                  </button>
                </div>
              </div>
            )}
            </div>
          </div>
        </div>
      )}

      <ImageLightbox
        src={lightboxImg?.src || null}
        caption={lightboxImg?.caption}
        onClose={() => setLightboxImg(null)}
      />
    </div>
  );
};
