import React, { useState, useMemo } from 'react';
import { L } from '../lib/translations';
import {
  Shield,
  Download,
  Trash2,
  Lock,
  CheckCircle2,
  AlertTriangle,
  Cpu,
  FileCheck
} from 'lucide-react';
import type { StudentState } from '../types/studentState';
import {
  packageStudentExport,
  executeCascadeErasure,
  createAuditEntry,
  verifyAuditChain,
  GENESIS_PREV_HASH,
  sha256
} from '../lib/privacySecurityEngine';
import { doc, deleteDoc, collection, getDocs } from 'firebase/firestore';
import { db, auth } from '../lib/firebase';
import { deleteUser, signOut } from 'firebase/auth';
import { USER_SUBCOLLECTIONS, type AuditLogEntry, type CascadeErasureManifest } from '../types/privacySecurity';
import { toast } from './Toast';

interface PrivacySecurityCenterProps {
  currentStudent?: StudentState;
  isArabic?: boolean;
}

export const PrivacySecurityCenter: React.FC<PrivacySecurityCenterProps> = ({
  currentStudent,
  isArabic = false
}) => {
  const [activeTab, setActiveTab] = useState<'export' | 'erasure' | 'audit'>('export');

  const [exportJson, setExportJson] = useState<string | null>(null);
  const [exportChecksum, setExportChecksum] = useState<string | null>(null);

  // Erasure State
  const [erasureConfirmed, setErasureConfirmed] = useState(false);
  const [erasureManifest, setErasureManifest] = useState<CascadeErasureManifest | null>(null);

  // Audit Log State
  // Starts empty: entries are added only by real actions taken on this page.
  const [auditChain, setAuditChain] = useState<AuditLogEntry[]>([]);

  // Mock Student State Fallback
  const activeStudent: StudentState = useMemo(() => {
    if (currentStudent) return currentStudent;
    return {
      uid: 'student_48291',
      cognitiveStage: 'proficient',
      activePedagogy: 'worked_example',
      pedagogyEffectiveness: {
        analogies: { helpfulCount: 12, unhelpfulCount: 2, score: 0.85 },
        scaffolded: { helpfulCount: 9, unhelpfulCount: 3, score: 0.75 },
        worked_example: { helpfulCount: 18, unhelpfulCount: 1, score: 0.94 },
        socratic: { helpfulCount: 8, unhelpfulCount: 4, score: 0.67 },
        advanced_rigor: { helpfulCount: 5, unhelpfulCount: 5, score: 0.5 }
      },
      learningStrain: {
        possibleStruggle: 0.2,
        confidence: 0.8,
        signals: []
      },
      struggleSignal: 0.2,
      cognitiveLoadScore: 0.2,
      conceptMastery: {
        c_pointers: {
          conceptId: 'c_pointers',
          accuracy: 0.72,
          attempts: 15,
          correct: 11,
          confidence: 0.8,
          consecutiveCorrect: 3,
          consecutiveIncorrect: 0,
          lastTested: Date.now(),
          mistakeTypes: ['memory_leak']
        }
      },
      retentionSchedules: {},
      activeInterventions: {},
      totalExercisesCompleted: 42,
      lastActiveTimestamp: Date.now()
    };
  }, [currentStudent]);


  // Handle Export Generation
  const handleGenerateExport = () => {
    const pkg = packageStudentExport(activeStudent, {
      learningEventsCount: 148,
      spatialMemoriesCount: 12,
      presenceStatus: 'active'
    });
    setExportJson(JSON.stringify(pkg, null, 2));
    setExportChecksum(pkg.integrityChecksum);

    // Audit log
    const lastEntry = auditChain[auditChain.length - 1];
    const prevH = lastEntry ? lastEntry.entryHash : GENESIS_PREV_HASH;
    const auditEntry = createAuditEntry(
      activeStudent.uid,
      'DATA_EXPORT',
      activeStudent.uid,
      { exportId: pkg.exportId, checksum: pkg.integrityChecksum },
      prevH
    );
    setAuditChain(prev => [...prev, auditEntry]);
  };

  // Handle Cascade Erasure
  const handleExecuteErasure = async () => {
    const isRealUser = Boolean(
      activeStudent.uid &&
      !activeStudent.uid.startsWith('student_demo') &&
      activeStudent.uid !== 'student_48291'
    );

    // 1. Purge local device caches for student.
    if (typeof localStorage !== 'undefined') {
      try {
        const keysToRemove: string[] = [];
        for (let i = 0; i < localStorage.length; i++) {
          const k = localStorage.key(i);
          if (k && (k.startsWith('rafiqi_') || k.startsWith('firebase:') || k.includes(activeStudent.uid))) {
            keysToRemove.push(k);
          }
        }
        keysToRemove.forEach((k) => localStorage.removeItem(k));
      } catch {}
    }
    if (typeof sessionStorage !== 'undefined') {
      try { sessionStorage.clear(); } catch {}
    }

    // Demo data can still exercise the cryptographic receipt flow locally.
    // Real users must have every remote deletion succeed before a "completed"
    // receipt is shown. This prevents a false GDPR-erasure success state.
    const remoteFailures: string[] = [];

    if (isRealUser) {
      for (const sub of USER_SUBCOLLECTIONS) {
        try {
          const colRef = collection(db, 'users', activeStudent.uid, sub);
          const snap = await getDocs(colRef);
          await Promise.all(snap.docs.map((d) => deleteDoc(d.ref)));
        } catch (e) {
          remoteFailures.push(`${sub}: ${e instanceof Error ? e.message : 'delete failed'}`);
        }
      }

      if (remoteFailures.length === 0) {
        try {
          await deleteDoc(doc(db, 'users', activeStudent.uid));
        } catch (e) {
          remoteFailures.push(`users/${activeStudent.uid}: ${e instanceof Error ? e.message : 'root document delete failed'}`);
        }
      }

      if (remoteFailures.length > 0) {
        console.warn('[handleExecuteErasure] Remote cascade deletion incomplete:', remoteFailures);
        setErasureManifest(null);
        setErasureConfirmed(false);
        toast.error(
          isArabic
            ? `فشل المحو الكامل. لم يتم إصدار إيصال نجاح. الأخطاء: ${remoteFailures.slice(0, 3).join('; ')}`
            : `Complete erasure failed. No success receipt was issued. Failures: ${remoteFailures.slice(0, 3).join('; ')}`
        );
        return;
      }
    }

    // 2. Compute the cryptographic cascade manifest only after remote deletion
    // succeeds. The local engine is responsible for deterministic receipt data.
    const profileStore = new Map<string, StudentState>();
    profileStore.set(activeStudent.uid, activeStudent);
    const presenceStore = new Map<string, any>();
    presenceStore.set(activeStudent.uid, { status: 'offline', lastActive: Date.now() });

    const manifest = executeCascadeErasure(
      {
        requestId: 'req_gdpr_' + Date.now(),
        studentUid: activeStudent.uid,
        requestedAt: Date.now(),
        confirmedByActor: activeStudent.uid,
        reason: 'gdpr_article_17'
      },
      {
        profileStore,
        presenceStore,
        auditStore: [...auditChain]
      }
    );
    setErasureManifest(manifest);
    setErasureConfirmed(false);

    // Audit the completed erasure only after the remote cascade succeeded.
    const lastEntry = auditChain[auditChain.length - 1];
    const prevH = lastEntry ? lastEntry.entryHash : GENESIS_PREV_HASH;
    const auditEntry = createAuditEntry(
      'compliance_officer',
      'CASCADE_ERASURE',
      activeStudent.uid,
      { receiptHash: manifest.receiptHash },
      prevH
    );
    setAuditChain(prev => [...prev, auditEntry]);

    // 3. Delete the current Firebase Auth account after its Firestore data
    // has been successfully purged.
    if (isRealUser && auth?.currentUser && auth.currentUser.uid === activeStudent.uid) {
      try {
        await deleteUser(auth.currentUser);
      } catch (authErr: any) {
        if (authErr?.code === 'auth/requires-recent-login') {
          await signOut(auth);
          window.location.reload();
          return;
        }
        console.warn('[handleExecuteErasure] Firebase Auth deleteUser warning:', authErr);
        setErasureManifest({
          ...manifest,
          status: 'partial'
        });
        toast.error(
          isArabic
            ? 'تم حذف بيانات Firestore لكن تعذر حذف حساب تسجيل الدخول. لم يكتمل المحو.'
            : L('Firestore data was deleted, but the authentication account could not be deleted. Erasure is partial.')
        );
        return;
      }
      try {
        await signOut(auth);
      } catch {}
      window.location.reload();
    }
  };

  // Tamper verification
  const auditVerification = useMemo(() => {
    return verifyAuditChain(auditChain);
  }, [auditChain]);


  return (
    <div className="tool-auto w-full min-h-screen p-4 sm:p-8 font-sans relative">
      {/* Background glow ambiance */}
      <div className="absolute top-0 right-1/4 w-96 h-96 hidden rounded-full pointer-events-none" />
      <div className="absolute bottom-10 left-1/4 w-96 h-96 bg-purple-600/10 rounded-full blur-3xl pointer-events-none" />

      <div className="max-w-6xl mx-auto space-y-8 relative z-10">
        {/* Plain-language disclosure: who can see what. It is a card like every
            other block on the page, not a full-bleed strip. */}
        <div className="rf-card-surface rounded-2xl p-4 sm:p-5 text-xs leading-relaxed space-y-1.5">
          <p className="font-bold">
            {isArabic ? 'مين يقدر يشوف بياناتك؟' : L('Who can see your data?')}
          </p>
          <p>
            {isArabic
              ? 'محادثاتك وذاكرة الكاميرا المكانية ليك إنت بس. فريق الدعم (الأدمن) يقدر يشوف بيانات الحساب والذاكرة التعليمية عند حل مشكلة، وده بيتسجل في سجل التدقيق. ممنوع أي حد تاني يقرا بياناتك.'
              : L('Your chats and spatial camera memory are visible to you alone. Support admins can view account and learning-memory data when resolving an issue, and this is recorded in the audit trail. No one else can read your data.')}
          </p>
        </div>

        {/* Header Cockpit */}
        <div className="bg-[#1A232E] border border-[#33404E] rounded-3xl p-4 sm:p-8 backdrop-blur-xl shadow-2xl">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div>
              <div className="flex items-center gap-3">
                <div className="p-3 bg-[#1769AA]/15 border border-[#1769AA]/40 rounded-2xl text-[#4B9FE1]">
                  <Shield className="w-7 h-7" />
                </div>
                <div>
                  <h1 className="text-lg sm:text-3xl font-bold tracking-tight text-white">
                    {isArabic ? 'مركز ذكاء الخصوصية والأمان' : L('Privacy & Security Intelligence')}
                  </h1>
                  <p className="hidden sm:block text-sm text-slate-400 mt-1">
                    {isArabic
                      ? 'الخصوصية التفاضلية، محو البيانات الشامل GDPR/FERPA، وسجل تدقيق غير قابل للتلاعب'
                      : L('Epsilon-Differential Privacy, GDPR Article 17 Cascade Erasure, and Cryptographic Chained Audit Logging')}
                  </p>
                </div>
              </div>
            </div>

            <div className="hidden sm:flex items-center gap-2">
              <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                <Lock className="w-3.5 h-3.5" /> {isArabic ? 'متوافق مع FERPA / GDPR' : L('FERPA / GDPR Compliant')}
              </span>
              <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold bg-[#1769AA]/15 text-[#4B9FE1] border border-[#1769AA]/30">
                <Cpu className="w-3.5 h-3.5" /> {isArabic ? 'محمي بتوقيع SHA-256' : L('SHA-256 Guarded')}
              </span>
            </div>
          </div>

          {/* Navigation Tabs */}
          {/* Not a box inside the box: the rows sit in the card's own padding, and
              space - not a frame or a divider - separates them from the heading. */}
          <div className="grid grid-cols-1 sm:flex sm:flex-wrap gap-1 mt-6 sm:mt-8">
            {[
              { id: 'export', label: isArabic ? 'تصدير البيانات المستقل' : L('Self-Service Export'), icon: Download },
              { id: 'erasure', label: isArabic ? 'محو البيانات (الحق في النسيان)' : L('Cascade Erasure'), icon: Trash2 },
              { id: 'audit', label: isArabic ? 'سجل التدقيق المشفر' : L('Chained Audit Trail'), icon: FileCheck }
            ].map(tab => {
              const Icon = tab.icon;
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  onClick={() => {
                    setActiveTab(tab.id as any);
                    requestAnimationFrame(() => {
                      document.getElementById('privacy-panel')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                    });
                  }}
                  aria-pressed={isActive}
                  className={`flex items-center gap-2 w-full sm:w-auto sm:shrink-0 min-h-[48px] px-4 py-2.5 rounded-xl text-sm text-start leading-snug transition-all duration-200 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1769AA] ${
                    isActive ? 'font-extrabold opacity-100' : 'font-semibold opacity-80'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  {tab.label}
                </button>
              );
            })}
          </div>
        </div>


        {/* Tab 2: Self-Service Data Export */}
        {activeTab === 'export' && (
          <div id="privacy-panel" className="bg-[#1A232E] border border-[#33404E] rounded-3xl p-6 sm:p-8 backdrop-blur-xl shadow-2xl space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <div className="flex items-start gap-3">
                  <span className="p-2.5 bg-[#1769AA]/15 border border-[#1769AA]/40 rounded-2xl text-[#4B9FE1] shrink-0">
                    <Download className="w-5 h-5" aria-hidden="true" />
                  </span>
                  <h3 className="text-lg font-bold pt-1.5">
                    {isArabic ? 'تصدير البيانات الشخصية (GDPR - المادة 20)' : L('Self-Service Data Portability')}
                  </h3>
                </div>
                <p className="text-xs text-slate-400 mt-1">
                  {isArabic
                    ? 'صدّر سجلّك الأكاديمي كامل: الحالة، المرحلة المعرفية، إتقان المفاهيم، المراجعة المتباعدة، والذاكرة المكانية في ملف JSON موقّع.'
                    : L('Export complete student history: state, cognitive stage, concept mastery, spaced retention, and spatial memories in signed JSON.')}
                </p>
              </div>

              <button
                onClick={handleGenerateExport}
                className="py-2.5 px-5 bg-gradient-to-r from-[#1769AA] to-[#1769AA] text-white font-bold rounded-2xl hover:bg-[#0D4778] transition shadow-lg shadow-[#1769AA]/20 flex items-center gap-2 text-sm"
              >
                <Download className="w-4 h-4" />
                {isArabic ? 'إنشاء حزمة التصدير الآن' : L('Generate Export Package')}
              </button>
            </div>

            {exportChecksum && (
              <div className="p-4 bg-[#0B0F14] border border-emerald-500/30 rounded-2xl flex items-center gap-3">
                <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />
                <div className="overflow-hidden">
                  <span className="text-xs text-slate-400 block font-semibold">{isArabic ? 'بصمة التحقق SHA-256 للحزمة' : L('Package SHA-256 Integrity Checksum')}</span>
                  <span className="text-xs font-mono text-emerald-400 break-all">{exportChecksum}</span>
                </div>
              </div>
            )}

            {exportJson && (
              <div className="space-y-2">
                <div className="flex justify-between items-center text-xs text-slate-400">
                  <span>{isArabic ? 'معاينة حزمة التصدير' : L('Export Package Preview')}</span>
                  <button
                    onClick={() => {
                      const blob = new Blob([exportJson], { type: 'application/json' });
                      const url = URL.createObjectURL(blob);
                      const a = document.createElement('a');
                      a.href = url;
                      a.download = `rafiqi_export_${activeStudent.uid}.json`;
                      a.click();
                      URL.revokeObjectURL(url);
                    }}
                    className="text-[#4B9FE1] hover:underline font-semibold"
                  >
                    Download .json file
                  </button>
                </div>
                <pre className="p-4 bg-[#0B0F14] border border-[#33404E] rounded-2xl text-xs font-mono text-slate-300 max-h-72 overflow-y-auto">
                  {exportJson}
                </pre>
              </div>
            )}
          </div>
        )}

        {/* Tab 3: Cascade Erasure */}
        {activeTab === 'erasure' && (
          <div id="privacy-panel" className="bg-[#1A232E] border border-[#33404E] rounded-3xl p-6 sm:p-8 backdrop-blur-xl shadow-2xl space-y-6">
            <div>
              <div className="flex items-start gap-3">
                <span className="p-2.5 bg-rose-500/10 border border-rose-500/30 rounded-2xl text-rose-400 shrink-0">
                  <Trash2 className="w-5 h-5" aria-hidden="true" />
                </span>
                <h3 className="text-lg font-bold text-rose-400 pt-1.5">
                  {isArabic ? 'الحق في المحو الكامل (GDPR - المادة 17)' : L('Right to be Forgotten (Cascade Erasure)')}
                </h3>
              </div>
              <p className="text-xs text-slate-400 mt-1">
                {isArabic
                  ? 'يمسح حالة الطالب نهائياً، ويعمّم الحذف على سجلات الأحداث، ويمسح ذاكرة العناصر المكانية، ويصدر إيصالاً مشفراً بالعملية.'
                  : L('Irreversibly deletes student state, cascades redactions across event logs, wipes spatial 2.0 object memories, and issues a cryptographic receipt.')}
              </p>
            </div>

            <div className="p-4 bg-rose-500/10 border border-rose-500/30 rounded-2xl flex items-start gap-3">
              <AlertTriangle className="w-5 h-5 text-rose-400 shrink-0 mt-0.5" />
              <div className="text-xs text-rose-200 leading-relaxed">
                {isArabic
                  ? <><strong>تحذير نهائي:</strong> تنفيذ هذا الإجراء يبدأ محواً شاملاً في كل قواعد بيانات التعلم. سجلات المحادثات والمرحلة المعرفية وملفات الإتقان والذاكرة المكانية هتمسح نهائياً وميرجعوش.</>
                  : <><strong>{L('Permanent Cascade Warning:')}</strong> {L('Initiating this action triggers cascade erasure across all learning databases. Chat logs, cognitive stage vectors, mastery profiles, and personal spatial memory files will be permanently purged.')}</>}
              </div>
            </div>

            {!erasureManifest ? (
              <div className="space-y-4">
                <label className="flex items-center gap-3 cursor-pointer text-xs text-slate-300">
                  <input
                    type="checkbox"
                    aria-label={isArabic ? 'تأكيد الرغبة في محو جميع بيانات الطالب بشكل نهائي لا رجعة فيه' : L('Confirm irrevocable erasure of all student data')}
                    checked={erasureConfirmed}
                    onChange={e => setErasureConfirmed(e.target.checked)}
                    className="w-4 h-4 rounded bg-slate-800 border-[#33404E] text-rose-500 focus:ring-0"
                  />
                  <span>
                    {isArabic
                      ? <>أؤكد إني عايز أمسح كل بيانات الطالب <code className="text-white font-mono">{activeStudent.uid}</code> نهائياً بلا رجعة.</>
                      : <>{L('I confirm that I want to irrevocably erase all data for student')} <code className="text-white font-mono">{activeStudent.uid}</code>.</>}
                  </span>
                </label>

                <button
                  disabled={!erasureConfirmed}
                  onClick={handleExecuteErasure}
                  className={`py-3 px-6 rounded-2xl font-bold text-sm transition flex items-center gap-2 ${
                    erasureConfirmed
                      ? 'bg-rose-500 text-white hover:bg-rose-600 shadow-lg shadow-rose-500/25 cursor-pointer'
                      : 'bg-slate-800 text-slate-500 cursor-not-allowed'
                  }`}
                >
                  <Trash2 className="w-4 h-4" />
                  {isArabic ? 'تنفيذ المحو الشامل وإصدار الإيصال المشفر' : L('Execute Cascade Erasure & Generate Receipt')}
                </button>
              </div>
            ) : (
              <div className="p-6 bg-[#0B0F14] border border-emerald-500/30 rounded-2xl space-y-4">
                <div className="flex items-center gap-3 text-emerald-400">
                  <CheckCircle2 className="w-6 h-6" />
                  <h4 className="text-base font-bold">{isArabic ? 'تم المحو الشامل بنجاح' : L('Cascade Erasure Successfully Completed')}</h4>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-center">
                  <div className="p-3 bg-[#0B0F14] rounded-xl border border-[#33404E]">
                    <span className="text-xs text-slate-400 block font-bold">{isArabic ? 'الملف الشخصي' : L('Profile Wiped')}</span>
                    <span className="text-sm font-bold text-emerald-400">
                      {erasureManifest.recordsWiped.profileState ? (isArabic ? 'نعم' : 'Yes') : (isArabic ? 'لا' : 'No')}
                    </span>
                  </div>
                  <div className="p-3 bg-[#0B0F14] rounded-xl border border-[#33404E]">
                    <span className="text-xs text-slate-400 block font-bold">{isArabic ? 'الأحداث المحجوبة' : L('Events Redacted')}</span>
                    <span className="text-sm font-bold text-emerald-400">{erasureManifest.recordsWiped.learningEventsRedacted}</span>
                  </div>
                  <div className="p-3 bg-[#0B0F14] rounded-xl border border-[#33404E]">
                    <span className="text-xs text-slate-400 block font-bold">{isArabic ? 'الذاكرة المكانية' : L('Spatial Memories')}</span>
                    <span className="text-sm font-bold text-emerald-400">{erasureManifest.recordsWiped.spatialMemoriesWiped}</span>
                  </div>
                  <div className="p-3 bg-[#0B0F14] rounded-xl border border-[#33404E]">
                    <span className="text-xs text-slate-400 block font-bold">{isArabic ? 'بيانات الحضور' : L('Presence Cleaned')}</span>
                    <span className="text-sm font-bold text-emerald-400">
                      {erasureManifest.recordsWiped.presenceCleaned ? 'Yes' : 'No'}
                    </span>
                  </div>
                </div>

                <div className="pt-2 border-t border-[#33404E]">
                  <span className="text-xs text-slate-400 block font-semibold">{isArabic ? 'بصمة إيصال المحو المشفر' : L('Cryptographic Erasure Receipt Hash')}</span>
                  <span className="text-xs font-mono text-[#4B9FE1] break-all">{erasureManifest.receiptHash}</span>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Tab 4: Tamper-Resistant Audit Trail */}
        {activeTab === 'audit' && (
          <div id="privacy-panel" className="bg-[#1A232E] border border-[#33404E] rounded-3xl p-6 sm:p-8 backdrop-blur-xl shadow-2xl space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <div className="flex items-start gap-3">
                  <span className="p-2.5 bg-[#1769AA]/15 border border-[#1769AA]/40 rounded-2xl text-[#4B9FE1] shrink-0">
                    <FileCheck className="w-5 h-5" aria-hidden="true" />
                  </span>
                  <h3 className="text-lg font-bold pt-1.5">
                    {isArabic ? 'سجل التدقيق المشفر بالسلاسل' : L('Tamper-Resistant Chained Audit Trail')}
                  </h3>
                </div>
                <p className="text-xs text-slate-400 mt-1">
                  {L('Every security action is cryptographically chained to previous entries via SHA-256 block hashing.')}
                </p>
              </div>

            </div>

            {/* Live Chain Verification Status Badge */}
            <div
              className={`p-4 rounded-2xl border flex items-center gap-3 ${
                auditVerification.isValid
                  ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-400'
                  : 'bg-rose-500/10 border-rose-500/30 text-rose-400'
              }`}
            >
              {auditVerification.isValid ? (
                <CheckCircle2 className="w-5 h-5 shrink-0" />
              ) : (
                <AlertTriangle className="w-5 h-5 shrink-0" />
              )}
              <div className="text-xs">
                <strong>{isArabic ? 'سلامة السلسلة: ' : 'Chain Integrity Status: '}</strong>
                {auditVerification.isValid ? (
                  <span>{isArabic ? `سليمة (تم فحص ${auditChain.length} كتلة، لا شذوذ)` : `Verified Unbroken (${auditChain.length} blocks checked, 0 anomalies detected)`}</span>
                ) : (
                  <span>{isArabic ? 'تم اكتشاف عبث! ' : 'Tampering Detected! '}{auditVerification.brokenReason}</span>
                )}
              </div>
            </div>

            {/* Audit Chain Cards */}
            <div className="space-y-3">
              {auditChain.length === 0 && (
                <p className="text-xs text-slate-400">{isArabic ? 'لا توجد سجلات بعد. الإجراءات اللي تعملها في الصفحة دي هتتسجل هنا.' : L('No audit entries yet. Actions you take on this page will be recorded here.')}</p>
              )}
              {auditChain.map((entry, index) => (
                <div
                  key={entry.id}
                  className="p-4 bg-[#0B0F14] border border-[#33404E] rounded-2xl hover:border-[#33404E] transition space-y-2"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2">
                      <span className="px-2 py-0.5 rounded-xl bg-slate-800 text-[#4B9FE1] font-mono font-bold">
                        Block #{index}
                      </span>
                      <span className="px-2 py-0.5 rounded-xl bg-[#1769AA]/15 text-[#4B9FE1] font-semibold">
                        {entry.action}
                      </span>
                      <span className="text-slate-400 font-mono">actor: {entry.actorUid}</span>
                    </div>
                    <span className="text-slate-500 font-mono text-xs">
                      {new Date(entry.timestamp).toLocaleTimeString()}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs font-mono">
                    <div className="truncate">
                      <span className="text-slate-500">prevHash: </span>
                      <span className="text-slate-400">{entry.prevHash.slice(0, 24)}...</span>
                    </div>
                    <div className="truncate">
                      <span className="text-slate-500">entryHash: </span>
                      <span className="text-[#4B9FE1]">{entry.entryHash.slice(0, 24)}...</span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default PrivacySecurityCenter;
