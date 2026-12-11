import React from 'react';
import {
  Baby,
  Camera,
  FileText,
  LineChart,
  Share2,
  Thermometer,
  Users,
  Utensils,
} from 'lucide-react';

interface GuideTabProps {
  onNavigateTab: (
    tab: 'statistics' | 'growth' | 'nutrition' | 'symptoms' | 'settings'
  ) => void;
}

export const GuideTab: React.FC<GuideTabProps> = ({ onNavigateTab }) => {
  const steps = [
    {
      num: '01',
      title: 'Tambah, Pilih & Edit Profil Anak',
      icon: Baby,
      desc: 'Ketuk tombol "+ Anak" di bagian atas layar (atau "+ Tambah" di panel samping desktop) untuk mengisi nama anak, tanggal lahir, jenis kelamin (L/P), golongan darah, dan alergi. Gunakan tombol Edit di samping nama anak untuk memperbarui profil kapan saja.',
      actionLabel: null,
      target: null,
    },
    {
      num: '02',
      title: 'Catat Pengukuran & Arsip Foto Buku KIA',
      icon: Camera,
      desc: 'Buka menu Tumbuh Kembang (sub-tab Kurva), lalu klik "+ Catat Ukuran" untuk memasukkan hasil penimbangan dari rumah maupun Posyandu sesuai tanggal pengukuran lewat form pop-up. Anda juga dapat melampirkan foto halaman Buku KIA pada setiap catatan dan mengetuk titik kurva untuk melihat Z-Score.',
      actionLabel: 'Buka Tumbuh Kembang',
      target: 'growth' as const,
    },
    {
      num: '03',
      title: 'Skrining KPSP, Gizi PMBA & Imunisasi',
      icon: Utensils,
      desc: 'Pilih sub-tab "KPSP" di bagian atas menu Tumbuh Kembang untuk mengisi kuesioner perkembangan anak sesuai kelompok usia. Di menu Gizi & Imunisasi, pantau panduan tekstur/porsi MPASI-ASI, centang jadwal imunisasi Buku KIA, dan catat alergi lewat tombol "+ Tambah Alergi".',
      actionLabel: 'Buka Gizi & Imunisasi',
      target: 'nutrition' as const,
    },
    {
      num: '04',
      title: 'Pantau Suhu, Gejala & Tabel Riwayat',
      icon: Thermometer,
      desc: 'Di menu Suhu & Gejala, buat keluhan lewat "+ Keluhan Baru", lalu catat suhu, dosis obat, napas, BAK/BAB, serta foto kondisi melalui "+ Catat Suhu". Riwayat tersusun dalam tabel (15 baris/halaman) lengkap dengan pencarian, filter, pengurutan, dan pop-up detail saat baris diketuk.',
      actionLabel: 'Buka Suhu & Gejala',
      target: 'symptoms' as const,
    },
    {
      num: '05',
      title: 'Statistik Interaktif, Unduh PNG/PDF & Share WA',
      icon: FileText,
      desc: 'Buka menu Statistik dan ketuk kartu ringkasan di atas untuk melihat grafik penuh atau berpindah menu. Pilih jenis ringkasan dan rentang waktu suhu (1, 3, atau 7 hari terakhir), lihat pratinjau gambar, lalu unduh PDF, Simpan PNG, atau kirim langsung lewat Share WA.',
      actionLabel: 'Buka Statistik',
      target: 'statistics' as const,
    },
    {
      num: '06',
      title: 'Pasang di HP, Bagikan Akses & Pengaturan',
      icon: Users,
      desc: 'Buka menu Pengaturan untuk memasang SiKecil ke layar utama ponsel (Pasang Aplikasi), menyalin tautan atau QR aplikasi, maupun mengundang akun keluarga lewat tombol "Undang Keluarga".',
      actionLabel: 'Buka Pengaturan',
      target: 'settings' as const,
    },
  ];

  return (
    <div className="space-y-5">
      <section className="rounded-xl border border-slate-200 bg-white p-4 sm:p-6">
        <div className="flex items-start justify-between gap-4 border-b border-slate-100 pb-4">
          <div>
            <h2 className="text-lg font-bold text-slate-900">
              Panduan Menggunakan Aplikasi SiKecil
            </h2>
            <p className="mt-1 text-xs sm:text-sm text-slate-600">
              Ikuti panduan singkat berikut sesuai fitur terbaru untuk memantau tumbuh kembang, gizi, catatan suhu &amp; gejala, serta membagikan ringkasan anak.
            </p>
          </div>
          <div className="hidden sm:flex items-center gap-2 text-xs text-teal-800 font-semibold whitespace-nowrap">
            <LineChart className="w-4 h-4" />
            Standar Kemenkes RI / WHO
          </div>
        </div>

        <div className="mt-5 grid grid-cols-1 md:grid-cols-2 gap-4">
          {steps.map((step) => {
            const Icon = step.icon;
            return (
              <div
                key={step.num}
                className="rounded-xl border border-slate-200 bg-slate-50/60 p-4 sm:p-5 flex flex-col justify-between space-y-3"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs font-bold text-teal-800">
                      Langkah {step.num}
                    </span>
                    <Icon className="w-4 h-4 text-teal-700" />
                  </div>
                  <h3 className="mt-1.5 text-sm sm:text-base font-bold text-slate-900">
                    {step.title}
                  </h3>
                  <p className="mt-1.5 text-xs text-slate-600 leading-relaxed">
                    {step.desc}
                  </p>
                </div>

                {step.actionLabel && step.target && (
                  <div>
                    <button
                      type="button"
                      onClick={() => onNavigateTab(step.target!)}
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-teal-700 hover:text-teal-900 hover:underline cursor-pointer"
                    >
                      {step.actionLabel} →
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <Share2 className="w-5 h-5 text-teal-700 shrink-0 mt-0.5" />
          <div>
            <h3 className="text-sm font-bold text-slate-900">
              Pasang di Layar Utama &amp; Gunakan Saat Sinyal Lemah
            </h3>
            <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">
              Buka menu Pengaturan lalu ketuk &ldquo;Pasang Aplikasi&rdquo; agar SiKecil tampil layaknya aplikasi ponsel dan tetap menampilkan data tersimpan saat offline.
            </p>
          </div>
        </div>
      </section>
    </div>
  );
};
