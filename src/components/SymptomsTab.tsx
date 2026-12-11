import React, { useEffect, useMemo, useState } from 'react';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  serverTimestamp,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import {
  AlertOctagon,
  Camera,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Eye,
  Pencil,
  Plus,
  Search,
  Thermometer,
  Trash2,
  X,
} from 'lucide-react';
import {
  calculateAgeAtDate,
  COMMON_SYMPTOMS,
  detectRedFlags,
  RED_FLAG_SYMPTOMS,
} from '../data/whoKemenkesStandards';
import { useBodyScrollLock } from '../hooks/useBodyScrollLock';
import { auth, db, handleFirestoreError, OperationType } from '../lib/firebase';
import { compressImageFile } from '../lib/imageUtils';
import type {
  ChildProfile,
  HydrationStatus,
  MeasurementSite,
  SymptomEpisode,
  VitalSymptomLog,
} from '../types/kia';
import { ConfirmDialog } from './ConfirmDialog';
import { ImageLightbox } from './ImageLightbox';
import { TemperatureCurveChart } from './TemperatureCurveChart';

interface SymptomsTabProps {
  child: ChildProfile;
  episodes: SymptomEpisode[];
  selectedEpisodeId: string;
  onSelectEpisode: (episodeId: string) => void;
  vitalLogs: VitalSymptomLog[];
  demoCallbacks?: {
    onCreateEpisode: (ep: SymptomEpisode) => void;
    onResolveEpisode: (epId: string) => void;
    onSaveVital: (epId: string, log: VitalSymptomLog, replaceId?: string) => void;
    onDeleteVital: (epId: string, logId: string) => void;
  };
}

type TableFilterMode = 'all' | 'fever' | 'high_fever' | 'with_med' | 'with_photo';
type TableSortMode = 'newest' | 'oldest' | 'highest_temp';

const PAGE_SIZE = 15;

function formatShortDateCell(loggedAt: string): { date: string; time: string } {
  const datePart = loggedAt.slice(0, 10);
  const timePart = loggedAt.slice(11, 16) || '-';
  const parts = datePart.split('-');
  const shortDate = parts.length === 3 ? `${parts[2]}/${parts[1]}` : datePart;
  return { date: shortDate, time: timePart };
}

