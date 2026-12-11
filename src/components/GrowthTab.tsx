import React, { useEffect, useMemo, useState } from 'react';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  serverTimestamp,
  updateDoc,
} from 'firebase/firestore';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  ClipboardCheck,
  LineChart,
  Pencil,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import {
  calculateAgeAtDate,
  evaluateGrowthRecord,
  KPSP_GROUPS,
  scoreKpsp,
} from '../data/whoKemenkesStandards';
import { useBodyScrollLock } from '../hooks/useBodyScrollLock';
import { auth, db, handleFirestoreError, OperationType } from '../lib/firebase';
import { compressImageFile } from '../lib/imageUtils';
import type {
  ChildProfile,
  GrowthEntryType,
  GrowthLog,
  MeasurementPosition,
  MilestoneCheck,
} from '../types/kia';
import { ConfirmDialog } from './ConfirmDialog';
import { GrowthChart } from './GrowthChart';
import { ImageLightbox } from './ImageLightbox';

interface GrowthTabProps {
  child: ChildProfile;
  growthLogs: GrowthLog[];
  milestoneChecks: MilestoneCheck[];
  demoCallbacks?: {
    onSaveGrowth: (log: GrowthLog, isEdit: boolean) => void;
    onDeleteGrowth: (id: string) => void;
    onSaveKpsp: (check: MilestoneCheck) => void;
  };
}

