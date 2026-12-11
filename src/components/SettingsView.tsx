import React, { useEffect, useState } from 'react';
import {
  collection,
  deleteDoc,
  doc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import QRCode from 'qrcode';
import {
  Baby,
  Check,
  Clock,
  Copy,
  Globe,
  Lock,
  LogOut,
  PauseCircle,
  PlayCircle,
  RotateCcw,
  Share2,
  ShieldCheck,
  Smartphone,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import { PWAInstallButton } from '../hooks/usePWAInstall';
import { useBodyScrollLock } from '../hooks/useBodyScrollLock';
import {
  APP_OWNER_EMAIL,
  emailToInviteId,
  getPublicAppOrigin,
  isAppOwnerEmail,
  isDevPreviewHost,
  isDummyChildId,
} from '../lib/appAccess';
import { auth, db, handleFirestoreError, OperationType } from '../lib/firebase';
import type {
  AppGeneralAccessMode,
  AppInvite,
  ChildProfile,
  UserProfile,
} from '../types/kia';
import { ConfirmDialog } from './ConfirmDialog';
import { ImageLightbox } from './ImageLightbox';

interface SettingsViewProps {
  userProfile: UserProfile | null;
  childrenList: ChildProfile[];
  activeChild?: ChildProfile | null;
  generalAccessMode: AppGeneralAccessMode;
  isDemo?: boolean;
  demoRemainingSec?: number;
  onResetDemo?: () => void;
  onExitDemo?: () => void;
  onLogout?: () => void;
  onSeedDummy?: () => Promise<void>;
  onDeleteDummy?: () => Promise<void>;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  userProfile,
  childrenList,
  generalAccessMode,
  isDemo = false,
  demoRemainingSec = 300,
  onResetDemo,
  onExitDemo,
  onLogout,
  onSeedDummy,
  onDeleteDummy,
}) => {
  const [appQr, setAppQr] = useState('');
  const [copiedAppLink, setCopiedAppLink] = useState(false);

  const currentUid = auth.currentUser?.uid || '';
  const currentEmail = auth.currentUser?.email || userProfile?.email || '';
  const isAppOwner = !isDemo && isAppOwnerEmail(currentEmail);

  const formatCountdown = (sec: number) => {
    const safe = Math.max(0, Math.floor(sec));
    const m = Math.floor(safe / 60);
    const s = safe % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  const [appInvites, setAppInvites] = useState<AppInvite[]>([]);
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteNote, setInviteNote] = useState('');
  const [savingInvite, setSavingInvite] = useState(false);
  const [savingAccessMode, setSavingAccessMode] = useState(false);
  const [inviteFeedback, setInviteFeedback] = useState('');
  const [copiedInviteLink, setCopiedInviteLink] = useState(false);
  const [dummyLoading, setDummyLoading] = useState(false);
  const [dummyFeedback, setDummyFeedback] = useState('');
  const [preferPublishedUrl, setPreferPublishedUrl] = useState(false);

  // Confirmations, Invite Modal & QR Lightbox
  const [inviteModalOpen, setInviteModalOpen] = useState(false);
  const [deleteInviteTarget, setDeleteInviteTarget] = useState<AppInvite | null>(null);
  const [deletingInvite, setDeletingInvite] = useState(false);
  const [confirmDeleteDummyOpen, setConfirmDeleteDummyOpen] = useState(false);
  const [qrLightboxOpen, setQrLightboxOpen] = useState(false);

  useBodyScrollLock(inviteModalOpen);

  useEffect(() => {
    if (!inviteModalOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setInviteModalOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [inviteModalOpen]);

  const isDevHost = isDevPreviewHost();
  const appUrl = getPublicAppOrigin(preferPublishedUrl);
  const inviteUrl = appUrl ? `${appUrl}/?invite=keluarga` : '';

  const hasDummyChildren = childrenList.some((c) => isDummyChildId(c.id));

  useEffect(() => {
    if (!inviteUrl && !appUrl) return;
    QRCode.toDataURL(inviteUrl || appUrl, { width: 220, margin: 1 })
      .then(setAppQr)
      .catch(() => {});
  }, [appUrl, inviteUrl]);

  useEffect(() => {
    if (!isAppOwner || !currentUid) {
      setAppInvites([]);
      return;
    }
    const q = query(collection(db, 'app_invites'), limit(100));
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<AppInvite, 'id'>),
        }));
        list.sort((a, b) => a.email.localeCompare(b.email));
        setAppInvites(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'app_invites')
    );
    return unsub;
  }, [isAppOwner, currentUid]);

  const handleAddAppInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAppOwner || !currentUid) return;
    const normalized = inviteEmail.trim().toLowerCase();
    if (!normalized || !normalized.includes('@') || normalized.length > 120) {
      setInviteFeedback('Masukkan alamat email Google yang valid (maks 120 karakter).');
      return;
    }
    if (normalized === APP_OWNER_EMAIL) {
      setInviteFeedback('Email pemilik aplikasi sudah memiliki akses penuh.');
      return;
    }
    const inviteId = emailToInviteId(normalized);
    setSavingInvite(true);
    setInviteFeedback('');
    try {
      await setDoc(doc(db, 'app_invites', inviteId), {
        email: normalized,
        note: (inviteNote.trim() || 'Keluarga Baru').slice(0, 120),
        status: 'active',
        invited_by_uid: currentUid,
        created_at: serverTimestamp(),
        updated_at: serverTimestamp(),
      });
      setInviteEmail('');
      setInviteNote('');
      setInviteModalOpen(false);
      setInviteFeedback(
        `${normalized} diundang ke SiKecil. Saat mereka login Google, mereka mendapat ruang kerja anak mereka sendiri yang terpisah dari data anak Anda.`
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `app_invites/${inviteId}`);
    } finally {
      setSavingInvite(false);
    }
  };

  const handleToggleInviteStatus = async (inv: AppInvite) => {
    if (!isAppOwner) return;
    const nextStatus = inv.status === 'active' ? 'revoked' : 'active';
    try {
      await updateDoc(doc(db, 'app_invites', inv.id), {
        note: inv.note || 'Keluarga Baru',
        status: nextStatus,
        updated_at: serverTimestamp(),
      });
      setInviteFeedback(
        nextStatus === 'active'
          ? `Akses aplikasi untuk ${inv.email} diaktifkan kembali.`
          : `Akses aplikasi untuk ${inv.email} dijeda sementara.`
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `app_invites/${inv.id}`);
    }
  };

  const handleConfirmDeleteInvite = async () => {
    if (!isAppOwner || !deleteInviteTarget) return;
    setDeletingInvite(true);
    try {
      await deleteDoc(doc(db, 'app_invites', deleteInviteTarget.id));
      setInviteFeedback(`Akses aplikasi untuk ${deleteInviteTarget.email} telah dihapus.`);
      setDeleteInviteTarget(null);
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `app_invites/${deleteInviteTarget.id}`);
    } finally {
      setDeletingInvite(false);
    }
  };

  const handleChangeGeneralAccess = async (mode: AppGeneralAccessMode) => {
    if (!isAppOwner || !currentUid) return;
    setSavingAccessMode(true);
    setInviteFeedback('');
    try {
      await setDoc(doc(db, 'app_config', 'access'), {
        general_access: mode,
        updated_by_uid: currentUid,
        updated_at: serverTimestamp(),
      });
      setInviteFeedback(
        mode === 'restricted'
          ? 'Akses umum diubah ke Terbatas: hanya pemilik & email yang diundang di daftar yang dapat memakai aplikasi.'
          : 'Akses umum diubah ke Siapa saja yang memiliki link: keluarga baru yang membuka tautan undangan bisa langsung mendaftar ruang kerjanya sendiri.'
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'app_config/access');
    } finally {
      setSavingAccessMode(false);
    }
  };

  const handleCopyInviteLink = async () => {
    if (!inviteUrl) return;
    await navigator.clipboard.writeText(inviteUrl);
    setCopiedInviteLink(true);
    setTimeout(() => setCopiedInviteLink(false), 2000);
  };

  const handleShareInviteLink = async () => {
    if (!inviteUrl) return;
    if (navigator.share) {
      try {
        await navigator.share({
          title: 'Undangan Aplikasi SiKecil — Pemantau Kesehatan Anak',
          text: 'Gunakan SiKecil untuk memantau tumbuh kembang Buku KIA, KPSP, dan suhu si kecil di ruang kerja keluarga Anda sendiri:',
          url: inviteUrl,
        });
        return;
      } catch {
        // Fallback to copy
      }
    }
    await handleCopyInviteLink();
  };

  const handleSeedDummy = async () => {
    if (isDemo || !currentUid || !onSeedDummy) return;
    setDummyLoading(true);
    setDummyFeedback('');
    try {
      await onSeedDummy();
      setDummyFeedback(
        'Data dummy 2 anak (Rafka Pratama 3 tahun Laki-laki & Nayla Putri 4 tahun Perempuan) beserta riwayat tumbuh kembang, KPSP, imunisasi KIA, dan kurva suhu 7 hari terakhir berhasil dibuat.'
      );
    } catch {
      setDummyFeedback(
        'Gagal membuat data dummy. Pastikan koneksi stabil dan Firestore Security Rules sudah aktif.'
      );
    } finally {
      setDummyLoading(false);
    }
  };

  const handleConfirmDeleteDummy = async () => {
    if (isDemo || !currentUid || !onDeleteDummy) return;
    setDummyLoading(true);
    setDummyFeedback('');
    try {
      await onDeleteDummy();
      setConfirmDeleteDummyOpen(false);
      setDummyFeedback('Seluruh data dummy 2 anak berhasil dihapus bersih.');
    } catch {
      setDummyFeedback('Gagal menghapus sebagian data dummy. Silakan coba lagi.');
    } finally {
      setDummyLoading(false);
    }
  };

  const handleShareApp = async () => {
    if (navigator.share) {
      try {
        await navigator.share({
          title: 'SiKecil - Pemantau Tumbuh Kembang & Kesehatan Si Kecil',
          text: 'Pantau tumbuh kembang Buku KIA, log suhu, dan riwayat kesehatan anak di SiKecil.',
          url: appUrl,
        });
        return;
      } catch {
        // Fallback to clipboard copy
      }
    }
    await navigator.clipboard.writeText(appUrl);
    setCopiedAppLink(true);
    setTimeout(() => setCopiedAppLink(false), 2000);
  };

  const handleCopyAppUrl = async () => {
    await navigator.clipboard.writeText(appUrl);
    setCopiedAppLink(true);
    setTimeout(() => setCopiedAppLink(false), 2000);
  };

  return (
    <div className="space-y-6">
      {/* Owner-Only: Share App Access (Google AI Studio Share style, for New Families) */}
      {isAppOwner && (
        <section className="rounded-xl border border-teal-200 bg-white p-5 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3 border-b border-slate-100 pb-4">
            <div className="flex items-start gap-3 min-w-0">
              <div className="rounded-lg bg-teal-50 p-2 text-teal-700 shrink-0">
                <ShieldCheck className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <h2 className="text-base font-bold text-slate-900">
                  Bagikan Akses Aplikasi SiKecil (Untuk Keluarga Baru)
                </h2>
                <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">
                  Kelola siapa saja yang boleh membuka aplikasi SiKecil seperti menu Share Google AI Studio. Keluarga baru yang diundang mendapat ruang kerja dan data anak mereka sendiri (terpisah dari anak Anda).
                </p>
              </div>
            </div>
            <span className="self-start shrink-0 text-[11px] font-semibold text-teal-800 bg-teal-50 border border-teal-200 rounded-md px-2.5 py-1 max-w-full break-all">
              Pemilik: {APP_OWNER_EMAIL}
            </span>
          </div>

          {inviteFeedback && (
            <div className="rounded-lg border border-teal-200 bg-teal-50 px-3.5 py-2.5 text-xs text-teal-900 flex items-center justify-between gap-2">
              <span>{inviteFeedback}</span>
              <button
                type="button"
                onClick={() => setInviteFeedback('')}
                className="font-semibold hover:underline shrink-0 cursor-pointer"
              >
                Tutup
              </button>
            </div>
          )}

          {/* People with access list + Popup Invite Trigger */}
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-semibold text-slate-700">
                Orang dengan Akses Aplikasi ({appInvites.length + 1})
              </div>
              <button
                type="button"
                onClick={() => {
                  setInviteEmail('');
                  setInviteNote('');
                  setInviteModalOpen(true);
                }}
                className="inline-flex items-center gap-1.5 h-8 rounded-lg bg-teal-700 px-3 text-xs font-semibold text-white hover:bg-teal-800 whitespace-nowrap cursor-pointer"
              >
                <UserPlus className="w-3.5 h-3.5" />
                Undang Keluarga
              </button>
            </div>
            <div className="rounded-lg border border-slate-200 divide-y divide-slate-100">
              <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 text-xs bg-slate-50/60">
                <div className="min-w-0 flex-1">
                  <span className="font-mono font-semibold text-slate-900 break-all">
                    {APP_OWNER_EMAIL}
                  </span>
                  <span className="ml-2 text-slate-500">Anda</span>
                </div>
                <span className="font-semibold text-teal-800 shrink-0">Pemilik</span>
              </div>
              {appInvites.map((inv) => {
                const isActive = inv.status === 'active';
                return (
                  <div
                    key={inv.id}
                    className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 sm:gap-3 px-3.5 py-2.5 text-xs"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="font-mono text-slate-900 break-all">
                        {inv.email}
                      </div>
                      <div className="text-[11px] text-slate-500 break-words">
                        {inv.note || 'Keluarga Baru'} ·{' '}
                        <span
                          className={
                            isActive
                              ? 'text-emerald-700 font-semibold'
                              : 'text-amber-700 font-semibold'
                          }
                        >
                          {isActive ? 'Aktif' : 'Dijeda'}
                        </span>
                      </div>
                    </div>
                    <div className="flex items-center justify-end gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleToggleInviteStatus(inv)}
                        className={`inline-flex items-center gap-1 h-8 rounded-lg border px-2.5 text-xs font-semibold whitespace-nowrap cursor-pointer ${
                          isActive
                            ? 'border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100'
                            : 'border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                        }`}
                      >
                        {isActive ? (
                          <>
                            <PauseCircle className="w-3.5 h-3.5" />
                            Jedakan
                          </>
                        ) : (
                          <>
                            <PlayCircle className="w-3.5 h-3.5" />
                            Aktifkan
                          </>
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteInviteTarget(inv)}
                        className="inline-flex items-center justify-center h-8 w-8 rounded-lg border border-slate-200 text-red-600 hover:bg-red-50 hover:text-red-800 cursor-pointer"
                        title={`Hapus akses ${inv.email}`}
                        aria-label={`Hapus akses ${inv.email}`}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* General access dropdown + Copy Invite Link + QR */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-center border-t border-slate-100 pt-4">
            <div className="lg:col-span-6 flex items-start gap-3">
              <div
                className={`rounded-lg p-2 shrink-0 ${
                  generalAccessMode === 'restricted'
                    ? 'bg-slate-100 text-slate-700'
                    : 'bg-emerald-50 text-emerald-700'
                }`}
              >
                {generalAccessMode === 'restricted' ? (
                  <Lock className="w-4 h-4" />
                ) : (
                  <Globe className="w-4 h-4" />
                )}
              </div>
              <div className="space-y-1.5 flex-1 min-w-0">
                <div className="text-xs font-semibold text-slate-700">
                  Akses Umum (General Access)
                </div>
                <select
                  value={generalAccessMode}
                  disabled={savingAccessMode}
                  onChange={(e) =>
                    handleChangeGeneralAccess(
                      e.target.value as AppGeneralAccessMode
                    )
                  }
                  className="w-full sm:w-auto max-w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 focus:border-teal-600 focus:outline-none cursor-pointer"
                >
                  <option value="anyone_with_link">
                    Siapa saja yang memiliki link
                  </option>
                  <option value="restricted">
                    Terbatas (Hanya email diundang &amp; pemilik)
                  </option>
                </select>
                <p className="text-[11px] text-slate-500 leading-relaxed">
                  {generalAccessMode === 'restricted'
                    ? 'Hanya email yang ditambahkan di daftar atas dan pemilik yang bisa membuka aplikasi.'
                    : 'Semua keluarga baru yang membuka tautan atau QR dan masuk dengan Google dapat menggunakan aplikasi untuk anak mereka sendiri.'}
                </p>

                {isDevHost && (
                  <div className="flex flex-wrap items-center gap-2 pt-0.5 text-[11px]">
                    <span className="font-semibold text-amber-800">Format link:</span>
                    <button
                      type="button"
                      onClick={() => setPreferPublishedUrl(false)}
                      className={`px-2 py-0.5 rounded border cursor-pointer ${
                        !preferPublishedUrl
                          ? 'border-teal-600 bg-teal-50 text-teal-800 font-semibold'
                          : 'border-slate-200 text-slate-600'
                      }`}
                    >
                      Uji Coba (ais-dev)
                    </button>
                    <button
                      type="button"
                      onClick={() => setPreferPublishedUrl(true)}
                      className={`px-2 py-0.5 rounded border cursor-pointer ${
                        preferPublishedUrl
                          ? 'border-teal-600 bg-teal-50 text-teal-800 font-semibold'
                          : 'border-slate-200 text-slate-600'
                      }`}
                    >
                      Publik (ais-pre)
                    </button>
                  </div>
                )}

                {inviteUrl && (
                  <div className="rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-[11px] font-mono text-slate-600 break-all">
                    {inviteUrl}
                  </div>
                )}
              </div>
            </div>

            <div className="lg:col-span-6 flex flex-wrap items-center justify-start lg:justify-end gap-3">
              {appQr && (
                <button
                  type="button"
                  onClick={() => setQrLightboxOpen(true)}
                  className="cursor-zoom-in shrink-0"
                  title="Klik untuk memperbesar QR Code"
                >
                  <img
                    src={appQr}
                    alt="QR Code Undangan SiKecil"
                    className="h-16 w-16 rounded-lg border border-slate-200 p-0.5 bg-white"
                  />
                </button>
              )}
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleCopyInviteLink}
                  className="inline-flex items-center gap-1.5 h-9 rounded-lg border border-teal-700 bg-white px-3.5 text-xs font-semibold text-teal-800 hover:bg-teal-50 whitespace-nowrap cursor-pointer"
                >
                  {copiedInviteLink ? (
                    <Check className="w-3.5 h-3.5 text-emerald-700" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  {copiedInviteLink ? 'Tersalin' : 'Salin Link'}
                </button>
                <button
                  type="button"
                  onClick={handleShareInviteLink}
                  className="inline-flex items-center gap-1.5 h-9 rounded-lg bg-teal-700 px-3.5 text-xs font-semibold text-white hover:bg-teal-800 whitespace-nowrap cursor-pointer"
                >
                  <Share2 className="w-3.5 h-3.5" />
                  Bagikan
                </button>
              </div>
            </div>
          </div>
        </section>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {isDemo ? (
          <section className="lg:col-span-6 rounded-xl border border-amber-200 bg-white p-5 space-y-4">
            <div className="flex items-start gap-3 border-b border-slate-100 pb-3">
              <div className="rounded-lg bg-amber-50 p-2 text-amber-700 shrink-0">
                <Clock className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <h3 className="text-base font-bold text-slate-900">
                  Mode Demo Simulasi (Data Sementara)
                </h3>
                <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">
                  Anda sedang mencoba SiKecil dengan data contoh (Rafka Pratama &amp; Nayla Putri). Perubahan tersimpan sementara di browser dan otomatis di-reset ulang saat keluar atau setelah 5 menit tidak aktif.
                </p>
              </div>
            </div>

            <div className="rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs">
              <span className="font-medium text-amber-950">
                Reset otomatis jika tidak aktif dalam:
              </span>
              <span className="font-mono font-bold text-amber-900 tabular-nums">
                {formatCountdown(demoRemainingSec)}
              </span>
            </div>

            <div className="flex flex-wrap gap-2">
              {onResetDemo && (
                <button
                  type="button"
                  onClick={onResetDemo}
                  className="inline-flex items-center gap-1.5 h-9 rounded-lg border border-teal-700 bg-white px-3.5 text-xs font-semibold text-teal-800 hover:bg-teal-50 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Reset Data Demo
                </button>
              )}
            </div>
          </section>
        ) : (
          <section className="lg:col-span-6 rounded-xl border border-slate-200 bg-white p-5 space-y-3">
            <div className="flex items-start gap-3">
              <div className="rounded-lg bg-amber-50 p-2 text-amber-700 shrink-0">
                <Baby className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <h3 className="text-base font-bold text-slate-900">
                  Data Dummy Simulasi (2 Anak)
                </h3>
                <p className="text-xs text-slate-500 leading-relaxed">
                  Berisi 2 profil contoh: Rafka Pratama (Laki-laki, 3 tahun) dan Nayla Putri (Perempuan, 4 tahun) beserta riwayat tumbuh kembang, imunisasi Buku KIA, KPSP, dan kurva suhu 7 hari terakhir.
                </p>
              </div>
            </div>

            {dummyFeedback && (
              <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-700">
                {dummyFeedback}
              </div>
            )}

            <div className="flex flex-wrap gap-2 pt-1">
              {hasDummyChildren ? (
                <button
                  type="button"
                  disabled={dummyLoading}
                  onClick={() => setConfirmDeleteDummyOpen(true)}
                  className="inline-flex items-center gap-1.5 h-9 rounded-lg bg-red-600 px-3.5 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-50 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  {dummyLoading ? 'Menghapus...' : 'Hapus Data Dummy'}
                </button>
              ) : (
                <button
                  type="button"
                  disabled={dummyLoading}
                  onClick={handleSeedDummy}
                  className="inline-flex items-center gap-1.5 h-9 rounded-lg border border-teal-700 bg-white px-3.5 text-xs font-semibold text-teal-800 hover:bg-teal-50 disabled:opacity-50 cursor-pointer"
                >
                  <Baby className="w-3.5 h-3.5" />
                  {dummyLoading ? 'Membuat...' : 'Buat Data Dummy'}
                </button>
              )}
            </div>
          </section>
        )}

        <section className="lg:col-span-6 rounded-xl border border-slate-200 bg-white p-5 space-y-3">
          <div className="flex items-start gap-3">
            <div className="rounded-lg bg-teal-50 p-2 text-teal-700 shrink-0">
              <Smartphone className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-base font-bold text-slate-900">
                Aplikasi &amp; Akun
              </h3>
              <p className="text-xs text-slate-500 break-all">
                {isDemo
                  ? 'Mode Demo (Tanpa login Google · Data tersimpan sementara di browser)'
                  : `Login sebagai: ${userProfile?.name || auth.currentUser?.displayName || 'Orang Tua'} (${userProfile?.email || auth.currentUser?.email || '-'})`}
              </p>
            </div>
          </div>
          <div className="pt-1 flex flex-wrap items-center gap-2.5">
            <PWAInstallButton variant="panel" />
            {isDemo
              ? onExitDemo && (
                  <button
                    type="button"
                    onClick={onExitDemo}
                    className="inline-flex items-center gap-1.5 h-9 rounded-lg border border-slate-300 bg-white px-3.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    Keluar Mode Demo
                  </button>
                )
              : onLogout && (
                  <button
                    type="button"
                    onClick={onLogout}
                    className="inline-flex items-center gap-1.5 h-9 rounded-lg border border-slate-300 bg-white px-3.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    Keluar Akun
                  </button>
                )}
          </div>
        </section>

        {!isDemo && !isAppOwner && (
          <section className="lg:col-span-12 rounded-xl border border-slate-200 bg-white p-5 space-y-4">
            <div className="flex items-start gap-3 border-b border-slate-100 pb-3">
              <div className="rounded-lg bg-teal-50 p-2 text-teal-700 shrink-0">
                <Share2 className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <h3 className="text-base font-bold text-slate-900">
                  Tautan &amp; QR Buka Aplikasi
                </h3>
                <p className="text-xs text-slate-500 leading-relaxed">
                  Kirim tautan atau pindai QR ini untuk membuka dan memasang SiKecil di perangkat Anda atau keluarga lain
                </p>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center gap-4">
              {appQr && (
                <button
                  type="button"
                  onClick={() => setQrLightboxOpen(true)}
                  className="cursor-zoom-in shrink-0 self-start"
                  title="Klik untuk memperbesar QR Code"
                >
                  <img
                    src={appQr}
                    alt="QR Code SiKecil"
                    className="h-28 w-28 rounded-lg border border-slate-200 p-1 bg-white"
                  />
                </button>
              )}
              <div className="min-w-0 flex-1 w-full space-y-2.5">
                <div className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs font-mono text-slate-700 break-all">
                  {appUrl}
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={handleCopyAppUrl}
                    className="inline-flex items-center gap-1.5 h-9 rounded-lg border border-teal-700 bg-white px-3.5 text-xs font-semibold text-teal-800 hover:bg-teal-50 whitespace-nowrap cursor-pointer"
                  >
                    {copiedAppLink ? (
                      <Check className="w-3.5 h-3.5 text-emerald-700" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    {copiedAppLink ? 'Tersalin' : 'Salin Link'}
                  </button>
                  <button
                    type="button"
                    onClick={handleShareApp}
                    className="inline-flex items-center gap-1.5 h-9 rounded-lg bg-teal-700 px-3.5 text-xs font-semibold text-white hover:bg-teal-800 whitespace-nowrap cursor-pointer"
                  >
                    <Share2 className="w-3.5 h-3.5" />
                    Bagikan
                  </button>
                </div>
              </div>
            </div>
          </section>
        )}
      </div>

      {/* Pop-up Form Modal: Undang Keluarga */}
      {inviteModalOpen && isAppOwner && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="invite-modal-title"
          onClick={() => setInviteModalOpen(false)}
        >
          <div
            className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-5 shadow-xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3">
              <div>
                <h3
                  id="invite-modal-title"
                  className="text-base font-bold text-slate-900"
                >
                  Undang Orang / Keluarga Baru
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Email yang diundang mendapat ruang kerja anak mereka sendiri saat login Google
                </p>
              </div>
              <button
                type="button"
                onClick={() => setInviteModalOpen(false)}
                aria-label="Tutup form undangan"
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleAddAppInvite} className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Email Google Keluarga *
                </label>
                <input
                  type="email"
                  required
                  placeholder="contoh: keluarga.budi@gmail.com"
                  value={inviteEmail}
                  onChange={(e) => setInviteEmail(e.target.value)}
                  className="w-full h-9 rounded-lg border border-slate-300 px-3 text-sm focus:border-teal-600 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Catatan (Opsional)
                </label>
                <input
                  type="text"
                  maxLength={120}
                  placeholder="misal: Keluarga Budi"
                  value={inviteNote}
                  onChange={(e) => setInviteNote(e.target.value)}
                  className="w-full h-9 rounded-lg border border-slate-300 px-3 text-sm focus:border-teal-600 focus:outline-none"
                />
              </div>

              <div className="flex items-center justify-end gap-2 border-t border-slate-100 pt-3">
                <button
                  type="button"
                  onClick={() => setInviteModalOpen(false)}
                  className="h-9 rounded-lg border border-slate-300 bg-white px-4 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={savingInvite || !inviteEmail.trim()}
                  className="inline-flex items-center gap-1.5 h-9 rounded-lg bg-teal-700 px-4 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-50 cursor-pointer"
                >
                  <UserPlus className="w-4 h-4" />
                  {savingInvite ? 'Menyimpan...' : 'Kirim Undangan'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteInviteTarget)}
        title="Hapus Undangan Keluarga?"
        message={
          deleteInviteTarget
            ? `Email ${deleteInviteTarget.email} akan dihapus dari daftar undangan aplikasi SiKecil.`
            : ''
        }
        confirmLabel="Ya, Hapus"
        loading={deletingInvite}
        onConfirm={handleConfirmDeleteInvite}
        onCancel={() => setDeleteInviteTarget(null)}
      />

      <ConfirmDialog
        open={confirmDeleteDummyOpen}
        title="Hapus Seluruh Data Dummy?"
        message="Kedua profil contoh (Rafka Pratama & Nayla Putri) beserta semua log pertumbuhan, KPSP, dan 35 catatan suhunya akan dihapus bersih."
        confirmLabel="Ya, Hapus Data Dummy"
        loading={dummyLoading}
        onConfirm={handleConfirmDeleteDummy}
        onCancel={() => setConfirmDeleteDummyOpen(false)}
      />

      <ImageLightbox
        src={qrLightboxOpen ? appQr : null}
        caption="QR Code Akses Aplikasi SiKecil"
        onClose={() => setQrLightboxOpen(false)}
      />
    </div>
  );
};
