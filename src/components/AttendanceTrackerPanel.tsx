/**
 * Attendance Tracker Panel
 * ---------------------------------------------------------------------------
 * Wires src/lib/attendance.ts into the productivity workspace. Tracks
 * attended/absent sessions per subject, the live attendance percentage, and
 * how many absences remain before the student drops below the required
 * threshold (الحرمان). Data is stored per signed-in user in Firestore
 * (users/{uid}/attendance) and syncs in real time. Guests are told honestly
 * that sign-in is required - no fake local data.
 */
import React, { useEffect, useState } from 'react';
import { L } from '../lib/translations';
import { CalendarCheck, Plus, Trash2, AlertTriangle } from 'lucide-react';
import { onAuthStateChanged } from 'firebase/auth';
import { auth } from '../lib/firebase';
import {
  subscribeToAttendance,
  saveSubject,
  deleteSubject,
  attendancePct,
  absencesRemaining,
  isDeprived,
} from '../lib/attendance';
import type { AttendanceSubject } from '../types';

interface AttendanceTrackerPanelProps {
  isArabic: boolean;
  isDarkMode: boolean;
}

export const AttendanceTrackerPanel: React.FC<AttendanceTrackerPanelProps> = ({
  isArabic,
  isDarkMode,
}) => {
  const [uid, setUid] = useState<string | null>(auth.currentUser?.uid ?? null);
  const [subjects, setSubjects] = useState<AttendanceSubject[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [newName, setNewName] = useState('');
  const [newThreshold, setNewThreshold] = useState('75');
  const [newTotal, setNewTotal] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const unsubAuth = onAuthStateChanged(auth, (user) => setUid(user?.uid ?? null));
    return () => unsubAuth();
  }, []);

  useEffect(() => {
    if (!uid) {
      setSubjects([]);
      return;
    }
    const unsub = subscribeToAttendance(
      uid,
      (rows) => {
        setSubjects(rows);
        setLoadError(null);
      },
      () =>
        setLoadError(
          isArabic
            ? 'تعذر تحميل بيانات الحضور. تحقق من اتصالك وحاول مجدداً.'
            : L('Could not load attendance data. Check your connection and try again.')
        )
    );
    return () => unsub();
  }, [uid, isArabic]);

  const cardCls = isDarkMode ? 'bg-[#1A1A1F] border-[#232327]' : 'bg-white border-[#232327]';
  const textCls = isDarkMode ? 'text-[#F4F1EA]' : 'text-[#08080A]';
  const subCls = isDarkMode ? 'text-[#A7A7AD]' : 'text-[#6E6E75]';

  const addSubject = async () => {
    if (!uid || !newName.trim()) return;
    const threshold = Math.min(100, Math.max(1, Number(newThreshold) || 75));
    const totalPlanned = Math.max(0, Number(newTotal) || 0);
    setBusy(true);
    try {
      await saveSubject(uid, {
        id: `subj_${Date.now()}`,
        name: newName.trim(),
        attended: 0,
        absent: 0,
        totalPlanned,
        threshold,
        createdAt: new Date().toISOString(),
      });
      setNewName('');
      setNewTotal('');
    } finally {
      setBusy(false);
    }
  };

  const mark = async (s: AttendanceSubject, kind: 'attended' | 'absent') => {
    if (!uid) return;
    await saveSubject(uid, { ...s, [kind]: s[kind] + 1 });
  };

  if (!uid) {
    return (
      <div className={`p-6 rounded-[16px] border ${cardCls}`} data-testid="attendance-signin-note">
        <div className="flex items-center gap-2 mb-2">
          <CalendarCheck className="w-5 h-5 text-[#E4C766]" aria-hidden="true" />
          <h3 className={`text-sm font-black ${textCls}`}>
            {isArabic ? 'متتبع الحضور والغياب' : L('Attendance tracker')}
          </h3>
        </div>
        <p className={`text-xs leading-relaxed ${subCls}`}>
          {isArabic
            ? 'سجّل دخولك أولاً حتى نحفظ سجل حضورك بأمان في حسابك ويتزامن على كل أجهزتك. وضع الضيف لا يحتفظ ببيانات الحضور.'
            : L('Sign in first so we can safely store your attendance record in your account and sync it across your devices. Guest mode does not keep attendance data.')}
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4" data-testid="attendance-tracker">
      {/* Add subject */}
      <div className={`p-5 rounded-[16px] border space-y-3 ${cardCls}`}>
        <div className="flex items-center gap-2">
          <Plus className="w-5 h-5 text-[#E4C766]" aria-hidden="true" />
          <h3 className={`text-sm font-black ${textCls}`}>
            {isArabic ? 'إضافة مادة' : L('Add a subject')}
          </h3>
        </div>
        <div className="grid sm:grid-cols-3 gap-2">
          <input
            type="text"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            dir="auto"
            aria-label={isArabic ? 'اسم المادة' : L('Subject name')}
            placeholder={isArabic ? 'اسم المادة (مثال: فيزياء)' : L('Subject name (e.g., Physics)')}
            className={`p-3 rounded-[16px] border text-xs ${
              isDarkMode ? 'bg-[#0C0C0F] border-[#232327] text-[#F4F1EA] placeholder:text-[#A7A7AD]' : 'bg-[#F4F1EA] border-[#232327] text-[#08080A] placeholder:text-[#A7A7AD]'
            }`}
          />
          <input
            type="number"
            value={newThreshold}
            onChange={(e) => setNewThreshold(e.target.value)}
            min={1}
            max={100}
            aria-label={isArabic ? 'نسبة الحضور المطلوبة' : L('Required attendance percent')}
            placeholder={isArabic ? 'النسبة المطلوبة % (افتراضي 75)' : L('Required % (default 75)')}
            className={`p-3 rounded-[16px] border text-xs ${
              isDarkMode ? 'bg-[#0C0C0F] border-[#232327] text-[#F4F1EA] placeholder:text-[#A7A7AD]' : 'bg-[#F4F1EA] border-[#232327] text-[#08080A] placeholder:text-[#A7A7AD]'
            }`}
          />
          <input
            type="number"
            value={newTotal}
            onChange={(e) => setNewTotal(e.target.value)}
            min={0}
            aria-label={isArabic ? 'إجمالي المحاضرات المخططة' : L('Total planned sessions')}
            placeholder={isArabic ? 'إجمالي المحاضرات (اختياري)' : L('Total sessions (optional)')}
            className={`p-3 rounded-[16px] border text-xs ${
              isDarkMode ? 'bg-[#0C0C0F] border-[#232327] text-[#F4F1EA] placeholder:text-[#A7A7AD]' : 'bg-[#F4F1EA] border-[#232327] text-[#08080A] placeholder:text-[#A7A7AD]'
            }`}
          />
        </div>
        <button
          type="button"
          onClick={addSubject}
          disabled={busy || !newName.trim()}
          className="px-4 py-2.5 rounded-[12px] bg-[#C9A227] hover:bg-[#B08F1F] disabled:opacity-50 text-white text-xs font-bold transition-colors cursor-pointer"
        >
          {isArabic ? 'أضف المادة' : L('Add subject')}
        </button>
      </div>

      {loadError && (
        <p className="text-xs text-[#E58F99]" role="alert">
          {loadError}
        </p>
      )}

      {/* Subject list */}
      {subjects.length === 0 && !loadError ? (
        <p className={`text-xs ${subCls}`}>
          {isArabic ? 'لا توجد مواد بعد - أضف أول مادة بالأعلى.' : L('No subjects yet - add your first one above.')}
        </p>
      ) : (
        subjects.map((s) => {
          const pct = attendancePct(s);
          // attendancePct() answers 100 when nothing has been held yet. Printing
          // "100%" on a brand new subject reads as a perfect record the student
          // does not have, so a subject with no sessions says so instead.
          const hasSessions = s.attended + s.absent > 0;
          const remaining = absencesRemaining(s);
          const deprived = isDeprived(s);
          return (
            <div key={s.id} className={`p-5 rounded-[16px] border space-y-3 ${cardCls}`}>
              <div className="flex items-center justify-between gap-2">
                <h4 className={`text-sm font-black ${textCls}`} dir="auto">
                  {s.name}
                </h4>
                <button
                  type="button"
                  onClick={() => uid && deleteSubject(uid, s.id)}
                  aria-label={isArabic ? `حذف مادة ${s.name}` : `Delete subject ${s.name}`}
                  className={`p-1.5 rounded-[12px] transition-colors cursor-pointer ${isDarkMode ? 'text-[#A7A7AD] hover:text-[#E58F99]' : 'text-[#A7A7AD] hover:text-[#E58F99]'}`}
                >
                  <Trash2 className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>

              <div className="flex items-center gap-3">
                <div className="flex-1 h-2.5 rounded-full bg-[#1A1A1F] overflow-hidden">
                  <div
                    className={`h-full transition-all ${!hasSessions ? 'bg-[#6E6E75]' : pct >= s.threshold ? 'bg-[#C9A227]' : 'bg-[#C43D4D]'}`}
                    style={{ width: `${hasSessions ? pct : 0}%` }}
                    role="progressbar"
                    aria-valuenow={hasSessions ? pct : 0}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-label={
                      hasSessions
                        ? (isArabic ? `نسبة الحضور ${pct}%` : `Attendance ${pct}%`)
                        : (isArabic ? 'نسبة الحضور: لا توجد جلسات بعد' : 'Attendance: no sessions yet')
                    }
                  />
                </div>
                <span className={`text-xs font-black shrink-0 ${!hasSessions ? subCls : pct >= s.threshold ? 'text-[#E4C766]' : 'text-[#E58F99]'}`}>
                  {hasSessions ? `${pct}%` : (isArabic ? 'لا جلسات بعد' : 'No sessions yet')}
                </span>
              </div>

              <div className={`flex flex-wrap gap-x-4 gap-y-1 text-[11px] font-bold ${subCls}`}>
                <span>
                  {isArabic ? `حضرت: ${s.attended}` : `Attended: ${s.attended}`}
                </span>
                <span>
                  {isArabic ? `غبت: ${s.absent}` : `Absent: ${s.absent}`}
                </span>
                <span>
                  {isArabic ? `المطلوب: ${s.threshold}%` : `Required: ${s.threshold}%`}
                </span>
                {remaining !== null && (
                  <span>
                    {isArabic
                      ? remaining > 0
                        ? `يمكنك الغياب ${remaining} مرة أخرى`
                        : 'لم يتبقَ أي غياب مسموح'
                      : remaining > 0
                        ? `${remaining} more absence${remaining > 1 ? 's' : ''} allowed`
                        : 'No absences left'}
                  </span>
                )}
              </div>

              {deprived && (
                <p className="text-[11px] font-bold text-[#E58F99] flex items-center gap-1.5" role="alert">
                  <AlertTriangle className="w-3.5 h-3.5" aria-hidden="true" />
                  {isArabic
                    ? 'تجاوزت حد الغياب المسموح لهذه المادة (الحرمان). راجع إدارة الكلية.'
                    : L('You exceeded the allowed absences for this subject. Contact your faculty office.')}
                </p>
              )}

              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => mark(s, 'attended')}
                  className="px-4 py-2 rounded-[12px] bg-[#C9A227] hover:bg-[#C9A227] text-white text-xs font-bold transition-colors cursor-pointer"
                >
                  {isArabic ? '✓ حضرت اليوم' : L('✓ Attended today')}
                </button>
                <button
                  type="button"
                  onClick={() => mark(s, 'absent')}
                  className="px-4 py-2 rounded-[12px] bg-[#C43D4D] hover:bg-[#C43D4D] text-white text-xs font-bold transition-colors cursor-pointer"
                >
                  {isArabic ? '✗ غبت اليوم' : L('✗ Absent today')}
                </button>
              </div>
            </div>
          );
        })
      )}
    </div>
  );
};

export default AttendanceTrackerPanel;