export const GrowthTab: React.FC<GrowthTabProps> = ({
  child,
  growthLogs,
  milestoneChecks,
  demoCallbacks,
}) => {
  const todayStr = new Date().toISOString().slice(0, 10);
  const [subTab, setSubTab] = useState<'curve' | 'kpsp'>('curve');
  const [chartMetric, setChartMetric] = useState<'weight' | 'height'>('weight');
  const [zoomRange, setZoomRange] = useState<'0-24' | '24-60' | '0-60'>('0-24');

  const currentAge = useMemo(
    () => calculateAgeAtDate(child.birth_date, todayStr),
    [child.birth_date, todayStr]
  );

  // Growth input / edit modal state
  const [growthModalOpen, setGrowthModalOpen] = useState(false);
  const [editingGrowthId, setEditingGrowthId] = useState<string | null>(null);
  const [recordedAt, setRecordedAt] = useState<string>(todayStr);
  const [weightKg, setWeightKg] = useState<string>('');
  const [heightCm, setHeightCm] = useState<string>('');
  const [headCircumferenceCm, setHeadCircumferenceCm] = useState<string>('');
  const [position, setPosition] = useState<MeasurementPosition>(
    currentAge.months < 24 ? 'recumbent' : 'standing'
  );
  const [notes, setNotes] = useState<string>('');
  const [scanPreviewUrl, setScanPreviewUrl] = useState<string>('');
  const [savingGrowth, setSavingGrowth] = useState(false);
  const [formMsg, setFormMsg] = useState<string>('');
  const [pageBanner, setPageBanner] = useState<string>('');

  // Confirm delete + lightbox state
  const [deleteTarget, setDeleteTarget] = useState<GrowthLog | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [lightboxImg, setLightboxImg] = useState<{ src: string; caption: string } | null>(null);

  useBodyScrollLock(growthModalOpen);

  useEffect(() => {
    if (!growthModalOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setGrowthModalOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [growthModalOpen]);

  const entryType: GrowthEntryType =
    recordedAt < todayStr ? 'historical_kia' : 'realtime';

  const defaultKpspGroup = useMemo(() => {
    const closest = KPSP_GROUPS.reduce((prev, curr) =>
      Math.abs(curr.ageGroupMonths - currentAge.months) <
      Math.abs(prev.ageGroupMonths - currentAge.months)
        ? curr
        : prev
    );
    return closest.ageGroupMonths;
  }, [currentAge.months]);

  const [selectedKpspMonth, setSelectedKpspMonth] = useState<number>(defaultKpspGroup);
  const [kpspAnswers, setKpspAnswers] = useState<Record<string, boolean>>({});
  const [savingKpsp, setSavingKpsp] = useState(false);

  const sortedGrowthLogs = useMemo(
    () => [...growthLogs].sort((a, b) => b.recorded_at.localeCompare(a.recorded_at)),
    [growthLogs]
  );

  const handleDateChange = (dateVal: string) => {
    setRecordedAt(dateVal);
    if (dateVal && child.birth_date) {
      const ageAtDate = calculateAgeAtDate(child.birth_date, dateVal);
      setPosition(ageAtDate.months < 24 ? 'recumbent' : 'standing');
    }
  };

  const resetGrowthForm = () => {
    setEditingGrowthId(null);
    setRecordedAt(todayStr);
    setWeightKg('');
    setHeightCm('');
    setHeadCircumferenceCm('');
    setPosition(currentAge.months < 24 ? 'recumbent' : 'standing');
    setNotes('');
    setScanPreviewUrl('');
    setFormMsg('');
  };

  const handleOpenNewModal = () => {
    resetGrowthForm();
    setGrowthModalOpen(true);
  };

  const handleStartEdit = (log: GrowthLog) => {
    setEditingGrowthId(log.id);
    setRecordedAt(log.recorded_at);
    setWeightKg(String(log.weight_kg));
    setHeightCm(String(log.height_cm));
    setHeadCircumferenceCm(
      log.head_circumference_cm > 0 ? String(log.head_circumference_cm) : ''
    );
    setPosition(log.measurement_position);
    setNotes(log.notes || '');
    setScanPreviewUrl(log.scan_kia_image_url || '');
    setFormMsg('');
    setGrowthModalOpen(true);
  };

  const handleAttachKiaPhoto = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const compressed = await compressImageFile(file, 720, 0.65);
      setScanPreviewUrl(compressed.dataUrl.slice(0, 94000));
      setFormMsg('Foto halaman Buku KIA dilampirkan.');
    } catch {
      setFormMsg('Gagal memproses foto Buku KIA.');
    }
  };

  const handleSaveGrowth = async (e: React.FormEvent) => {
    e.preventDefault();
    const uid = demoCallbacks ? 'demo_parent_uid' : auth.currentUser?.uid;
    if (!uid) return;
    const w = Number(weightKg);
    const h = Number(heightCm);
    const hc = headCircumferenceCm.trim() === '' ? 0 : Number(headCircumferenceCm);
    if (!(w > 0.3 && w <= 60) || !(h >= 25 && h <= 150)) {
      setFormMsg(
        'Mohon masukkan nilai berat badan (0.4-60 kg) dan tinggi badan (25-150 cm) yang valid.'
      );
      return;
    }
    if (Number.isNaN(hc) || hc < 0 || hc > 70) {
      setFormMsg('Lingkar kepala harus antara 0–70 cm atau dikosongkan.');
      return;
    }

    setSavingGrowth(true);
    setFormMsg('');

    const priorLogs = [...growthLogs]
      .filter((l) => l.recorded_at < recordedAt && l.id !== editingGrowthId)
      .sort((a, b) => b.recorded_at.localeCompare(a.recorded_at));
    const prevWeight = priorLogs[0]?.weight_kg ?? null;

    const evalResult = evaluateGrowthRecord({
      gender: child.gender,
      birthDate: child.birth_date,
      recordedAt,
      weightKg: w,
      heightCm: h,
      position,
      previousWeightKg: prevWeight,
    });

    if (demoCallbacks) {
      const wasEdit = Boolean(editingGrowthId);
      const logEntry: GrowthLog = {
        id: editingGrowthId || `demo_g_${Date.now()}`,
        created_by_uid: uid,
        recorded_at: recordedAt,
        entry_type: entryType,
        age_days_at_record: evalResult.age_days_at_record,
        age_months_at_record: evalResult.age_months_at_record,
        weight_kg: Number(w.toFixed(2)),
        height_cm: Number(h.toFixed(1)),
        measurement_position: position,
        head_circumference_cm: Number(hc.toFixed(1)),
        z_score_bb_u: evalResult.z_score_bb_u,
        z_score_pb_tb_u: evalResult.z_score_pb_tb_u,
        status_gizi: evalResult.status_gizi,
        weight_trend_alert: evalResult.weight_trend_alert,
        scan_kia_image_url: scanPreviewUrl || '',
        notes: notes.trim().slice(0, 500),
      };
      demoCallbacks.onSaveGrowth(logEntry, wasEdit);
      resetGrowthForm();
      setGrowthModalOpen(false);
      setPageBanner(
        wasEdit
          ? 'Perubahan catatan penimbangan berhasil disimpan (Mode Demo).'
          : 'Pengukuran tumbuh kembang berhasil disimpan (Mode Demo).'
      );
      setSavingGrowth(false);
      return;
    }

    const path = `children/${child.id}/growth_logs`;
    try {
      if (editingGrowthId) {
        await updateDoc(doc(db, path, editingGrowthId), {
          recorded_at: recordedAt,
          entry_type: entryType,
          age_days_at_record: evalResult.age_days_at_record,
          age_months_at_record: evalResult.age_months_at_record,
          weight_kg: Number(w.toFixed(2)),
          height_cm: Number(h.toFixed(1)),
          measurement_position: position,
          head_circumference_cm: Number(hc.toFixed(1)),
          z_score_bb_u: evalResult.z_score_bb_u,
          z_score_pb_tb_u: evalResult.z_score_pb_tb_u,
          status_gizi: evalResult.status_gizi,
          weight_trend_alert: evalResult.weight_trend_alert,
          notes: notes.trim().slice(0, 500),
        });
        resetGrowthForm();
        setGrowthModalOpen(false);
        setPageBanner('Perubahan catatan penimbangan berhasil disimpan.');
      } else {
        await addDoc(collection(db, path), {
          created_by_uid: uid,
          recorded_at: recordedAt,
          created_at: serverTimestamp(),
          entry_type: entryType,
          age_days_at_record: evalResult.age_days_at_record,
          age_months_at_record: evalResult.age_months_at_record,
          weight_kg: Number(w.toFixed(2)),
          height_cm: Number(h.toFixed(1)),
          measurement_position: position,
          head_circumference_cm: Number(hc.toFixed(1)),
          z_score_bb_u: evalResult.z_score_bb_u,
          z_score_pb_tb_u: evalResult.z_score_pb_tb_u,
          status_gizi: evalResult.status_gizi,
          weight_trend_alert: evalResult.weight_trend_alert,
          scan_kia_image_url: scanPreviewUrl || '',
          notes: notes.trim().slice(0, 500),
        });
        resetGrowthForm();
        setGrowthModalOpen(false);
        setPageBanner('Pengukuran tumbuh kembang berhasil disimpan ke Buku KIA.');
      }
    } catch (err) {
      handleFirestoreError(
        err,
        editingGrowthId ? OperationType.UPDATE : OperationType.CREATE,
        editingGrowthId ? `${path}/${editingGrowthId}` : path
      );
    } finally {
      setSavingGrowth(false);
    }
  };

  const handleConfirmDeleteGrowth = async () => {
    if (!deleteTarget) return;
    const growthId = deleteTarget.id;
    if (demoCallbacks) {
      demoCallbacks.onDeleteGrowth(growthId);
      if (editingGrowthId === growthId) resetGrowthForm();
      setDeleteTarget(null);
      return;
    }
    const path = `children/${child.id}/growth_logs/${growthId}`;
    setDeleting(true);
    try {
      await deleteDoc(doc(db, `children/${child.id}/growth_logs`, growthId));
      if (editingGrowthId === growthId) resetGrowthForm();
      setDeleteTarget(null);
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, path);
    } finally {
      setDeleting(false);
    }
  };

  const activeKpspGroup =
    KPSP_GROUPS.find((g) => g.ageGroupMonths === selectedKpspMonth) || KPSP_GROUPS[0];

  const handleSaveKpsp = async () => {
    const uid = demoCallbacks ? 'demo_parent_uid' : auth.currentUser?.uid;
    if (!uid) return;
    setSavingKpsp(true);
    const answersMap: Record<string, boolean> = {};
    let yesCount = 0;
    for (const q of activeKpspGroup.questions) {
      const val = Boolean(kpspAnswers[q.id]);
      answersMap[q.id] = val;
      if (val) yesCount++;
    }
    const totalCount = activeKpspGroup.questions.length;
    const resultStatus = scoreKpsp(yesCount, totalCount);

    if (demoCallbacks) {
      demoCallbacks.onSaveKpsp({
        id: `demo_kpsp_${Date.now()}`,
        created_by_uid: uid,
        checked_at: todayStr,
        age_group_months: activeKpspGroup.ageGroupMonths,
        answers: answersMap,
        yes_count: yesCount,
        total_count: totalCount,
        result_status: resultStatus,
      });
      setKpspAnswers({});
      setSavingKpsp(false);
      return;
    }

    const path = `children/${child.id}/milestone_checks`;

    try {
      await addDoc(collection(db, path), {
        created_by_uid: uid,
        checked_at: todayStr,
        created_at: serverTimestamp(),
        age_group_months: activeKpspGroup.ageGroupMonths,
        answers: answersMap,
        yes_count: yesCount,
        total_count: totalCount,
        result_status: resultStatus,
      });
      setKpspAnswers({});
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, path);
    } finally {
      setSavingKpsp(false);
    }
  };

  const latestLog = sortedGrowthLogs[0] || null;

  return (
    <div className="space-y-5">
      {/* Uniform Toolbar: Clean Segmented Sub-tabs + Primary Action */}
      <div className="flex items-center justify-between gap-2.5">
        <div className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-100 p-0.5 h-9">
          <button
            type="button"
            onClick={() => setSubTab('curve')}
            className={`inline-flex items-center gap-1.5 h-8 rounded-md px-3 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
              subTab === 'curve'
                ? 'bg-white text-teal-800 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <LineChart className="w-3.5 h-3.5" />
            Kurva ({growthLogs.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('kpsp')}
            className={`inline-flex items-center gap-1.5 h-8 rounded-md px-3 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
              subTab === 'kpsp'
                ? 'bg-white text-teal-800 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <ClipboardCheck className="w-3.5 h-3.5" />
            KPSP ({milestoneChecks.length})
          </button>
        </div>

        {subTab === 'curve' && (
          <button
            type="button"
            onClick={handleOpenNewModal}
            className="inline-flex items-center gap-1.5 h-9 rounded-lg bg-teal-700 px-3.5 text-xs font-semibold text-white hover:bg-teal-800 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Catat Ukuran
          </button>
        )}
      </div>

      {pageBanner && (
        <div className="rounded-xl border border-teal-200 bg-teal-50 px-4 py-2.5 text-xs text-teal-900 flex items-center justify-between gap-3">
          <span>{pageBanner}</span>
          <button
            type="button"
            onClick={() => setPageBanner('')}
            className="font-semibold hover:underline shrink-0 cursor-pointer"
          >
            Tutup
          </button>
        </div>
      )}

      {/* Early Weight Faltering Alert if applicable */}
      {latestLog?.weight_trend_alert && (
        <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 flex items-start gap-3">
          <AlertTriangle className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
          <div className="text-sm text-amber-950">
            <div className="font-bold">
              Peringatan Tren Berat Badan (Weight Faltering)
            </div>
            <p className="mt-1 text-xs sm:text-sm text-amber-900">
              Pengukuran terakhir ({latestLog.recorded_at}: {latestLog.weight_kg} kg, Z-Score BB/U {latestLog.z_score_bb_u}) menunjukkan berat badan tidak naik dibanding pengukuran sebelumnya atau di bawah -2 SD. Evaluasi asupan PMBA di tab Gizi dan konsultasikan ke Posyandu/Puskesmas/Dokter Anak.
            </p>
          </div>
        </div>
      )}

      {subTab === 'curve' ? (
        <>
          {/* Main Chart Card */}
          <section className="rounded-xl border border-slate-200 bg-white p-3.5 sm:p-5 space-y-4">
            <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3 border-b border-slate-100 pb-3.5">
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  Kurva Pertumbuhan Kemenkes RI / WHO (0–60 Bulan)
                </h2>
                <p className="mt-0.5 text-xs text-slate-500">
                  Standar {child.gender === 'L' ? 'Anak Laki-laki (L)' : 'Anak Perempuan (P)'} · Garis referensi -3 SD hingga +3 SD
                </p>
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                <div className="grid grid-cols-2 sm:inline-flex items-center gap-1 rounded-lg bg-slate-100 p-1">
                  <button
                    type="button"
                    onClick={() => setChartMetric('weight')}
                    className={`h-7 px-3 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                      chartMetric === 'weight'
                        ? 'bg-white text-teal-800 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    BB / Umur
                  </button>
                  <button
                    type="button"
                    onClick={() => setChartMetric('height')}
                    className={`h-7 px-3 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                      chartMetric === 'height'
                        ? 'bg-white text-teal-800 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    PB/TB / Umur
                  </button>
                </div>

                <div className="grid grid-cols-3 sm:inline-flex items-center gap-1 rounded-lg bg-slate-100 p-1">
                  {(['0-24', '24-60', '0-60'] as const).map((range) => (
                    <button
                      key={range}
                      type="button"
                      onClick={() => setZoomRange(range)}
                      className={`h-7 px-2.5 text-xs font-mono font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                        zoomRange === range
                          ? 'bg-white text-teal-800 shadow-sm'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {range} bln
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <GrowthChart
              gender={child.gender}
              logs={growthLogs}
              metric={chartMetric}
              zoomRange={zoomRange}
            />
          </section>

          {/* Full-width Clean History Table (Desktop) / Compact 2-Row List (Mobile) */}
          <section className="rounded-xl border border-slate-200 bg-white p-3.5 sm:p-5">
            <div className="border-b border-slate-100 pb-3">
              <h3 className="text-base font-bold text-slate-900">
                Riwayat Penimbangan &amp; Z-Score
              </h3>
              <p className="text-xs text-slate-500">
                Total {sortedGrowthLogs.length} catatan tersimpan
              </p>
            </div>

            {sortedGrowthLogs.length === 0 ? (
              <div className="py-10 text-center space-y-3">
                <p className="text-sm font-medium text-slate-700">
                  Belum ada catatan pertumbuhan untuk {child.full_name}
                </p>
                <p className="text-xs text-slate-500 max-w-md mx-auto">
                  Catat berat dan tinggi badan hari ini, atau masukkan riwayat penimbangan Posyandu sebelumnya beserta foto catatan Buku KIA.
                </p>
                <button
                  type="button"
                  onClick={handleOpenNewModal}
                  className="inline-flex items-center gap-1.5 h-9 rounded-lg bg-teal-700 px-4 text-xs font-semibold text-white hover:bg-teal-800 cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  Catat Pengukuran Pertama
                </button>
              </div>
            ) : (
              <>
                {/* Mobile Compact 2-Row List (Zero Horizontal Scroll) */}
                <div className="mt-3 sm:hidden divide-y divide-slate-100 rounded-lg border border-slate-200">
                  {sortedGrowthLogs.map((log) => (
                    <div key={log.id} className="p-3 space-y-1.5 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <div className="min-w-0 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                          <span className="font-mono font-bold text-slate-900">
                            {log.recorded_at}
                          </span>
                          <span className="text-slate-500 font-mono">
                            {log.age_months_at_record} bln
                          </span>
                          {log.scan_kia_image_url && (
                            <button
                              type="button"
                              onClick={() =>
                                setLightboxImg({
                                  src: log.scan_kia_image_url!,
                                  caption: `Foto Buku KIA (${log.recorded_at})`,
                                })
                              }
                              className="text-teal-700 hover:underline font-semibold cursor-pointer"
                            >
                              [Foto]
                            </button>
                          )}
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleStartEdit(log)}
                            title="Edit catatan"
                            aria-label={`Edit pengukuran ${log.recorded_at}`}
                            className="inline-flex items-center justify-center h-7 w-7 rounded-md border border-slate-200 text-slate-600 hover:bg-teal-50 hover:text-teal-700 cursor-pointer"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(log)}
                            title="Hapus catatan"
                            aria-label={`Hapus pengukuran ${log.recorded_at}`}
                            className="inline-flex items-center justify-center h-7 w-7 rounded-md border border-slate-200 text-slate-500 hover:bg-red-50 hover:text-red-700 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-0.5">
                        <span className="font-mono tabular-nums text-slate-800">
                          BB <strong>{log.weight_kg.toFixed(2)} kg</strong> · TB{' '}
                          <strong>{log.height_cm.toFixed(1)} cm</strong>
                          {log.head_circumference_cm > 0
                            ? ` · LK ${log.head_circumference_cm} cm`
                            : ''}
                        </span>
                        <span
                          className={`font-mono tabular-nums font-semibold ${
                            log.z_score_bb_u < -2
                              ? 'text-red-700'
                              : log.z_score_bb_u > 1
                              ? 'text-amber-700'
                              : 'text-emerald-700'
                          }`}
                        >
                          Z {log.z_score_bb_u > 0 ? `+${log.z_score_bb_u}` : log.z_score_bb_u} ·{' '}
                          <span className="font-sans">{log.status_gizi}</span>
                        </span>
                      </div>

                      {log.weight_trend_alert && (
                        <div className="text-[11px] font-semibold text-amber-700">
                          Perhatian: Tren BB tidak naik / &lt;-2 SD
                        </div>
                      )}
                    </div>
                  ))}
                </div>

                {/* Desktop Full Table */}
                <div className="mt-3 hidden sm:block overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 text-slate-500">
                        <th className="py-2 pr-3 font-semibold">Tanggal</th>
                        <th className="py-2 pr-3 font-semibold">Usia</th>
                        <th className="py-2 pr-3 font-semibold text-right">BB (kg)</th>
                        <th className="py-2 pr-3 font-semibold text-right">PB/TB</th>
                        <th className="py-2 pr-3 font-semibold text-right">Z BB/U</th>
                        <th className="py-2 pr-3 font-semibold">Status Gizi</th>
                        <th className="py-2 text-right font-semibold">Aksi</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {sortedGrowthLogs.map((log) => (
                        <tr key={log.id} className="hover:bg-slate-50">
                          <td className="py-2.5 pr-3 font-mono tabular-nums text-slate-900 whitespace-nowrap">
                            <div>{log.recorded_at}</div>
                            {log.scan_kia_image_url && (
                              <div className="text-[11px] font-sans">
                                <button
                                  type="button"
                                  onClick={() =>
                                    setLightboxImg({
                                      src: log.scan_kia_image_url!,
                                      caption: `Foto Buku KIA (${log.recorded_at})`,
                                    })
                                  }
                                  className="text-teal-700 hover:underline font-semibold cursor-pointer"
                                >
                                  [Foto KIA]
                                </button>
                              </div>
                            )}
                          </td>
                          <td className="py-2.5 pr-3 font-mono tabular-nums text-slate-700 whitespace-nowrap">
                            {log.age_months_at_record} bln
                          </td>
                          <td className="py-2.5 pr-3 font-mono tabular-nums text-right font-semibold text-slate-900 whitespace-nowrap">
                            {log.weight_kg.toFixed(2)}
                          </td>
                          <td className="py-2.5 pr-3 font-mono tabular-nums text-right text-slate-700 whitespace-nowrap">
                            {log.height_cm.toFixed(1)} cm
                          </td>
                          <td
                            className={`py-2.5 pr-3 font-mono tabular-nums text-right font-semibold whitespace-nowrap ${
                              log.z_score_bb_u < -2
                                ? 'text-red-700'
                                : log.z_score_bb_u > 1
                                ? 'text-amber-700'
                                : 'text-emerald-700'
                            }`}
                          >
                            {log.z_score_bb_u > 0 ? `+${log.z_score_bb_u}` : log.z_score_bb_u}
                          </td>
                          <td className="py-2.5 pr-3 text-slate-700">
                            <div>{log.status_gizi}</div>
                            {log.head_circumference_cm > 0 && (
                              <div className="text-[11px] text-slate-500 font-mono">
                                LK: {log.head_circumference_cm} cm
                              </div>
                            )}
                            {log.weight_trend_alert && (
                              <div className="text-[11px] font-semibold text-amber-700">
                                Perhatian: Tren BB tidak naik / &lt;-2 SD
                              </div>
                            )}
                          </td>
                          <td className="py-2.5 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => handleStartEdit(log)}
                                className="inline-flex items-center justify-center h-7 w-7 rounded-md text-slate-500 hover:bg-teal-50 hover:text-teal-700 cursor-pointer"
                                title="Edit catatan"
                                aria-label={`Edit pengukuran ${log.recorded_at}`}
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setDeleteTarget(log)}
                                className="inline-flex items-center justify-center h-7 w-7 rounded-md text-slate-400 hover:bg-red-50 hover:text-red-700 cursor-pointer"
                                title="Hapus catatan"
                                aria-label={`Hapus pengukuran ${log.recorded_at}`}
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </section>
        </>
      ) : (
        /* Digital KPSP Developmental Screening Sub-tab */
        <section className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 pb-4">
            <div className="flex items-start gap-3">
              <div className="rounded-lg bg-teal-50 p-2 text-teal-700">
                <ClipboardCheck className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  Skrining Perkembangan Digital (KPSP Kemenkes RI)
                </h3>
                <p className="text-xs text-slate-500">
                  Pantau motorik kasar, motorik halus, bicara/bahasa, dan sosialisasi sesuai usia anak
                </p>
              </div>
            </div>

            <select
              value={selectedKpspMonth}
              onChange={(e) => {
                setSelectedKpspMonth(Number(e.target.value));
                setKpspAnswers({});
              }}
              className="w-full sm:w-auto max-w-full h-9 rounded-lg border border-slate-300 px-3 text-sm font-medium text-slate-800 focus:border-teal-600 focus:outline-none"
            >
              {KPSP_GROUPS.map((g) => (
                <option key={g.ageGroupMonths} value={g.ageGroupMonths}>
                  KPSP {g.label}
                </option>
              ))}
            </select>
          </div>

          <div className="mt-4 grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-7 space-y-2.5">
              {activeKpspGroup.questions.map((q) => {
                const checked = Boolean(kpspAnswers[q.id]);
                return (
                  <label
                    key={q.id}
                    className={`flex items-start gap-3 rounded-lg border p-3 cursor-pointer transition-colors ${
                      checked
                        ? 'border-teal-300 bg-teal-50/50'
                        : 'border-slate-200 bg-white hover:bg-slate-50'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={(e) =>
                        setKpspAnswers({ ...kpspAnswers, [q.id]: e.target.checked })
                      }
                      className="mt-1 h-4 w-4 rounded border-slate-300 text-teal-700 focus:ring-teal-600"
                    />
                    <div className="text-sm">
                      <div className="text-xs font-semibold text-teal-800">
                        {q.domain}
                      </div>
                      <div className="text-slate-800 mt-0.5">{q.text}</div>
                    </div>
                  </label>
                );
              })}

              <div className="pt-2 flex flex-wrap items-center justify-between gap-3">
                <div className="text-xs text-slate-600 font-mono">
                  Terjawab &ldquo;Ya&rdquo;:{' '}
                  <strong>
                    {Object.values(kpspAnswers).filter(Boolean).length} /{' '}
                    {activeKpspGroup.questions.length}
                  </strong>
                </div>
                <button
                  type="button"
                  disabled={savingKpsp}
                  onClick={handleSaveKpsp}
                  className="inline-flex items-center gap-2 h-9 rounded-lg bg-teal-700 px-4 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-50 cursor-pointer"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  {savingKpsp ? 'Menyimpan...' : 'Simpan Hasil KPSP'}
                </button>
              </div>
            </div>

            <div className="lg:col-span-5 border-t lg:border-t-0 lg:border-l border-slate-100 pt-4 lg:pt-0 lg:pl-6">
              <h4 className="text-sm font-bold text-slate-900">
                Riwayat Skrining KPSP
              </h4>
              {milestoneChecks.length === 0 ? (
                <p className="mt-2 text-xs text-slate-500">
                  Belum ada riwayat skrining KPSP. Centang kemampuan anak di samping lalu simpan hasil.
                </p>
              ) : (
                <div className="mt-3 space-y-2.5">
                  {milestoneChecks.slice(0, 8).map((mc) => (
                    <div
                      key={mc.id}
                      className="rounded-lg border border-slate-200 p-3 text-xs flex flex-wrap items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <div className="font-semibold text-slate-900">
                          Kelompok {mc.age_group_months} Bulan
                        </div>
                        <div className="text-slate-500 font-mono mt-0.5">
                          {mc.checked_at} · Skor {mc.yes_count}/{mc.total_count} Ya
                        </div>
                      </div>
                      <div
                        className={`font-semibold whitespace-nowrap ${
                          mc.result_status === 'Sesuai (S)'
                            ? 'text-emerald-700'
                            : mc.result_status === 'Meragukan (M)'
                            ? 'text-amber-700'
                            : 'text-red-700'
                        }`}
                      >
                        {mc.result_status}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </section>
      )}

      {/* Pop-up Form Modal: Catat / Edit Pengukuran */}
      {growthModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-3 sm:p-4 overflow-hidden"
          role="dialog"
          aria-modal="true"
          aria-labelledby="growth-modal-title"
          onClick={() => setGrowthModalOpen(false)}
        >
          <div
            className="w-full max-w-lg rounded-xl border border-slate-200 bg-white shadow-xl flex flex-col max-h-[90dvh]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 border-b border-slate-100 p-4 sm:px-6 sm:pt-5 sm:pb-3 shrink-0">
              <div>
                <h3
                  id="growth-modal-title"
                  className="text-base font-bold text-slate-900"
                >
                  {editingGrowthId ? 'Edit Catatan Pengukuran' : 'Catat Pengukuran Baru'}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Mendukung penimbangan hari ini maupun input riwayat Posyandu sebelumnya
                </p>
              </div>
              <button
                type="button"
                onClick={() => setGrowthModalOpen(false)}
                aria-label="Tutup form ukuran"
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveGrowth} className="flex-1 overflow-y-auto overscroll-contain p-4 sm:p-6 space-y-3.5">
              <div>
                <div className="flex items-center justify-between gap-2 mb-1">
                  <label className="block text-xs font-medium text-slate-700">
                    Tanggal Pengukuran
                  </label>
                  <button
                    type="button"
                    onClick={() => handleDateChange(todayStr)}
                    className={`rounded-md px-2 py-0.5 text-[11px] font-semibold transition-colors cursor-pointer ${
                      recordedAt === todayStr
                        ? 'bg-teal-50 text-teal-800 border border-teal-200'
                        : 'bg-slate-100 text-slate-700 hover:bg-teal-50 hover:text-teal-800'
                    }`}
                  >
                    Hari Ini
                  </button>
                </div>
                <input
                  type="date"
                  required
                  min={child.birth_date}
                  max={todayStr}
                  value={recordedAt}
                  onChange={(e) => handleDateChange(e.target.value)}
                  className="w-full h-9 rounded-lg border border-slate-300 px-3 text-sm font-mono focus:border-teal-600 focus:outline-none"
                />
                {recordedAt && (
                  <p className="mt-1 text-xs text-slate-500 font-mono">
                    Usia saat ukur:{' '}
                    {calculateAgeAtDate(child.birth_date, recordedAt).label}
                  </p>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Berat Badan (kg)
                  </label>
                  <input
                    type="number"
                    step="0.05"
                    min="0.4"
                    max="60"
                    required
                    placeholder="misal 9.2"
                    value={weightKg}
                    onChange={(e) => setWeightKg(e.target.value)}
                    className="w-full h-9 rounded-lg border border-slate-300 px-3 text-sm font-mono focus:border-teal-600 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Panjang / Tinggi (cm)
                  </label>
                  <input
                    type="number"
                    step="0.1"
                    min="25"
                    max="150"
                    required
                    placeholder="misal 74.5"
                    value={heightCm}
                    onChange={(e) => setHeightCm(e.target.value)}
                    className="w-full h-9 rounded-lg border border-slate-300 px-3 text-sm font-mono focus:border-teal-600 focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Posisi Pengukuran
                  </label>
                  <select
                    value={position}
                    onChange={(e) =>
                      setPosition(e.target.value as MeasurementPosition)
                    }
                    className="w-full h-9 rounded-lg border border-slate-300 px-2.5 text-xs sm:text-sm focus:border-teal-600 focus:outline-none"
                  >
                    <option value="recumbent">Terlentang (PB)</option>
                    <option value="standing">Berdiri (TB)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Lingkar Kepala (cm)
                  </label>
                  <input
                    type="number"
                    step="0.1"
                    min="0"
                    max="70"
                    placeholder="Opsional (cm)"
                    value={headCircumferenceCm}
                    onChange={(e) => setHeadCircumferenceCm(e.target.value)}
                    className="w-full h-9 rounded-lg border border-slate-300 px-3 text-sm font-mono focus:border-teal-600 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Catatan Posyandu / Bidan (Opsional)
                </label>
                <input
                  type="text"
                  maxLength={500}
                  placeholder="misal: Timbang berkala Posyandu Mawar"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="w-full h-9 rounded-lg border border-slate-300 px-3 text-sm focus:border-teal-600 focus:outline-none"
                />
              </div>

              {!editingGrowthId && (
                <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                  <label className="inline-flex items-center gap-1.5 h-8 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer">
                    <Camera className="w-3.5 h-3.5" />
                    {scanPreviewUrl ? 'Ganti Foto KIA' : 'Lampirkan Foto KIA'}
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handleAttachKiaPhoto}
                      className="sr-only"
                    />
                  </label>
                  {scanPreviewUrl && (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          setLightboxImg({
                            src: scanPreviewUrl,
                            caption: 'Pratinjau Foto Buku KIA',
                          })
                        }
                        className="inline-flex items-center gap-1.5 text-xs text-teal-800 font-medium hover:underline cursor-pointer"
                      >
                        <img
                          src={scanPreviewUrl}
                          alt="Pratinjau Foto KIA"
                          className="h-8 w-8 rounded object-cover border border-slate-200"
                        />
                        Lihat
                      </button>
                      <button
                        type="button"
                        onClick={() => setScanPreviewUrl('')}
                        className="text-xs text-red-600 hover:underline cursor-pointer"
                      >
                        Hapus
                      </button>
                    </div>
                  )}
                </div>
              )}

              {formMsg && (
                <div className="rounded-lg border border-teal-200 bg-teal-50 px-3 py-2 text-xs text-teal-900">
                  {formMsg}
                </div>
              )}

              <div className="flex items-center justify-end gap-2 border-t border-slate-100 pt-3">
                <button
                  type="button"
                  onClick={() => setGrowthModalOpen(false)}
                  className="h-9 rounded-lg border border-slate-300 bg-white px-4 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={savingGrowth}
                  className="inline-flex items-center justify-center gap-1.5 h-9 rounded-lg bg-teal-700 px-4 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-50 cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  {savingGrowth
                    ? 'Menyimpan...'
                    : editingGrowthId
                    ? 'Simpan Perubahan'
                    : 'Simpan Pengukuran'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Hapus Catatan Penimbangan?"
        message={
          deleteTarget
            ? `Catatan tanggal ${deleteTarget.recorded_at} (${deleteTarget.weight_kg} kg · ${deleteTarget.height_cm} cm) akan dihapus permanen dari kurva anak.`
            : ''
        }
        confirmLabel="Ya, Hapus"
        loading={deleting}
        onConfirm={handleConfirmDeleteGrowth}
        onCancel={() => setDeleteTarget(null)}
      />

      <ImageLightbox
        src={lightboxImg?.src || null}
        caption={lightboxImg?.caption}
        onClose={() => setLightboxImg(null)}
      />
    </div>
  );
};
