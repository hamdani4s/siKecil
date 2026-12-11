import React, { useEffect, useMemo, useState } from 'react';
import { doc, serverTimestamp, updateDoc } from 'firebase/firestore';
import {
  AlertCircle,
  AlertTriangle,
  CheckSquare,
  Plus,
  ShieldCheck,
  Utensils,
  X,
} from 'lucide-react';
import {
  calculateAgeAtDate,
  getNutritionRecommendations,
  KIA_IMMUNIZATION_LIST,
} from '../data/whoKemenkesStandards';
import { useBodyScrollLock } from '../hooks/useBodyScrollLock';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import type { ChildProfile, GrowthLog } from '../types/kia';
import { ImageLightbox } from './ImageLightbox';

interface NutritionTabProps {
  child: ChildProfile;
  latestGrowth: GrowthLog | null;
  demoCallbacks?: {
    onUpdateChild: (patch: Partial<ChildProfile>) => void;
  };
}

export const NutritionTab: React.FC<NutritionTabProps> = ({
  child,
  latestGrowth,
  demoCallbacks,
}) => {
  const [imgFailed, setImgFailed] = useState(false);
  const [savingImm, setSavingImm] = useState(false);
  const [allergyModalOpen, setAllergyModalOpen] = useState(false);
  const [allergyInput, setAllergyInput] = useState('');
  const [savingAllergy, setSavingAllergy] = useState(false);
  const [lightboxOpen, setLightboxOpen] = useState(false);

  useBodyScrollLock(allergyModalOpen);

  useEffect(() => {
    if (!allergyModalOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setAllergyModalOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [allergyModalOpen]);

  const age = useMemo(
    () =>
      calculateAgeAtDate(
        child.birth_date,
        new Date().toISOString().slice(0, 10)
      ),
    [child.birth_date]
  );

  const guidance = useMemo(
    () =>
      getNutritionRecommendations(
        age.months,
        latestGrowth?.weight_trend_alert ?? false,
        latestGrowth?.z_score_bb_u ?? 0
      ),
    [age.months, latestGrowth]
  );

  const immunizationStages = useMemo(() => {
    const order = [
      'Lahir & 0–1 Bulan',
      'Usia 2–4 Bulan',
      'Usia 9–18 Bulan (Lanjutan)',
    ];
    return order.map((stageName) => ({
      stageName,
      items: KIA_IMMUNIZATION_LIST.filter((i) => i.stage === stageName),
    }));
  }, []);

  const dueOrOverdueCount = useMemo(() => {
    return KIA_IMMUNIZATION_LIST.filter(
      (imm) =>
        imm.minMonth <= Math.floor(age.months) &&
        !(child.immunization_notes || []).includes(imm.id)
    ).length;
  }, [age.months, child.immunization_notes]);

  const completedPct = Math.round(
    ((child.immunization_notes?.length || 0) / KIA_IMMUNIZATION_LIST.length) * 100
  );

  const toggleImmunization = async (immId: string) => {
    const currentList = child.immunization_notes || [];
    const exists = currentList.includes(immId);
    const updated = exists
      ? currentList.filter((x) => x !== immId)
      : [...currentList, immId].slice(0, 30);

    if (demoCallbacks) {
      demoCallbacks.onUpdateChild({ immunization_notes: updated });
      return;
    }

    setSavingImm(true);
    const path = `children/${child.id}`;
    try {
      await updateDoc(doc(db, 'children', child.id), {
        immunization_notes: updated,
        updated_at: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    } finally {
      setSavingImm(false);
    }
  };

  const saveAllergyValue = async (rawVal: string) => {
    const cleaned = rawVal.trim().slice(0, 80);
    if (!cleaned) return;
    const current = child.allergies || [];
    if (current.some((a) => a.toLowerCase() === cleaned.toLowerCase())) {
      setAllergyInput('');
      setAllergyModalOpen(false);
      return;
    }
    const updated = [...current, cleaned].slice(0, 20);
    if (demoCallbacks) {
      demoCallbacks.onUpdateChild({ allergies: updated });
      setAllergyInput('');
      setAllergyModalOpen(false);
      return;
    }

    setSavingAllergy(true);
    try {
      await updateDoc(doc(db, 'children', child.id), {
        allergies: updated,
        updated_at: serverTimestamp(),
      });
      setAllergyInput('');
      setAllergyModalOpen(false);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `children/${child.id}`);
    } finally {
      setSavingAllergy(false);
    }
  };

  const handleAddAllergy = async (e: React.FormEvent) => {
    e.preventDefault();
    await saveAllergyValue(allergyInput);
  };

  const handleRemoveAllergy = async (item: string) => {
    const updated = (child.allergies || []).filter((a) => a !== item);
    if (demoCallbacks) {
      demoCallbacks.onUpdateChild({ allergies: updated });
      return;
    }
    setSavingAllergy(true);
    try {
      await updateDoc(doc(db, 'children', child.id), {
        allergies: updated,
        updated_at: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `children/${child.id}`);
    } finally {
      setSavingAllergy(false);
    }
  };

  return (
    <div className="space-y-6">
      {guidance.alertMessage && (
        <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 flex items-start gap-3">
          <AlertTriangle className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
          <div className="text-sm text-amber-950">
            <div className="font-bold">Tindak Lanjut Weight Faltering</div>
            <p className="mt-1">{guidance.alertMessage}</p>
          </div>
        </div>
      )}

      {/* PMBA Nutrition Guide */}
      <section className="rounded-xl border border-slate-200 bg-white p-5">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
          <div className="lg:col-span-5">
            {!imgFailed ? (
              <button
                type="button"
                onClick={() => setLightboxOpen(true)}
                className="block w-full h-full cursor-zoom-in group text-left"
                title="Klik untuk memperbesar gambar panduan PMBA"
              >
                <img
                  src="/src/assets/images/pmba_mpasi_nutrition_1796908315995.jpg"
                  alt="Ilustrasi porsi makanan bergizi PMBA untuk anak"
                  referrerPolicy="no-referrer"
                  onError={() => setImgFailed(true)}
                  className="w-full h-full min-h-[220px] max-h-[300px] rounded-lg object-cover border border-slate-200 group-hover:opacity-95 transition-opacity"
                />
              </button>
            ) : (
              <div className="w-full h-full min-h-[220px] rounded-lg border border-slate-200 bg-gradient-to-br from-teal-50 to-slate-100 flex flex-col items-center justify-center p-6 text-center">
                <Utensils className="w-8 h-8 text-teal-700 mb-2" />
                <div className="text-sm font-bold text-slate-900">
                  Panduan Gizi PMBA Kemenkes RI / WHO
                </div>
              </div>
            )}
          </div>

          <div className="lg:col-span-7 flex flex-col justify-between space-y-4">
            <div>
              <div className="text-xs font-semibold text-teal-800">
                Rekomendasi PMBA · Usia {age.label}
              </div>
              <h2 className="mt-1 text-xl font-bold text-slate-900">
                {guidance.phaseTitle}
              </h2>

              <div className="mt-4 grid grid-cols-1 sm:grid-cols-3 gap-3 border-y border-slate-100 py-3 text-xs">
                <div>
                  <div className="text-slate-500">Tekstur</div>
                  <div className="mt-0.5 font-semibold text-slate-900">
                    {guidance.texture}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">Frekuensi</div>
                  <div className="mt-0.5 font-semibold text-slate-900">
                    {guidance.frequency}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">Porsi</div>
                  <div className="mt-0.5 font-semibold text-slate-900">
                    {guidance.portion}
                  </div>
                </div>
              </div>

              <ul className="mt-4 space-y-2 text-sm text-slate-700">
                {guidance.keyPrinciples.map((item, idx) => (
                  <li key={idx} className="flex items-start gap-2">
                    <span className="mt-1.5 h-1.5 w-1.5 rounded-full bg-teal-700 shrink-0" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      </section>

      {/* Immunization Checklist (Grouped by Age Stage + Due Highlight) & Home Care / Allergy */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <section className="lg:col-span-7 rounded-xl border border-slate-200 bg-white p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <CheckSquare className="w-5 h-5 text-teal-700 shrink-0" />
              <div className="min-w-0">
                <h3 className="text-base font-bold text-slate-900">
                  Jadwal Imunisasi Rutin Lengkap (Buku KIA)
                </h3>
                <p className="text-xs text-slate-500">
                  Tercatat {child.immunization_notes.length} dari {KIA_IMMUNIZATION_LIST.length} dosis ({completedPct}%)
                </p>
              </div>
            </div>
            {savingImm && (
              <span className="text-xs text-slate-500 shrink-0">Menyimpan...</span>
            )}
          </div>

          {/* Progress Bar & Due Alert */}
          <div className="space-y-2">
            <div className="h-2 w-full rounded-full bg-slate-100 overflow-hidden">
              <div
                className="h-full bg-teal-700 transition-all"
                style={{ width: `${completedPct}%` }}
              />
            </div>
            {dueOrOverdueCount > 0 && (
              <div className="flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                <AlertCircle className="w-4 h-4 text-amber-700 shrink-0" />
                <span>
                  Ada <strong>{dueOrOverdueCount} dosis imunisasi</strong> untuk rentang usia saat ini ({age.label}) yang belum dicentang.
                </span>
              </div>
            )}
          </div>

          <div className="space-y-4">
            {immunizationStages.map((group) => (
              <div key={group.stageName} className="space-y-2">
                <div className="text-xs font-bold text-slate-700">
                  {group.stageName}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {group.items.map((imm) => {
                    const done = child.immunization_notes.includes(imm.id);
                    const isDue = !done && imm.minMonth <= Math.floor(age.months);
                    return (
                      <label
                        key={imm.id}
                        className={`flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs cursor-pointer transition-colors min-w-0 ${
                          done
                            ? 'border-emerald-200 bg-emerald-50/70 text-emerald-950'
                            : isDue
                            ? 'border-amber-300 bg-amber-50/60 text-amber-950 hover:bg-amber-50'
                            : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        <span className="flex items-center gap-2 font-medium min-w-0">
                          <input
                            type="checkbox"
                            checked={done}
                            onChange={() => toggleImmunization(imm.id)}
                            className="h-4 w-4 shrink-0 rounded border-slate-300 text-teal-700 focus:ring-teal-600"
                          />
                          <span className="break-words">{imm.label}</span>
                        </span>
                        <span
                          className={`font-mono whitespace-nowrap shrink-0 text-[11px] ${
                            isDue ? 'text-amber-800 font-semibold' : 'text-slate-500'
                          }`}
                        >
                          {isDue ? `Jatuh tempo (${imm.ageHint})` : imm.ageHint}
                        </span>
                      </label>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </section>

        <div className="lg:col-span-5 space-y-6">
          {/* Allergy & Food Trigger Tracker (Input via Pop-up Modal) */}
          <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
            <div className="flex items-start justify-between gap-2 border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  Catatan Alergi &amp; Reaksi Makanan
                </h3>
                <p className="text-xs text-slate-500">
                  Otomatis tampil pada ringkasan kesehatan anak
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setAllergyInput('');
                  setAllergyModalOpen(true);
                }}
                className="inline-flex items-center gap-1 h-8 rounded-lg bg-teal-700 px-3 text-xs font-semibold text-white hover:bg-teal-800 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Tambah Alergi
              </button>
            </div>

            {(child.allergies || []).length === 0 ? (
              <p className="text-xs text-slate-500 py-1">
                Belum ada riwayat alergi makanan atau obat yang dicatat.
              </p>
            ) : (
              <div className="flex flex-wrap gap-2">
                {child.allergies.map((item) => (
                  <span
                    key={item}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-red-50 px-2.5 py-1 text-xs font-semibold text-red-900"
                  >
                    {item}
                    <button
                      type="button"
                      disabled={savingAllergy}
                      onClick={() => handleRemoveAllergy(item)}
                      aria-label={`Hapus alergi ${item}`}
                      className="text-red-700 hover:text-red-950 cursor-pointer"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </span>
                ))}
              </div>
            )}
          </section>

          {/* Home Care Tips */}
          <section className="rounded-xl border border-slate-200 bg-white p-5">
            <div className="flex items-center gap-2.5 border-b border-slate-100 pb-3">
              <ShieldCheck className="w-5 h-5 text-teal-700" />
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  Perawatan Aman di Rumah (Kemenkes / WHO)
                </h3>
                <p className="text-xs text-slate-500">
                  Pencegahan, hidrasi oralit, &amp; penanganan demam
                </p>
              </div>
            </div>

            <ul className="mt-4 space-y-3 text-sm text-slate-700">
              {guidance.homeCareTips.map((tip, idx) => (
                <li
                  key={idx}
                  className="rounded-lg border border-slate-100 bg-slate-50 p-3 leading-relaxed"
                >
                  {tip}
                </li>
              ))}
            </ul>
          </section>
        </div>
      </div>

      {/* Pop-up Form Modal: Tambah Alergi */}
      {allergyModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="allergy-modal-title"
          onClick={() => setAllergyModalOpen(false)}
        >
          <div
            className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-5 shadow-xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3">
              <div>
                <h3
                  id="allergy-modal-title"
                  className="text-base font-bold text-slate-900"
                >
                  Tambah Catatan Alergi
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Pilih alergen umum atau ketik nama makanan / obat pemicu
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAllergyModalOpen(false)}
                aria-label="Tutup form alergi"
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div>
              <div className="text-[11px] font-semibold text-slate-600 mb-1.5">
                Pilihan Cepat:
              </div>
              <div className="flex flex-wrap gap-1.5">
                {['Susu sapi', 'Telur', 'Kacang', 'Udang / Seafood', 'Ikan', 'Debu / Dingin'].map(
                  (preset) => (
                    <button
                      key={preset}
                      type="button"
                      disabled={savingAllergy}
                      onClick={() => saveAllergyValue(preset)}
                      className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700 hover:border-teal-500 hover:bg-teal-50 hover:text-teal-900 cursor-pointer"
                    >
                      + {preset}
                    </button>
                  )
                )}
              </div>
            </div>

            <form onSubmit={handleAddAllergy} className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Atau ketik manual
                </label>
                <input
                  type="text"
                  maxLength={80}
                  required
                  placeholder="misal: Amoksisilin, Kacang tanah, Cokelat"
                  value={allergyInput}
                  onChange={(e) => setAllergyInput(e.target.value)}
                  className="w-full h-9 rounded-lg border border-slate-300 px-3 text-sm focus:border-teal-600 focus:outline-none"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setAllergyModalOpen(false)}
                  className="h-9 rounded-lg border border-slate-300 bg-white px-4 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={savingAllergy || !allergyInput.trim()}
                  className="inline-flex items-center gap-1.5 h-9 rounded-lg bg-teal-700 px-4 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-50 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  {savingAllergy ? 'Menyimpan...' : 'Simpan Alergi'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ImageLightbox
        src={lightboxOpen ? '/src/assets/images/pmba_mpasi_nutrition_1796908315995.jpg' : null}
        caption="Panduan Porsi Makanan Bergizi Seimbang (PMBA)"
        onClose={() => setLightboxOpen(false)}
      />
    </div>
  );
};