export const SymptomsTab: React.FC<SymptomsTabProps> = ({
  child,
  episodes,
  selectedEpisodeId,
  onSelectEpisode,
  vitalLogs,
  demoCallbacks,
}) => {
  const getNowLocal = () => new Date().toISOString().slice(0, 16);

  // Modals state
  const [newEpisodeModalOpen, setNewEpisodeModalOpen] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [creatingEp, setCreatingEp] = useState(false);

  const [vitalModalOpen, setVitalModalOpen] = useState(false);
  const [detailLog, setDetailLog] = useState<VitalSymptomLog | null>(null);

  // Chart timeframe filter inside SymptomsTab
  const [chartWindow, setChartWindow] = useState<'1' | '3' | '7' | 'all'>('all');

  // Table search, filter, sort, pagination
  const [searchQuery, setSearchQuery] = useState('');
  const [filterMode, setFilterMode] = useState<TableFilterMode>('all');
  const [sortMode, setSortMode] = useState<TableSortMode>('newest');
  const [currentPage, setCurrentPage] = useState(1);

  // Vital log input / edit state
  const [editingLogId, setEditingLogId] = useState<string | null>(null);
  const [loggedAt, setLoggedAt] = useState(getNowLocal);
  const [tempC, setTempC] = useState('');
  const [site, setSite] = useState<MeasurementSite>('axillary');
  const [rrBpm, setRrBpm] = useState('');
  const [symptoms, setSymptoms] = useState<string[]>([]);
  const [redFlags, setRedFlags] = useState<string[]>([]);
  const [medName, setMedName] = useState('');
  const [medDose, setMedDose] = useState('');
  const [medTime, setMedTime] = useState('');
  const [bakFreq, setBakFreq] = useState('5');
  const [urineColor, setUrineColor] =
    useState<HydrationStatus['urine_color']>('Jernih/Normal');
  const [babFreq, setBabFreq] = useState('1');
  const [stoolCons, setStoolCons] =
    useState<HydrationStatus['stool_consistency']>('Normal');
  const [vomitCount, setVomitCount] = useState('0');
  const [intakeLevel, setIntakeLevel] =
    useState<HydrationStatus['intake_level']>('Baik/Mau Minum');
  const [clinicalPhotoUrl, setClinicalPhotoUrl] = useState('');
  const [notes, setNotes] = useState('');
  const [savingLog, setSavingLog] = useState(false);
  const [formNotice, setFormNotice] = useState('');
  const [pageNotice, setPageNotice] = useState('');

  // Lightbox + delete confirmation
  const [lightboxImg, setLightboxImg] = useState<{ src: string; caption: string } | null>(null);
  const [deleteLogTarget, setDeleteLogTarget] = useState<VitalSymptomLog | null>(null);
  const [deletingLog, setDeletingLog] = useState(false);

  useBodyScrollLock(newEpisodeModalOpen || vitalModalOpen || Boolean(detailLog));

  useEffect(() => {
    if (!newEpisodeModalOpen && !vitalModalOpen && !detailLog) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setNewEpisodeModalOpen(false);
        setVitalModalOpen(false);
        setDetailLog(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [newEpisodeModalOpen, vitalModalOpen, detailLog]);

  useEffect(() => {
    setCurrentPage(1);
  }, [selectedEpisodeId, searchQuery, filterMode, sortMode]);

  const activeEpisode =
    episodes.find((e) => e.id === selectedEpisodeId) || episodes[0] || null;

  const childAge = useMemo(
    () =>
      calculateAgeAtDate(
        child.birth_date,
        new Date().toISOString().slice(0, 10)
      ),
    [child.birth_date]
  );

  const detectedFlags = useMemo(() => {
    return detectRedFlags({
      ageMonths: childAge.months,
      temperatureC: Number(tempC) || 36.8,
      respiratoryRateBpm: Number(rrBpm) || 0,
      selectedRedFlags: redFlags,
      intakeLevel,
      vomitCount: Number(vomitCount) || 0,
      bakFrequency: Number(bakFreq) || 0,
    });
  }, [childAge.months, tempC, rrBpm, redFlags, intakeLevel, vomitCount, bakFreq]);

  const sortedVitals = useMemo(
    () => [...vitalLogs].sort((a, b) => a.logged_at.localeCompare(b.logged_at)),
    [vitalLogs]
  );

  const filteredChartVitals = useMemo(() => {
    if (chartWindow === 'all') return sortedVitals;
    const days = Number(chartWindow);
    const cutoffDateStr = new Date(
      Date.now() - (days - 1) * 24 * 60 * 60 * 1000
    )
      .toISOString()
      .slice(0, 10);
    return sortedVitals.filter((v) => v.logged_at.slice(0, 10) >= cutoffDateStr);
  }, [sortedVitals, chartWindow]);

  const filteredTableVitals = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = vitalLogs.filter((v) => {
      if (filterMode === 'fever' && v.temperature_c < 37.5) return false;
      if (filterMode === 'high_fever' && v.temperature_c < 38.5) return false;
      if (filterMode === 'with_med' && !v.medication_given?.name?.trim()) return false;
      if (filterMode === 'with_photo' && !v.clinical_photo_url) return false;

      if (q) {
        const haystack = [
          v.logged_at,
          v.temperature_c.toFixed(1),
          ...(v.symptoms || []),
          v.medication_given?.name || '',
          v.medication_given?.dose || '',
          v.notes || '',
          v.hydration_status?.intake_level || '',
        ]
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });

    return [...list].sort((a, b) => {
      if (sortMode === 'oldest') return a.logged_at.localeCompare(b.logged_at);
      if (sortMode === 'highest_temp') {
        if (b.temperature_c !== a.temperature_c) {
          return b.temperature_c - a.temperature_c;
        }
        return b.logged_at.localeCompare(a.logged_at);
      }
      return b.logged_at.localeCompare(a.logged_at);
    });
  }, [vitalLogs, filterMode, searchQuery, sortMode]);

  const totalPages = Math.max(1, Math.ceil(filteredTableVitals.length / PAGE_SIZE));
  const safePage = Math.min(currentPage, totalPages);
  const paginatedVitals = useMemo(() => {
    const start = (safePage - 1) * PAGE_SIZE;
    return filteredTableVitals.slice(start, start + PAGE_SIZE);
  }, [filteredTableVitals, safePage]);

  const resetLogForm = () => {
    setEditingLogId(null);
    setLoggedAt(getNowLocal());
    setTempC('');
    setRrBpm('');
    setSymptoms([]);
    setRedFlags([]);
    setMedName('');
    setMedDose('');
    setMedTime('');
    setBakFreq('5');
    setUrineColor('Jernih/Normal');
    setBabFreq('1');
    setStoolCons('Normal');
    setVomitCount('0');
    setIntakeLevel('Baik/Mau Minum');
    setClinicalPhotoUrl('');
    setNotes('');
    setFormNotice('');
  };

  const handleOpenNewLogModal = () => {
    resetLogForm();
    setVitalModalOpen(true);
  };

  const handleStartEditLog = (log: VitalSymptomLog) => {
    setEditingLogId(log.id);
    setLoggedAt(log.logged_at);
    setTempC(String(log.temperature_c));
    setSite(log.measurement_site);
    setRrBpm(log.respiratory_rate_bpm ? String(log.respiratory_rate_bpm) : '');
    setSymptoms(log.symptoms || []);
    setRedFlags([]);
    setMedName(log.medication_given?.name || '');
    setMedDose(log.medication_given?.dose || '');
    setMedTime(log.medication_given?.given_at || '');
    setBakFreq(String(log.hydration_status?.bak_frequency_per_day ?? 5));
    setUrineColor(log.hydration_status?.urine_color || 'Jernih/Normal');
    setBabFreq(String(log.hydration_status?.bab_frequency_per_day ?? 1));
    setStoolCons(log.hydration_status?.stool_consistency || 'Normal');
    setVomitCount(String(log.hydration_status?.vomit_count ?? 0));
    setIntakeLevel(log.hydration_status?.intake_level || 'Baik/Mau Minum');
    setClinicalPhotoUrl(log.clinical_photo_url || '');
    setNotes(log.notes || '');
    setFormNotice('');
    setDetailLog(null);
    setVitalModalOpen(true);
  };

  const handleCreateEpisode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim()) return;
    if (demoCallbacks) {
      const ep: SymptomEpisode = {
        id: `demo_ep_${Date.now()}`,
        created_by_uid: 'demo_parent_uid',
        title: newTitle.trim().slice(0, 120),
        started_at: new Date().toISOString().slice(0, 16),
        ended_at: '',
        status: 'active',
        red_flags_detected: [],
      };
      demoCallbacks.onCreateEpisode(ep);
      setNewTitle('');
      setNewEpisodeModalOpen(false);
      onSelectEpisode(ep.id);
      return;
    }

    const uid = auth.currentUser?.uid;
    if (!uid) return;
    setCreatingEp(true);
    const path = `children/${child.id}/symptom_episodes`;
    try {
      const ref = await addDoc(collection(db, path), {
        created_by_uid: uid,
        title: newTitle.trim().slice(0, 120),
        started_at: new Date().toISOString().slice(0, 16),
        ended_at: '',
        status: 'active',
        red_flags_detected: [],
        created_at: serverTimestamp(),
        updated_at: serverTimestamp(),
      });
      setNewTitle('');
      setNewEpisodeModalOpen(false);
      onSelectEpisode(ref.id);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, path);
    } finally {
      setCreatingEp(false);
    }
  };

  const handleResolveEpisode = async (ep: SymptomEpisode) => {
    if (demoCallbacks) {
      demoCallbacks.onResolveEpisode(ep.id);
      return;
    }
    const path = `children/${child.id}/symptom_episodes/${ep.id}`;
    try {
      await updateDoc(doc(db, `children/${child.id}/symptom_episodes`, ep.id), {
        status: 'resolved',
        ended_at: new Date().toISOString().slice(0, 16),
        updated_at: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
  };

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const compressed = await compressImageFile(file, 720, 0.62);
      setClinicalPhotoUrl(compressed.dataUrl.slice(0, 94000));
    } catch {
      // handled quietly
    }
  };

  const handleSaveVitalLog = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeEpisode) return;
    const t = Number(tempC);
    if (!tempC.trim() || Number.isNaN(t) || t < 33 || t > 43) {
      setFormNotice('Masukkan suhu tubuh yang valid antara 33.0°C – 43.0°C.');
      return;
    }

    if (demoCallbacks) {
      const demoLog: VitalSymptomLog = {
        id: `demo_v_${Date.now()}`,
        created_by_uid: 'demo_parent_uid',
        logged_at: loggedAt,
        temperature_c: Number(t.toFixed(1)),
        measurement_site: site,
        respiratory_rate_bpm: rrBpm.trim() ? Number(rrBpm) : 0,
        symptoms: symptoms.slice(0, 15),
        hydration_status: {
          bak_frequency_per_day: Number(bakFreq || 0),
          urine_color: urineColor,
          bab_frequency_per_day: Number(babFreq || 0),
          stool_consistency: stoolCons,
          vomit_count: Number(vomitCount || 0),
          intake_level: intakeLevel,
        },
        medication_given: {
          name: medName.trim().slice(0, 80),
          dose: medDose.trim().slice(0, 50),
          given_at: medTime.trim().slice(0, 20),
        },
        clinical_photo_url: clinicalPhotoUrl,
        notes: notes.trim().slice(0, 500),
      };
      const wasEditing = Boolean(editingLogId);
      demoCallbacks.onSaveVital(activeEpisode.id, demoLog, editingLogId || undefined);
      resetLogForm();
      setVitalModalOpen(false);
      setPageNotice(
        wasEditing
          ? 'Perubahan catatan suhu & gejala berhasil disimpan (Mode Demo).'
          : 'Log pemeriksaan baru berhasil disimpan (Mode Demo).'
      );
      return;
    }

    const uid = auth.currentUser?.uid;
    if (!uid) return;

    setSavingLog(true);
    setFormNotice('');
    const logPath = `children/${child.id}/symptom_episodes/${activeEpisode.id}/vital_symptom_logs`;
    const payload = {
      created_by_uid: uid,
      logged_at: loggedAt,
      created_at: serverTimestamp(),
      temperature_c: Number(t.toFixed(1)),
      measurement_site: site,
      respiratory_rate_bpm: rrBpm.trim() ? Number(rrBpm) : 0,
      symptoms: symptoms.slice(0, 15),
      hydration_status: {
        bak_frequency_per_day: Number(bakFreq || 0),
        urine_color: urineColor,
        bab_frequency_per_day: Number(babFreq || 0),
        stool_consistency: stoolCons,
        vomit_count: Number(vomitCount || 0),
        intake_level: intakeLevel,
      },
      medication_given: {
        name: medName.trim().slice(0, 80),
        dose: medDose.trim().slice(0, 50),
        given_at: medTime.trim().slice(0, 20),
      },
      clinical_photo_url: clinicalPhotoUrl,
      notes: notes.trim().slice(0, 500),
    };

    try {
      const wasEditing = Boolean(editingLogId);
      if (editingLogId) {
        const batch = writeBatch(db);
        batch.set(doc(collection(db, logPath)), payload);
        batch.delete(doc(db, logPath, editingLogId));
        await batch.commit();
      } else {
        await addDoc(collection(db, logPath), payload);
      }

      if (detectedFlags.length > 0 && activeEpisode.status === 'active') {
        const mergedFlags = Array.from(
          new Set([...activeEpisode.red_flags_detected, ...detectedFlags])
        ).slice(0, 10);
        await updateDoc(
          doc(db, `children/${child.id}/symptom_episodes`, activeEpisode.id),
          {
            red_flags_detected: mergedFlags,
            updated_at: serverTimestamp(),
          }
        );
      }

      resetLogForm();
      setVitalModalOpen(false);
      setPageNotice(
        wasEditing
          ? 'Perubahan catatan suhu & gejala berhasil disimpan.'
          : 'Log pemeriksaan baru berhasil disimpan.'
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, logPath);
    } finally {
      setSavingLog(false);
    }
  };

  const handleConfirmDeleteLog = async () => {
    if (!activeEpisode || !deleteLogTarget) return;
    if (demoCallbacks) {
      demoCallbacks.onDeleteVital(activeEpisode.id, deleteLogTarget.id);
      if (editingLogId === deleteLogTarget.id) resetLogForm();
      setDeleteLogTarget(null);
      return;
    }
    const logPath = `children/${child.id}/symptom_episodes/${activeEpisode.id}/vital_symptom_logs/${deleteLogTarget.id}`;
    setDeletingLog(true);
    try {
      await deleteDoc(
        doc(
          db,
          `children/${child.id}/symptom_episodes/${activeEpisode.id}/vital_symptom_logs`,
          deleteLogTarget.id
        )
      );
      if (editingLogId === deleteLogTarget.id) resetLogForm();
      setDeleteLogTarget(null);
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, logPath);
    } finally {
      setDeletingLog(false);
    }
  };

  const toggleItem = (list: string[], setList: (v: string[]) => void, val: string) => {
    setList(list.includes(val) ? list.filter((x) => x !== val) : [...list, val]);
  };

  return (
    <div className="space-y-5">
      {/* Illness Episode Selector Bar + Modal Trigger */}
      <section className="rounded-xl border border-slate-200 bg-white p-3.5 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              Pemantauan Riwayat Sakit, Suhu &amp; Gejala Klinis
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Catat pola demam, obat penurun panas, frekuensi napas, hidrasi, serta foto kondisi klinis
            </p>
          </div>

          <button
            type="button"
            onClick={() => {
              setNewTitle('');
              setNewEpisodeModalOpen(true);
            }}
            className="inline-flex items-center gap-1.5 h-9 rounded-lg bg-teal-700 px-3.5 text-xs font-semibold text-white hover:bg-teal-800 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Keluhan Baru
          </button>
        </div>

        {episodes.length > 0 && (
          <div className="mt-3.5 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3">
            {episodes.map((ep) => {
              const selected = activeEpisode?.id === ep.id;
              return (
                <button
                  key={ep.id}
                  type="button"
                  onClick={() => {
                    onSelectEpisode(ep.id);
                    resetLogForm();
                  }}
                  className={`rounded-lg border px-3 h-8 text-xs font-semibold transition-colors max-w-full text-left truncate cursor-pointer ${
                    selected
                      ? 'border-teal-700 bg-teal-50 text-teal-900'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  {ep.title} · {ep.status === 'active' ? 'Aktif' : 'Selesai'}
                </button>
              );
            })}
          </div>
        )}
      </section>

      {pageNotice && (
        <div className="rounded-xl border border-teal-200 bg-teal-50 px-4 py-2.5 text-xs text-teal-900 flex items-center justify-between gap-3">
          <span>{pageNotice}</span>
          <button
            type="button"
            onClick={() => setPageNotice('')}
            className="font-semibold hover:underline shrink-0 cursor-pointer"
          >
            Tutup
          </button>
        </div>
      )}

      {!activeEpisode ? (
        <div className="rounded-xl border border-slate-200 bg-white p-10 text-center space-y-3">
          <Thermometer className="w-8 h-8 text-slate-400 mx-auto" />
          <p className="text-sm font-semibold text-slate-800">
            Belum ada catatan sakit yang dibuat
          </p>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            Buat catatan keluhan baru jika anak sedang demam, diare, atau batuk pilek untuk memantau kurva suhu dan gejalanya.
          </p>
          <button
            type="button"
            onClick={() => {
              setNewTitle('');
              setNewEpisodeModalOpen(true);
            }}
            className="inline-flex items-center gap-1.5 h-9 rounded-lg bg-teal-700 px-4 text-xs font-semibold text-white hover:bg-teal-800 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Buat Catatan Keluhan Baru
          </button>
        </div>
      ) : (
        <>
          {/* Emergency Red Flags Banner */}
          {(detectedFlags.length > 0 || activeEpisode.red_flags_detected.length > 0) && (
            <div className="rounded-xl border border-red-300 bg-red-50 p-4 flex items-start gap-3">
              <AlertOctagon className="w-6 h-6 text-red-700 shrink-0 mt-0.5" />
              <div className="text-sm text-red-950">
                <div className="font-bold">
                  Peringatan Tanda Bahaya (Red Flags) — Segera ke IGD / Fasilitas Kesehatan
                </div>
                <ul className="mt-1.5 list-disc list-inside space-y-1 text-xs text-red-900">
                  {Array.from(
                    new Set([...activeEpisode.red_flags_detected, ...detectedFlags])
                  ).map((f, i) => (
                    <li key={i}>{f}</li>
                  ))}
                </ul>
              </div>
            </div>
          )}

          {/* Temperature Graph + Timeframe Filter + Quick Actions */}
          <section className="rounded-xl border border-slate-200 bg-white p-3.5 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  {activeEpisode.title}
                </h3>
                <p className="text-xs text-slate-500 font-mono">
                  Mulai: {activeEpisode.started_at.replace('T', ' ')} · Status:{' '}
                  {activeEpisode.status === 'active' ? 'Aktif' : 'Selesai'}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <div className="inline-flex items-center gap-1 rounded-lg bg-slate-100 p-1">
                  {(
                    [
                      { id: '1', label: '1 Hr' },
                      { id: '3', label: '3 Hr' },
                      { id: '7', label: '7 Hr' },
                      { id: 'all', label: 'Semua' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setChartWindow(opt.id)}
                      className={`h-7 px-2.5 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                        chartWindow === opt.id
                          ? 'bg-white text-teal-800 shadow-sm'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>

                {activeEpisode.status === 'active' && (
                  <button
                    type="button"
                    onClick={() => handleResolveEpisode(activeEpisode)}
                    className="inline-flex items-center gap-1.5 h-9 rounded-lg border border-emerald-200 bg-emerald-50 px-3 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 whitespace-nowrap cursor-pointer"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    Tandai Selesai
                  </button>
                )}

                <button
                  type="button"
                  onClick={handleOpenNewLogModal}
                  className="inline-flex items-center gap-1.5 h-9 rounded-lg bg-teal-700 px-3.5 text-xs font-semibold text-white hover:bg-teal-800 whitespace-nowrap cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  Catat Suhu
                </button>
              </div>
            </div>

            <div className="mt-4">
              <TemperatureCurveChart
                points={filteredChartVitals.map((v) => ({
                  id: v.id,
                  logged_at: v.logged_at,
                  temperature_c: v.temperature_c,
                  medication_label: v.medication_given?.name
                    ? `${v.medication_given.name} ${v.medication_given.dose}`.trim()
                    : '',
                }))}
                emptyMessage="Belum ada titik suhu pada rentang waktu ini."
              />
            </div>
          </section>

          {/* Searchable, Filterable, Sortable, Paginated Table (Max 15 Rows) */}
          <section className="rounded-xl border border-slate-200 bg-white p-3.5 sm:p-5 space-y-4">
            <div className="border-b border-slate-100 pb-3">
              <h3 className="text-base font-bold text-slate-900">
                Riwayat Pencatatan Suhu &amp; Gejala ({filteredTableVitals.length}
                {filteredTableVitals.length !== vitalLogs.length
                  ? ` dari ${vitalLogs.length}`
                  : ''}
                )
              </h3>
              <p className="text-xs text-slate-500">
                Maksimal 15 baris per halaman · Ketuk baris di HP untuk melihat detail lengkap &amp; foto
              </p>
            </div>

            {/* Search, Filter & Sort Toolbar */}
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
              <div className="sm:col-span-6 relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Cari gejala, obat (mis. Parasetamol), atau catatan..."
                  className="w-full h-9 rounded-lg border border-slate-300 pl-9 pr-8 text-xs sm:text-sm focus:border-teal-600 focus:outline-none"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    aria-label="Hapus pencarian"
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              <div className="grid grid-cols-2 sm:col-span-6 gap-2.5">
                <select
                  aria-label="Filter riwayat suhu"
                  value={filterMode}
                  onChange={(e) => setFilterMode(e.target.value as TableFilterMode)}
                  className="w-full h-9 rounded-lg border border-slate-300 bg-white px-2.5 text-xs focus:border-teal-600 focus:outline-none"
                >
                  <option value="all">Filter: Semua</option>
                  <option value="fever">Demam (≥37.5°C)</option>
                  <option value="high_fever">Tinggi (≥38.5°C)</option>
                  <option value="with_med">Dengan Obat</option>
                  <option value="with_photo">Ada Foto</option>
                </select>

                <select
                  aria-label="Urutkan riwayat suhu"
                  value={sortMode}
                  onChange={(e) => setSortMode(e.target.value as TableSortMode)}
                  className="w-full h-9 rounded-lg border border-slate-300 bg-white px-2.5 text-xs focus:border-teal-600 focus:outline-none"
                >
                  <option value="newest">Urut: Terbaru</option>
                  <option value="oldest">Urut: Terlama</option>
                  <option value="highest_temp">Urut: Suhu Tertinggi</option>
                </select>
              </div>
            </div>

            {paginatedVitals.length === 0 ? (
              <div className="py-10 text-center space-y-2">
                <p className="text-xs sm:text-sm text-slate-600 font-medium">
                  {vitalLogs.length === 0
                    ? 'Belum ada catatan log pada keluhan sakit ini.'
                    : 'Tidak ada catatan yang cocok dengan pencarian atau filter Anda.'}
                </p>
                {vitalLogs.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setSearchQuery('');
                      setFilterMode('all');
                    }}
                    className="text-xs font-semibold text-teal-700 hover:underline cursor-pointer"
                  >
                    Reset Pencarian &amp; Filter
                  </button>
                )}
              </div>
            ) : (
              <>
                {/* Mobile Compact Table (Zero Horizontal Scroll, Click Row for Detail) */}
                <div className="md:hidden rounded-lg border border-slate-200 overflow-hidden">
                  <table className="w-full table-fixed text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50 text-[11px] text-slate-500">
                        <th className="py-2 px-2.5 w-[72px] font-semibold">Waktu</th>
                        <th className="py-2 px-2 w-[66px] font-semibold">Suhu</th>
                        <th className="py-2 px-2 font-semibold">Gejala &amp; Obat</th>
                        <th className="py-2 px-2 w-[68px] text-right font-semibold">Aksi</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {paginatedVitals.map((v) => {
                        const dt = formatShortDateCell(v.logged_at);
                        const tempClass =
                          v.temperature_c >= 38.5
                            ? 'text-red-700'
                            : v.temperature_c >= 37.5
                            ? 'text-amber-700'
                            : 'text-emerald-700';
                        return (
                          <tr
                            key={v.id}
                            onClick={() => setDetailLog(v)}
                            className="hover:bg-teal-50/30 cursor-pointer align-top"
                          >
                            <td className="py-2.5 px-2.5 font-mono tabular-nums">
                              <div className="font-semibold text-slate-900">{dt.date}</div>
                              <div className="text-[11px] text-slate-500">{dt.time}</div>
                            </td>
                            <td className="py-2.5 px-2 font-mono tabular-nums">
                              <div className={`font-bold ${tempClass}`}>
                                {v.temperature_c.toFixed(1)}°
                              </div>
                              <div className="text-[10.5px] text-slate-500">
                                {v.respiratory_rate_bpm ? `${v.respiratory_rate_bpm}x/m` : v.measurement_site.slice(0, 3)}
                              </div>
                            </td>
                            <td className="py-2.5 px-2 min-w-0">
                              <div className="text-slate-800 truncate">
                                {v.symptoms.length > 0
                                  ? v.symptoms.join(', ')
                                  : v.notes || v.hydration_status.intake_level}
                              </div>
                              <div className="text-[11px] text-teal-800 truncate">
                                {v.medication_given.name
                                  ? `${v.medication_given.name} ${v.medication_given.dose}`.trim()
                                  : `BAK ${v.hydration_status.bak_frequency_per_day}x · BAB ${v.hydration_status.bab_frequency_per_day}x`}
                                {v.clinical_photo_url ? ' · [Foto]' : ''}
                              </div>
                            </td>
                            <td
                              className="py-2 px-1.5 text-right whitespace-nowrap"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <div className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => handleStartEditLog(v)}
                                  title="Edit log"
                                  aria-label={`Edit log ${v.logged_at}`}
                                  className="inline-flex items-center justify-center h-7 w-7 rounded-md border border-slate-200 text-slate-600 hover:bg-teal-50 hover:text-teal-700 cursor-pointer"
                                >
                                  <Pencil className="w-3 h-3" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setDeleteLogTarget(v)}
                                  title="Hapus log"
                                  aria-label={`Hapus log ${v.logged_at}`}
                                  className="inline-flex items-center justify-center h-7 w-7 rounded-md border border-slate-200 text-slate-500 hover:bg-red-50 hover:text-red-700 cursor-pointer"
                                >
                                  <Trash2 className="w-3 h-3" />
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Desktop Full 5-Column Table */}
                <div className="hidden md:block overflow-x-auto rounded-lg border border-slate-200">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50 text-slate-500">
                        <th className="py-2.5 px-3 font-semibold whitespace-nowrap">Waktu</th>
                        <th className="py-2.5 px-3 font-semibold whitespace-nowrap">Suhu &amp; Napas</th>
                        <th className="py-2.5 px-3 font-semibold">Gejala &amp; Obat</th>
                        <th className="py-2.5 px-3 font-semibold">Hidrasi &amp; Catatan</th>
                        <th className="py-2.5 px-3 text-right font-semibold whitespace-nowrap">Aksi</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {paginatedVitals.map((v) => {
                        const tempClass =
                          v.temperature_c >= 38.5
                            ? 'text-red-700'
                            : v.temperature_c >= 37.5
                            ? 'text-amber-700'
                            : 'text-emerald-700';
                        return (
                          <tr key={v.id} className="hover:bg-slate-50 align-top">
                            <td className="py-2.5 px-3 font-mono tabular-nums whitespace-nowrap text-slate-900">
                              <div className="font-semibold">{v.logged_at.slice(0, 10)}</div>
                              <div className="text-[11px] text-slate-500">
                                {v.logged_at.slice(11, 16) || '-'}
                              </div>
                            </td>
                            <td className="py-2.5 px-3 font-mono tabular-nums whitespace-nowrap">
                              <div className={`font-bold ${tempClass}`}>
                                {v.temperature_c.toFixed(1)} °C
                              </div>
                              <div className="text-[11px] text-slate-500">
                                {v.measurement_site} · Napas {v.respiratory_rate_bpm || '-'}x/mnt
                              </div>
                            </td>
                            <td className="py-2.5 px-3 max-w-[240px] space-y-1">
                              <div className="text-slate-800 break-words">
                                {v.symptoms.length > 0 ? v.symptoms.join(', ') : '-'}
                              </div>
                              {v.medication_given.name && (
                                <div className="text-[11px] font-semibold text-teal-800 break-words">
                                  Obat: {v.medication_given.name} {v.medication_given.dose}{' '}
                                  {v.medication_given.given_at
                                    ? `(${v.medication_given.given_at})`
                                    : ''}
                                </div>
                              )}
                            </td>
                            <td className="py-2.5 px-3 max-w-[300px] space-y-1 text-slate-600">
                              <div className="break-words">
                                {v.hydration_status.intake_level} · BAK{' '}
                                {v.hydration_status.bak_frequency_per_day}x · BAB{' '}
                                {v.hydration_status.bab_frequency_per_day}x (
                                {v.hydration_status.stool_consistency}) · Muntah{' '}
                                {v.hydration_status.vomit_count}x
                              </div>
                              {v.notes && (
                                <div className="text-[11px] text-slate-500 break-words">
                                  {v.notes}
                                </div>
                              )}
                              {v.clinical_photo_url && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setLightboxImg({
                                      src: v.clinical_photo_url,
                                      caption: `Foto Kondisi Klinis (${v.logged_at.replace('T', ' ')})`,
                                    })
                                  }
                                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-teal-700 hover:underline cursor-pointer"
                                >
                                  <Eye className="w-3 h-3" />
                                  Lihat Foto Klinis
                                </button>
                              )}
                            </td>
                            <td className="py-2.5 px-3 text-right whitespace-nowrap">
                              <div className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => setDetailLog(v)}
                                  title="Detail lengkap"
                                  aria-label={`Lihat detail log ${v.logged_at}`}
                                  className="inline-flex items-center justify-center h-7 w-7 rounded-md text-slate-500 hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
                                >
                                  <Eye className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleStartEditLog(v)}
                                  title="Edit log"
                                  aria-label={`Edit log ${v.logged_at}`}
                                  className="inline-flex items-center justify-center h-7 w-7 rounded-md text-slate-500 hover:bg-teal-50 hover:text-teal-700 cursor-pointer"
                                >
                                  <Pencil className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setDeleteLogTarget(v)}
                                  title="Hapus log"
                                  aria-label={`Hapus log ${v.logged_at}`}
                                  className="inline-flex items-center justify-center h-7 w-7 rounded-md text-slate-400 hover:bg-red-50 hover:text-red-700 cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Pagination Bar (Prev / Next, 15 Rows Max) */}
                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3 text-xs text-slate-600">
                  <span className="font-mono tabular-nums">
                    Halaman {safePage} dari {totalPages} · Menampilkan{' '}
                    {(safePage - 1) * PAGE_SIZE + 1}–
                    {Math.min(safePage * PAGE_SIZE, filteredTableVitals.length)} dari{' '}
                    {filteredTableVitals.length}
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={safePage <= 1}
                      onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                      className="inline-flex items-center gap-1 h-8 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                    >
                      <ChevronLeft className="w-3.5 h-3.5" />
                      Prev
                    </button>
                    <button
                      type="button"
                      disabled={safePage >= totalPages}
                      onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                      className="inline-flex items-center gap-1 h-8 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                    >
                      Next
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </>
            )}
          </section>
        </>
      )}

      {/* Pop-up Form Modal: Buat Keluhan Sakit Baru */}
      {newEpisodeModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="new-episode-modal-title"
          onClick={() => setNewEpisodeModalOpen(false)}
        >
          <div
            className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-5 shadow-xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3">
              <div>
                <h3
                  id="new-episode-modal-title"
                  className="text-base font-bold text-slate-900"
                >
                  Buat Catatan Keluhan Baru
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Kelompokkan catatan suhu &amp; obat berdasarkan keluhan sakit anak
                </p>
              </div>
              <button
                type="button"
                onClick={() => setNewEpisodeModalOpen(false)}
                aria-label="Tutup modal keluhan baru"
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateEpisode} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Judul Keluhan
                </label>
                <input
                  type="text"
                  required
                  maxLength={120}
                  placeholder="misal: Demam & Batuk Pilek"
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  className="w-full h-9 rounded-lg border border-slate-300 px-3 text-sm focus:border-teal-600 focus:outline-none"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setNewEpisodeModalOpen(false)}
                  className="h-9 rounded-lg border border-slate-300 bg-white px-4 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={creatingEp || !newTitle.trim()}
                  className="inline-flex items-center gap-1.5 h-9 rounded-lg bg-teal-700 px-4 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-50 cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  {creatingEp ? 'Menyimpan...' : 'Buat Catatan'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Pop-up Form Modal: Tambah / Edit Log Suhu, Napas, Hidrasi & Gejala */}
      {vitalModalOpen && activeEpisode && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-3 sm:p-4 overflow-hidden"
          role="dialog"
          aria-modal="true"
          aria-labelledby="vital-modal-title"
          onClick={() => setVitalModalOpen(false)}
        >
          <div
            className="w-full max-w-2xl rounded-xl border border-slate-200 bg-white shadow-xl flex flex-col max-h-[90dvh]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 border-b border-slate-100 p-4 sm:px-6 sm:pt-5 sm:pb-3 shrink-0">
              <div>
                <h3
                  id="vital-modal-title"
                  className="text-base font-bold text-slate-900"
                >
                  {editingLogId
                    ? 'Edit Catatan Suhu & Gejala'
                    : 'Catat Suhu, Napas, Hidrasi & Gejala'}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Keluhan: {activeEpisode.title}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setVitalModalOpen(false)}
                aria-label="Tutup form log suhu"
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveVitalLog} className="flex-1 overflow-y-auto overscroll-contain p-4 sm:p-6 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Waktu Pengukuran
                  </label>
                  <input
                    type="datetime-local"
                    required
                    value={loggedAt}
                    onChange={(e) => setLoggedAt(e.target.value)}
                    className="w-full h-9 rounded-lg border border-slate-300 px-3 text-sm font-mono focus:border-teal-600 focus:outline-none"
                  />
                </div>
                <div>
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <label className="block text-xs font-medium text-slate-700">
                      Suhu Tubuh (°C) *
                    </label>
                    <div className="flex items-center gap-1">
                      {['36.8', '37.5', '38.5'].map((preset) => (
                        <button
                          key={preset}
                          type="button"
                          onClick={() => setTempC(preset)}
                          className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[10px] font-mono font-semibold text-slate-600 hover:bg-teal-50 hover:text-teal-800 cursor-pointer"
                        >
                          {preset}°
                        </button>
                      ))}
                    </div>
                  </div>
                  <input
                    type="number"
                    step="0.1"
                    min="33"
                    max="43"
                    required
                    placeholder="misal 37.8"
                    value={tempC}
                    onChange={(e) => setTempC(e.target.value)}
                    className="w-full h-9 rounded-lg border border-slate-300 px-3 text-sm font-mono focus:border-teal-600 focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Lokasi Ukur Suhu
                  </label>
                  <select
                    value={site}
                    onChange={(e) => setSite(e.target.value as MeasurementSite)}
                    className="w-full h-9 rounded-lg border border-slate-300 px-3 text-sm focus:border-teal-600 focus:outline-none"
                  >
                    <option value="axillary">Ketiak (Axillary)</option>
                    <option value="forehead">Dahi (Forehead)</option>
                    <option value="ear">Telinga (Ear)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Frekuensi Napas (x/menit, Opsional)
                  </label>
                  <input
                    type="number"
                    min="0"
                    max="120"
                    placeholder="misal 26"
                    value={rrBpm}
                    onChange={(e) => setRrBpm(e.target.value)}
                    className="w-full h-9 rounded-lg border border-slate-300 px-3 text-sm font-mono focus:border-teal-600 focus:outline-none"
                  />
                </div>
              </div>

              {/* Symptoms */}
              <div>
                <div className="text-xs font-medium text-slate-700 mb-1.5">
                  Gejala Penyerta
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {COMMON_SYMPTOMS.map((sym) => (
                    <label
                      key={sym}
                      className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer"
                    >
                      <input
                        type="checkbox"
                        checked={symptoms.includes(sym)}
                        onChange={() => toggleItem(symptoms, setSymptoms, sym)}
                        className="h-3.5 w-3.5 rounded border-slate-300 text-teal-700"
                      />
                      {sym}
                    </label>
                  ))}
                </div>
              </div>

              {/* Hydration & Elimination */}
              <div className="border-t border-slate-100 pt-3 grid grid-cols-2 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Asupan Cairan/ASI
                  </label>
                  <select
                    value={intakeLevel}
                    onChange={(e) =>
                      setIntakeLevel(e.target.value as HydrationStatus['intake_level'])
                    }
                    className="w-full h-9 rounded-lg border border-slate-300 px-2 text-xs"
                  >
                    <option value="Baik/Mau Minum">Baik / Mau Minum</option>
                    <option value="Menurun">Menurun</option>
                    <option value="Menolak Minum/ASI">Menolak Minum/ASI</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    BAK (/24 jam)
                  </label>
                  <input
                    type="number"
                    min="0"
                    max="30"
                    value={bakFreq}
                    onChange={(e) => setBakFreq(e.target.value)}
                    className="w-full h-9 rounded-lg border border-slate-300 px-2.5 text-xs font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Warna Urin
                  </label>
                  <select
                    value={urineColor}
                    onChange={(e) =>
                      setUrineColor(e.target.value as HydrationStatus['urine_color'])
                    }
                    className="w-full h-9 rounded-lg border border-slate-300 px-2 text-xs"
                  >
                    <option value="Jernih/Normal">Jernih / Normal</option>
                    <option value="Kuning Pekat">Kuning Pekat</option>
                    <option value="Jarang/Kering">Jarang / Popok Kering</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    BAB (/24 jam)
                  </label>
                  <input
                    type="number"
                    min="0"
                    max="30"
                    value={babFreq}
                    onChange={(e) => setBabFreq(e.target.value)}
                    className="w-full h-9 rounded-lg border border-slate-300 px-2.5 text-xs font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Konsistensi BAB
                  </label>
                  <select
                    value={stoolCons}
                    onChange={(e) =>
                      setStoolCons(e.target.value as HydrationStatus['stool_consistency'])
                    }
                    className="w-full h-9 rounded-lg border border-slate-300 px-2 text-xs"
                  >
                    <option value="Normal">Normal</option>
                    <option value="Lembek">Lembek</option>
                    <option value="Cair/Diare">Cair / Diare</option>
                    <option value="Berdarah/Lendir">Berdarah / Lendir</option>
                    <option value="Keras">Keras</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Muntah (/24 jam)
                  </label>
                  <input
                    type="number"
                    min="0"
                    max="30"
                    value={vomitCount}
                    onChange={(e) => setVomitCount(e.target.value)}
                    className="w-full h-9 rounded-lg border border-slate-300 px-2.5 text-xs font-mono"
                  />
                </div>
              </div>

              {/* Fever Medication */}
              <div className="border-t border-slate-100 pt-3 grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Obat Diberikan
                  </label>
                  <input
                    type="text"
                    placeholder="misal Parasetamol"
                    value={medName}
                    onChange={(e) => setMedName(e.target.value)}
                    className="w-full h-9 rounded-lg border border-slate-300 px-2.5 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Dosis
                  </label>
                  <input
                    type="text"
                    placeholder="misal 5 ml"
                    value={medDose}
                    onChange={(e) => setMedDose(e.target.value)}
                    className="w-full h-9 rounded-lg border border-slate-300 px-2.5 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Jam Beri
                  </label>
                  <input
                    type="time"
                    value={medTime}
                    onChange={(e) => setMedTime(e.target.value)}
                    className="w-full h-9 rounded-lg border border-slate-300 px-2.5 text-xs font-mono"
                  />
                </div>
              </div>

              {/* Red Flags Checklist */}
              <div className="rounded-lg border border-red-200 bg-red-50/50 p-3">
                <div className="text-xs font-bold text-red-900 mb-1.5">
                  Cek Tanda Bahaya Umum (Red Flags)
                </div>
                <div className="space-y-1.5">
                  {RED_FLAG_SYMPTOMS.map((rf) => (
                    <label
                      key={rf}
                      className="flex items-center gap-2 text-xs text-red-950 cursor-pointer"
                    >
                      <input
                        type="checkbox"
                        checked={redFlags.includes(rf)}
                        onChange={() => toggleItem(redFlags, setRedFlags, rf)}
                        className="h-3.5 w-3.5 rounded border-red-300 text-red-700"
                      />
                      {rf}
                    </label>
                  ))}
                </div>
              </div>

              {/* Clinical Photo & Notes */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <label className="inline-flex items-center gap-1.5 h-8 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer">
                    <Camera className="w-3.5 h-3.5" />
                    {clinicalPhotoUrl ? 'Ganti Foto Kondisi' : 'Lampirkan Foto Kondisi'}
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handlePhotoUpload}
                      className="sr-only"
                    />
                  </label>
                  {clinicalPhotoUrl && (
                    <button
                      type="button"
                      onClick={() =>
                        setLightboxImg({
                          src: clinicalPhotoUrl,
                          caption: 'Pratinjau Foto Kondisi Klinis',
                        })
                      }
                      className="cursor-zoom-in"
                      title="Klik untuk memperbesar pratinjau foto"
                    >
                      <img
                        src={clinicalPhotoUrl}
                        alt="Pratinjau foto kondisi"
                        className="h-8 w-8 rounded border border-slate-200 object-cover"
                      />
                    </button>
                  )}
                </div>
                {clinicalPhotoUrl && (
                  <button
                    type="button"
                    onClick={() => setClinicalPhotoUrl('')}
                    className="text-xs text-red-600 hover:underline cursor-pointer"
                  >
                    Hapus Foto
                  </button>
                )}
              </div>

              <input
                type="text"
                maxLength={500}
                placeholder="Catatan tambahan kondisi anak (misal: ruam merah di pipi, rewel malam)"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="w-full h-9 rounded-lg border border-slate-300 px-3 text-xs focus:border-teal-600 focus:outline-none"
              />

              {formNotice && (
                <div className="rounded-lg border border-teal-200 bg-teal-50 px-3 py-2 text-xs text-teal-900">
                  {formNotice}
                </div>
              )}

              <div className="flex items-center justify-end gap-2 border-t border-slate-100 pt-3">
                <button
                  type="button"
                  onClick={() => setVitalModalOpen(false)}
                  className="h-9 rounded-lg border border-slate-300 bg-white px-4 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={savingLog}
                  className="h-9 rounded-lg bg-teal-700 px-4 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-50 cursor-pointer"
                >
                  {savingLog
                    ? 'Menyimpan...'
                    : editingLogId
                    ? 'Simpan Perubahan'
                    : 'Simpan Log Pemeriksaan'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Pop-up Detail Row (Especially Helpful on Mobile Compact Table) */}
      {detailLog && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-3 sm:p-4 overflow-hidden"
          role="dialog"
          aria-modal="true"
          aria-labelledby="vital-detail-modal-title"
          onClick={() => setDetailLog(null)}
        >
          <div
            className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-4 sm:p-5 shadow-xl max-h-[90dvh] overflow-y-auto overscroll-contain space-y-3.5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3">
              <div>
                <h3
                  id="vital-detail-modal-title"
                  className="text-base font-bold text-slate-900 font-mono"
                >
                  {detailLog.logged_at.replace('T', ' ')}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Detail pemeriksaan suhu, hidrasi, obat &amp; gejala
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDetailLog(null)}
                aria-label="Tutup detail catatan"
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-2.5">
                <div className="text-slate-500">Suhu Tubuh</div>
                <div className="mt-0.5 font-mono font-bold text-sm text-slate-900">
                  {detailLog.temperature_c.toFixed(1)} °C ({detailLog.measurement_site})
                </div>
              </div>
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-2.5">
                <div className="text-slate-500">Frekuensi Napas</div>
                <div className="mt-0.5 font-mono font-bold text-sm text-slate-900">
                  {detailLog.respiratory_rate_bpm ? `${detailLog.respiratory_rate_bpm}x/mnt` : '-'}
                </div>
              </div>
            </div>

            <div className="space-y-2 text-xs text-slate-700">
              <div>
                <span className="font-semibold text-slate-900">Gejala:</span>{' '}
                {detailLog.symptoms.length > 0 ? detailLog.symptoms.join(', ') : 'Tidak ada'}
              </div>
              <div>
                <span className="font-semibold text-slate-900">Hidrasi &amp; Eliminasi:</span>{' '}
                {detailLog.hydration_status.intake_level} · BAK{' '}
                {detailLog.hydration_status.bak_frequency_per_day}x (
                {detailLog.hydration_status.urine_color}) · BAB{' '}
                {detailLog.hydration_status.bab_frequency_per_day}x (
                {detailLog.hydration_status.stool_consistency}) · Muntah{' '}
                {detailLog.hydration_status.vomit_count}x
              </div>
              {detailLog.medication_given.name && (
                <div className="text-teal-800 font-medium">
                  <strong>Obat:</strong> {detailLog.medication_given.name}{' '}
                  {detailLog.medication_given.dose}{' '}
                  {detailLog.medication_given.given_at
                    ? `pukul ${detailLog.medication_given.given_at}`
                    : ''}
                </div>
              )}
              {detailLog.notes && (
                <div>
                  <span className="font-semibold text-slate-900">Catatan:</span>{' '}
                  {detailLog.notes}
                </div>
              )}
            </div>

            {detailLog.clinical_photo_url && (
              <button
                type="button"
                onClick={() =>
                  setLightboxImg({
                    src: detailLog.clinical_photo_url,
                    caption: `Foto Kondisi Klinis (${detailLog.logged_at.replace('T', ' ')})`,
                  })
                }
                className="cursor-zoom-in block"
              >
                <img
                  src={detailLog.clinical_photo_url}
                  alt="Foto kondisi klinis anak"
                  className="h-32 rounded-lg border border-slate-200 object-cover"
                />
              </button>
            )}

            <div className="flex items-center justify-end gap-2 border-t border-slate-100 pt-3">
              <button
                type="button"
                onClick={() => handleStartEditLog(detailLog)}
                className="inline-flex items-center gap-1.5 h-9 rounded-lg border border-teal-700 bg-white px-3.5 text-xs font-semibold text-teal-800 hover:bg-teal-50 cursor-pointer"
              >
                <Pencil className="w-3.5 h-3.5" />
                Edit Catatan
              </button>
              <button
                type="button"
                onClick={() => setDetailLog(null)}
                className="h-9 rounded-lg bg-teal-700 px-4 text-xs font-semibold text-white hover:bg-teal-800 cursor-pointer"
              >
                Tutup
              </button>
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteLogTarget)}
        title="Hapus Log Suhu & Gejala?"
        message={
          deleteLogTarget
            ? `Catatan pukul ${deleteLogTarget.logged_at.replace('T', ' ')} (suhu ${deleteLogTarget.temperature_c.toFixed(1)}°C) akan dihapus permanen.`
            : ''
        }
        confirmLabel="Ya, Hapus"
        loading={deletingLog}
        onConfirm={handleConfirmDeleteLog}
        onCancel={() => setDeleteLogTarget(null)}
      />

      <ImageLightbox
        src={lightboxImg?.src || null}
        caption={lightboxImg?.caption}
        onClose={() => setLightboxImg(null)}
      />
    </div>
  );
};
