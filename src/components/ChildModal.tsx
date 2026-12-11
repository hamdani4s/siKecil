import React, { useEffect, useState } from 'react';
import { addDoc, collection, doc, serverTimestamp, updateDoc } from 'firebase/firestore';
import { X } from 'lucide-react';
import { useBodyScrollLock } from '../hooks/useBodyScrollLock';
import { auth, db, handleFirestoreError, OperationType } from '../lib/firebase';
import type { BloodType, ChildProfile, Gender } from '../types/kia';

interface ChildModalProps {
  isOpen: boolean;
  editingChild?: ChildProfile | null;
  onClose: () => void;
  onCreated: (childId: string) => void;
  demoCallbacks?: {
    onSaveChild: (data: {
      id?: string;
      full_name: string;
      birth_date: string;
      gender: Gender;
      blood_type: BloodType;
      allergies: string[];
    }) => string;
  };
}

export const ChildModal: React.FC<ChildModalProps> = ({
  isOpen,
  editingChild,
  onClose,
  onCreated,
  demoCallbacks,
}) => {
  const [fullName, setFullName] = useState('');
  const [birthDate, setBirthDate] = useState('');
  const [gender, setGender] = useState<Gender>('L');
  const [bloodType, setBloodType] = useState<BloodType>('Belum diketahui');
  const [allergiesText, setAllergiesText] = useState('');
  const [saving, setSaving] = useState(false);

  useBodyScrollLock(isOpen);

  useEffect(() => {
    if (!isOpen) return;
    if (editingChild) {
      setFullName(editingChild.full_name || '');
      setBirthDate(editingChild.birth_date || '');
      setGender(editingChild.gender || 'L');
      setBloodType(editingChild.blood_type || 'Belum diketahui');
      setAllergiesText((editingChild.allergies || []).join(', '));
    } else {
      setFullName('');
      setBirthDate('');
      setGender('L');
      setBloodType('Belum diketahui');
      setAllergiesText('');
    }
  }, [isOpen, editingChild]);

  if (!isOpen) return null;

  const isEditing = Boolean(editingChild);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fullName.trim() || !birthDate) return;

    const allergies = allergiesText
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 20);

    if (demoCallbacks) {
      const savedId = demoCallbacks.onSaveChild({
        id: editingChild?.id,
        full_name: fullName.trim().slice(0, 120),
        birth_date: birthDate,
        gender,
        blood_type: bloodType,
        allergies,
      });
      if (!editingChild) {
        onCreated(savedId);
      }
      onClose();
      return;
    }

    const uid = auth.currentUser?.uid;
    if (!uid) return;

    setSaving(true);
    try {
      if (editingChild) {
        const childPath = `children/${editingChild.id}`;
        try {
          await updateDoc(doc(db, 'children', editingChild.id), {
            full_name: fullName.trim().slice(0, 120),
            birth_date: birthDate,
            gender,
            blood_type: bloodType,
            allergies,
            updated_at: serverTimestamp(),
          });
          onClose();
        } catch (err) {
          handleFirestoreError(err, OperationType.UPDATE, childPath);
        }
      } else {
        const ref = await addDoc(collection(db, 'children'), {
          parent_id: uid,
          shared_emails: [],
          full_name: fullName.trim().slice(0, 120),
          birth_date: birthDate,
          gender,
          blood_type: bloodType,
          allergies,
          immunization_notes: [],
          created_at: serverTimestamp(),
          updated_at: serverTimestamp(),
        });
        setFullName('');
        setBirthDate('');
        setAllergiesText('');
        onCreated(ref.id);
        onClose();
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'children');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-3 sm:p-4 overflow-hidden">
      <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-5 sm:p-6 shadow-xl max-h-[90dvh] overflow-y-auto overscroll-contain">
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <h3 className="text-lg font-bold text-slate-900">
            {isEditing ? 'Edit Informasi Anak (Buku KIA)' : 'Tambah Profil Anak (Buku KIA)'}
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 cursor-pointer"
            aria-label="Tutup form profil anak"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Nama Lengkap Anak
            </label>
            <input
              type="text"
              required
              maxLength={120}
              placeholder="misal: Arkananta Pratama"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-teal-600 focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Tanggal Lahir
              </label>
              <input
                type="date"
                required
                max={new Date().toISOString().slice(0, 10)}
                value={birthDate}
                onChange={(e) => setBirthDate(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono focus:border-teal-600 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Jenis Kelamin
              </label>
              <select
                value={gender}
                onChange={(e) => setGender(e.target.value as Gender)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-teal-600 focus:outline-none"
              >
                <option value="L">Laki-laki (L)</option>
                <option value="P">Perempuan (P)</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Golongan Darah
              </label>
              <select
                value={bloodType}
                onChange={(e) => setBloodType(e.target.value as BloodType)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-teal-600 focus:outline-none"
              >
                <option value="Belum diketahui">Belum diketahui</option>
                <option value="A">A</option>
                <option value="B">B</option>
                <option value="AB">AB</option>
                <option value="O">O</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Alergi (pisahkan koma)
              </label>
              <input
                type="text"
                placeholder="misal: Susu sapi, Udang"
                value={allergiesText}
                onChange={(e) => setAllergiesText(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-teal-600 focus:outline-none"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-teal-700 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-50 cursor-pointer"
            >
              {saving
                ? 'Menyimpan...'
                : isEditing
                ? 'Simpan Perubahan'
                : 'Simpan Profil'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
