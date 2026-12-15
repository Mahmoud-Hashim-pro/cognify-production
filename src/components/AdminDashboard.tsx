import { useState, useEffect, useRef, useMemo } from "react";
import { UserProfile, CognitiveLevel, AccountPath } from "../types";
import { auth, db, handleFirestoreError, OperationType } from "../lib/firebase";
import { sendPasswordResetEmail } from "firebase/auth";
import { collection, onSnapshot, deleteDoc, doc, updateDoc, query, limit, getDocs } from "firebase/firestore";
import { toast } from "./Toast";
import {
  FOUNDER_SUPERADMIN_EMAILS, ADMIN_EMAILS, norm,
  isFounderSuperAdmin, isSuperAdminUser, isPermanentAdmin, isPermanent, isAdminUser,
  canManageAdmins as canManageAdminsFor, canManageSuperAdmin, isSecurityAuditsOwner,
} from "../lib/roles";
import {
  Loader2, Users, Search, Activity, Menu, ShieldAlert, Trash2,
  Crown, UserMinus,
  Accessibility, Eye, User as UserIcon, Copy, Download,
  Building2, X, Sliders, FileJson, BarChart2,
  ArrowLeft, Database, Terminal, Key, Check, AlertCircle
} from "lucide-react";
import { sectionOf } from "../lib/access";
import { frOf, isArabicLocale, isFrenchActive } from "../lib/translations";
import { USER_SUBCOLLECTIONS } from "../types/privacySecurity";
import {
  DatabaseHealthReport,
} from "../lib/databaseHub";
import {
  subscribeHttpMetrics,
  HttpMetricsSnapshot,
} from "../lib/httpTracker";
import {
  listenToSecurityAudits,
  clearSecurityAudits,
  SecurityAuditRecord,
} from "../lib/securityTracker";

import BusinessTenancyView from "./BusinessTenancyView";
import DeveloperApiConsole from "./DeveloperApiConsole";
import SystemResilienceDashboard from "./SystemResilienceDashboard";

// Modular Admin subcomponents
import AdminDatabaseHub from "./admin/AdminDatabaseHub";
import AdminSecurityTab from "./admin/AdminSecurityTab";
import AdminAccessibilityTab from "./admin/AdminAccessibilityTab";
import AdminAnalyticsTab from "./admin/AdminAnalyticsTab";
import AdminUserDetailModal from "./admin/AdminUserDetailModal";
import AdminPasswordResetModal from "./admin/AdminPasswordResetModal";

export {
  getUserPresenceStatus,
  isUserOnlineNow,
  type PresenceStatus,
  type UserPresenceInfo,
} from "../lib/presence";
import { getUserPresenceStatus } from "../lib/presence";

interface AdminDashboardProps {
  profile: UserProfile;
  onMenuClick: () => void;
  onNavigateBack?: () => void;
}

// Visual identity for each enrolment section

/** ISO string of the user's MOST-RECENT activity signal */
function newestActiveIso(u?: UserProfile | null): string | undefined {
  if (!u) return undefined;
  const candidates = [u.lastActiveDate, u.lastQuizDate, ...(u.chatThreads || []).map((t) => t?.updatedAt)]
    .filter(Boolean) as string[];
  if (candidates.length === 0) return undefined;
  return candidates.reduce((a, b) => (new Date(b).getTime() > new Date(a).getTime() ? b : a));
}

const formatDate = (isoString?: string) => {
  if (!isoString) return "Never";
  const d = new Date(isoString);
  return d.toLocaleDateString() + ' ' + d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
};

const sanitizeCsvCell = (val: unknown): string => {
  let str = val === null || val === undefined ? '' : String(val);
  if (/^[=+\-@\t\r]/.test(str)) {
    str = "'" + str;
  }
  return `"${str.replace(/"/g, '""')}"`;
};

export default function AdminDashboard({ profile, onMenuClick, onNavigateBack }: AdminDashboardProps) {
  const isAr = isArabicLocale(profile?.language);
  const t = (en: string, ar: string, fr?: string) => (isAr ? ar : isFrenchActive() ? (fr || frOf(en)) : en);
  const presenceLabel = (p: { label: string; labelAr: string; minutesAgo?: number }) => {
    if (isAr) return p.labelAr;
    if (!isFrenchActive()) return p.label;
    const fixed = frOf(p.label);
    if (fixed !== p.label) return fixed;
    const minutes = p.minutesAgo ?? 0;
    if (minutes < 60) return `il y a ${minutes} min`;
    const hours = Math.floor(minutes / 60);
    return hours < 24 ? `il y a ${hours} h` : `il y a ${Math.floor(hours / 24)} j`;
  };
  const roleLabel = (r?: string) => {
    if (!r) return t('Student', 'طالب');
    const map: Record<string, string> = { Student: 'طالب', Teacher: 'معلم', Parent: 'ولي أمر', Admin: 'مشرف', Organization: 'منظمة' };
    return isAr ? (map[r] || r) : t(r, r);
  };
  const levelLabel = (l?: string) => {
    if (!l) return t('Intermediate', 'متوسط');
    const map: Record<string, string> = { Beginner: 'مبتدئ', Intermediate: 'متوسط', Advanced: 'متقدم' };
    return isAr ? (map[l] || l) : t(l, l);
  };
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [loading, setLoading] = useState(true);
  const [usersError, setUsersError] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState("");
  const [roleFilter, setRoleFilter] = useState<'all' | 'superadmin' | 'normal'>('all');
  const [onlyOnlineFilter, setOnlyOnlineFilter] = useState(false);
  const [passwordModalUser, setPasswordModalUser] = useState<UserProfile | null>(null);
  const [isSendingPasswordReset, setIsSendingPasswordReset] = useState(false);
  const [busyUid, setBusyUid] = useState<string | null>(null);
  const [adminView, setAdminView] = useState<'directory' | 'accessibility' | 'analytics' | 'database' | 'security' | 'tenancy' | 'api' | 'resilience'>('directory');
  const [copiedText, setCopiedText] = useState<string | null>(null);
  const [selectedUserForModal, setSelectedUserForModal] = useState<UserProfile | null>(null);

  // Lightbox
  const [photoLightboxUrl, setPhotoLightboxUrl] = useState<string | null>(null);
  const [photoLightboxUser, setPhotoLightboxUser] = useState<UserProfile | null>(null);
  const [failedAvatarUrls, setFailedAvatarUrls] = useState<Record<string, boolean>>({});
  const [, setPresenceTick] = useState(0);

  // Database Hub Shared State
  const [dbHealth, setDbHealth] = useState<DatabaseHealthReport | null>(null);

  const [httpMetrics, setHttpMetrics] = useState<HttpMetricsSnapshot>({
    sessionRequests: 0,
    todayRequests: 0,
    dateKey: '',
    byCategory: { gemini: 0, telemetry: 0, firebase: 0, internal: 0, external: 0 },
    lastRequest: null,
    avgDurationMs: 0,
  });

  // Security & Inspect Tracker States
  const [securityAudits, setSecurityAudits] = useState<SecurityAuditRecord[]>([]);
  const [activeSecurityAlert, setActiveSecurityAlert] = useState<SecurityAuditRecord | null>(null);
  const [isClearingAudits, setIsClearingAudits] = useState(false);
  const [auditLimit, setAuditLimit] = useState<number>(50);

  const isMountedRef = useRef(true);

  // Follow the app theme (.dark on <html>) so the hub can use the light palette.
  const [isDarkTheme, setIsDarkTheme] = useState(() =>
    typeof document !== 'undefined' && document.documentElement.classList.contains('dark'));
  useEffect(() => {
    const root = document.documentElement;
    const sync = () => setIsDarkTheme(root.classList.contains('dark'));
    sync();
    const mo = new MutationObserver(sync);
    mo.observe(root, { attributes: true, attributeFilter: ['class'] });
    return () => mo.disconnect();
  }, []);

  // Auto-refresh presence calculation every 30 seconds so online indicators stay real-time
  useEffect(() => {
    const timer = setInterval(() => {
      if (isMountedRef.current) setPresenceTick(t => t + 1);
    }, 30000);
    return () => clearInterval(timer);
  }, []);

  const closePhotoLightbox = () => {
    setPhotoLightboxUrl(null);
    setPhotoLightboxUser(null);
  };

  useEffect(() => {
    if (!photoLightboxUrl) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closePhotoLightbox();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [photoLightboxUrl]);

  useEffect(() => {
    isMountedRef.current = true;
    const unsubHttp = subscribeHttpMetrics((metrics) => {
      if (isMountedRef.current) setHttpMetrics(metrics);
    });
    return () => {
      isMountedRef.current = false;
      unsubHttp();
    };
  }, []);

  const isAdmin = isAdminUser(profile);
  const isSuperAdmin = isSuperAdminUser(profile);
  const isInspectOwner = isSecurityAuditsOwner(profile?.email);
  const canManageAdmins = canManageAdminsFor(profile);

  // Auto-redirect if unauthorized user attempts to view security inspector or database hub
  useEffect(() => {
    if ((adminView === 'security' && !isInspectOwner) || (adminView === 'database' && !isAdmin)) {
      setAdminView('directory');
    }
  }, [adminView, isInspectOwner, isAdmin]);

  const copyToClipboard = async (text: string, label: string = 'Copied to clipboard') => {
    try {
      await navigator.clipboard.writeText(text);
      if (isMountedRef.current) setCopiedText(text);
      toast.success(label, t('Copied', 'تم النسخ'));
      setTimeout(() => { if (isMountedRef.current) setCopiedText(null); }, 2500);
    } catch {
      toast.error(t('Could not copy to clipboard.', 'تعذّر النسخ.'), t('Copy failed', 'فشل النسخ'));
    }
  };

  // Real-time user directory listener
  useEffect(() => {
    if (!isAdmin) return;

    const usersRef = query(collection(db, "users"), limit(1000));
    const unsubscribe = onSnapshot(usersRef, (snapshot) => {
      const usersData: UserProfile[] = [];
      snapshot.forEach((docSnap) => {
        usersData.push({ ...docSnap.data(), uid: docSnap.id } as UserProfile);
      });

      const emailMap = new Map<string, UserProfile>();
      usersData.forEach((u) => {
        // Auto-heal: Ensure removed super admin has isSuperAdmin flag revoked in Firestore
        if (norm(u.email) === 'mariemsayedr33@gmail.com' && u.isSuperAdmin) {
          u.isSuperAdmin = false;
          updateDoc(doc(db, "users", u.uid), { isSuperAdmin: false }).catch(() => {});
        }

        const emailKey = (u.email || "").toLowerCase().trim();
        if (!emailKey) {
          emailMap.set(`no-email-${u.uid}`, u);
          return;
        }

        const existing = emailMap.get(emailKey);
        if (!existing) {
          emailMap.set(emailKey, u);
        } else {
          const dateA = u.lastActiveDate || u.lastQuizDate || "1970-01-01T00:00:00Z";
          const dateB = existing.lastActiveDate || existing.lastQuizDate || "1970-01-01T00:00:00Z";
          const timeA = new Date(dateA).getTime();
          const timeB = new Date(dateB).getTime();

          if (timeA > timeB) {
            emailMap.set(emailKey, u);
          } else if (timeA === timeB) {
            const scoreA = (u.points || 0) + (u.name ? 10 : 0) + (u.chatThreads?.length ? 20 : 0);
            const scoreB = (existing.points || 0) + (existing.name ? 10 : 0) + (existing.chatThreads?.length ? 20 : 0);
            if (scoreA > scoreB) {
              emailMap.set(emailKey, u);
            }
          }
        }
      });

      const getLatestTime = (u: UserProfile) => {
        const threadTimes = Array.isArray(u.chatThreads) ? u.chatThreads.map(t => t?.updatedAt) : [];
        const times = [u.lastActiveDate, u.lastQuizDate, ...threadTimes]
          .filter(Boolean)
          .map(d => new Date(d as string).getTime())
          .filter(t => !isNaN(t));
        return times.length ? Math.max(...times) : 0;
      };

      const uniqueUsersData = Array.from(emailMap.values());
      uniqueUsersData.sort((a, b) => getLatestTime(b) - getLatestTime(a));

      setUsers(uniqueUsersData);
      setUsersError(null);
      setLoading(false);
    }, (error) => {
      setLoading(false);
      const isPermissionDenied = (error as any)?.code === 'permission-denied' || String(error).includes('permission-denied') || String(error).includes('Missing or insufficient permissions');
      const errorMsg = isPermissionDenied
        ? 'Directory access restricted by Firestore security rules. Ensure your admin email is verified in Firebase Authentication.'
        : ((error as any)?.message || 'Failed to load user records from Firestore.');
      setUsersError(errorMsg);
      try {
        handleFirestoreError(error, OperationType.LIST, "users");
      } catch (e) {
        console.error("Users list subscription error:", e);
      }
    });

    return () => unsubscribe();
  }, [isAdmin]);

  // Real-time DevTools Inspect Security Alert Listener (Primary Owner Only)
  useEffect(() => {
    if (!isInspectOwner) return;
    const handleSecurityAlertEvent = (event: Event) => {
      const customEv = event as CustomEvent<SecurityAuditRecord>;
      if (customEv.detail) {
        setActiveSecurityAlert(customEv.detail);
      }
    };

    window.addEventListener('cognify:security_alert', handleSecurityAlertEvent);
    return () => {
      window.removeEventListener('cognify:security_alert', handleSecurityAlertEvent);
    };
  }, [isInspectOwner]);

  // Real-time Security Audits Stream
  useEffect(() => {
    if (!isInspectOwner) return;
    const unsub = listenToSecurityAudits((audits) => {
      if (isMountedRef.current) {
        setSecurityAudits(audits);
        if (audits.length > 0 && !activeSecurityAlert) {
          const newest = audits[0];
          if (Date.now() - newest.timestampMs < 20000) {
            setActiveSecurityAlert(newest);
          }
        }
      }
    }, auditLimit);
    return () => unsub();
  }, [isInspectOwner, auditLimit, activeSecurityAlert]);

  const handleClearAllAudits = async () => {
    if (!window.confirm('Are you sure you want to clear all DevTools security audit records? This cannot be undone.')) {
      return;
    }
    setIsClearingAudits(true);
    try {
      await clearSecurityAudits();
      setSecurityAudits([]);
      setActiveSecurityAlert(null);
      toast.success(t('Security audit logs successfully cleared.', 'تم مسح سجلات المراجعة الأمنية.'), t('Logs Purged', 'تم مسح السجلات'));
    } catch {
      toast.error(t('Failed to clear security audit logs.', 'فشل مسح السجلات.'), t('Purge Failed', 'فشل المسح'));
    } finally {
      if (isMountedRef.current) setIsClearingAudits(false);
    }
  };

  // User Deletion and Roles
  const canDeleteUser = (u: UserProfile) =>
    canManageAdmins && !isPermanent(u.email) && norm(u.email) !== norm(profile.email);

  const handleDeleteUser = async (u: UserProfile) => {
    if (!canManageAdmins) {
      toast.error(t('Only a super admin can delete users.', 'فقط المشرف العام يمكنه حذف المستخدمين.'), t('Not allowed', 'غير مسموح'));
      return;
    }
    if (isPermanent(u.email)) {
      toast.error(t('Super admins and permanent admins can never be deleted.', 'المشرفون العامون والدائمون لا يمكن حذفهم.'), t('Protected account', 'حساب محمي'));
      return;
    }
    if (norm(u.email) === norm(profile.email)) {
      toast.error(t("You can't delete your own account from here.", 'لا يمكنك حذف حسابك من هنا.'), t('Not allowed', 'غير مسموح'));
      return;
    }
    if (window.confirm(`Delete "${u.name || u.email}"? This action will permanently remove their profile document, chat threads, goals, learning records, and subcollections.`)) {
      setBusyUid(u.uid);
      try {
        await Promise.all(
          USER_SUBCOLLECTIONS.map(async (sub) => {
            try {
              const snap = await getDocs(collection(db, "users", u.uid, sub));
              await Promise.all(snap.docs.map((d) => deleteDoc(d.ref)));
            } catch (err) {
              console.warn(`[handleDeleteUser] Cascade delete subcollection "${sub}" skipped:`, err);
            }
          })
        );

        await deleteDoc(doc(db, "users", u.uid));

        // Server-side Auth & Cascade purge via Cloud Admin endpoint
        try {
          const token = await auth.currentUser?.getIdToken();
          if (token) {
            await fetch('/api/admin/deleteUser', {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${token}`
              },
              body: JSON.stringify({ targetUid: u.uid, targetEmail: u.email })
            });
          }
        } catch (serverErr) {
          console.warn('[handleDeleteUser] Server endpoint deletion notice:', serverErr);
        }

        toast.success(isAr ? `تم حذف المستخدم "${u.name || u.email}" وكل بياناته نهائياً.` : `User "${u.name || u.email}" and all associated data records were permanently deleted.`, t('Account & Data Purged', 'تم حذف الحساب والبيانات'));
      } catch (error) {
        console.error("Delete user error:", error);
        toast.error(t('Failed to delete user.', 'فشل حذف المستخدم.'), t('Delete failed', 'فشل الحذف'));
      } finally {
        if (isMountedRef.current) setBusyUid(null);
      }
    }
  };

  const handleToggleSuperAdmin = async (u: UserProfile, makeSuper: boolean) => {
    if (!canManageSuperAdmin(profile, u)) return;
    const label = u.name || u.email;
    if (!window.confirm(makeSuper
      ? (isAr ? `ترقية "${label}" لمشرف عام؟\n\ن سيحصل على صلاحيات كاملة للبنية التحتية وإدارة المستخدمين والمراجعة.` : isFrenchActive() ? `Promouvoir « ${label} » en super administrateur ?\n\nCette personne recevra les pleins droits sur l'infrastructure, l'administration des utilisateurs et l'audit.` : `Promote "${label}" to SUPER ADMIN USER?\n\nThey will receive full infrastructure, user administration, and audit permissions.`)
      : (isAr ? `تخفيض "${label}" لمستخدم عادي؟\n\ن سيتم سحب صلاحياته الإدارية.` : isFrenchActive() ? `Rétrograder « ${label} » en utilisateur ?\n\nSes privilèges administratifs et élevés seront retirés.` : `Demote "${label}" to USER?\n\nTheir administrative and elevated privileges will be revoked.`))) return;
    setBusyUid(u.uid);
    try {
      await updateDoc(doc(db, "users", u.uid), {
        isSuperAdmin: makeSuper,
        isAdmin: makeSuper ? true : false,
      });
      toast.success(
        isAr ? (makeSuper ? `${label} أصبح مشرفاً عاماً.` : `${label} أصبح مستخدماً عادياً.`) : isFrenchActive() ? (makeSuper ? `${label} est maintenant super administrateur.` : `${label} est maintenant utilisateur.`) : (makeSuper ? `${label} is now a Super Admin User.` : `${label} is now a User.`),
        t('Role Updated', 'تم تحديث الدور')
      );
      if (selectedUserForModal && selectedUserForModal.uid === u.uid) {
        setSelectedUserForModal({
          ...selectedUserForModal,
          isSuperAdmin: makeSuper,
          isAdmin: makeSuper ? true : false,
        });
      }
    } catch (error) {
      console.error("Toggle super admin error:", error);
      toast.error(t('Failed to update user role.', 'فشل تحديث دور المستخدم.'), t('Update failed', 'فشل التحديث'));
    } finally {
      if (isMountedRef.current) setBusyUid(null);
    }
  };

  const handleSendPasswordReset = async (targetUser?: UserProfile | null) => {
    const u = targetUser || passwordModalUser;
    if (!u || !u.email) {
      toast.error(t('User does not have a valid email address.', 'المستخدم ليس لديه بريد إلكتروني صالح.'), t('Invalid Email', 'بريد غير صالح'));
      return;
    }
    if (!isSuperAdmin) {
      toast.error(t('Only Super Admins can reset user passwords.', 'فقط المشرفون العامون يمكنهم إعادة تعيين كلمات المرور.'), t('Permission Denied', 'صلاحية مرفوضة'));
      return;
    }
    setIsSendingPasswordReset(true);
    try {
      await sendPasswordResetEmail(auth, u.email);
      try {
        const nowIso = new Date().toISOString();
        await updateDoc(doc(db, "users", u.uid), {
          passwordResetRequestedAt: nowIso
        });
        if (selectedUserForModal && selectedUserForModal.uid === u.uid) {
          setSelectedUserForModal({
            ...selectedUserForModal,
            passwordResetRequestedAt: nowIso
          });
        }
      } catch {
        // Silently continue if firestore write has non-fatal error
      }
      toast.success(
        isAr ? `تم إرسال تعليمات ورابط إعادة التعيين إلى ${u.email}` : isFrenchActive() ? `Les instructions et le lien de réinitialisation ont été envoyés à ${u.email}` : `Password reset instructions and link sent to ${u.email}`,
        t('Password Reset Dispatched', 'تم إرسال إعادة التعيين')
      );
      setPasswordModalUser(null);
    } catch (error: any) {
      console.error("Password reset error:", error);
      const code = error?.code || '';
      let msg = t('Failed to send password reset email.', 'فشل إرسال بريد إعادة التعيين.');
      if (code === 'auth/user-not-found') {
        msg = t('No user found with this email in Firebase Authentication.', 'لا يوجد مستخدم بهذا البريد في Firebase.');
      } else if (code === 'auth/invalid-email') {
        msg = t('The email address is formatted incorrectly.', 'صيغة البريد الإلكتروني غير صحيحة.');
      } else if (error?.message) {
        msg = error.message;
      }
      toast.error(msg, t('Password Reset Failed', 'فشلت إعادة التعيين'));
    } finally {
      if (isMountedRef.current) setIsSendingPasswordReset(false);
    }
  };

  const handleUpdatePoints = async (u: UserProfile, delta: number) => {
    if (!canManageAdmins) {
      toast.error(t('Only super administrators are authorized to update student points.', 'فقط المشرفون العامون يمكنهم تعديل نقاط الطلاب.'), t('Unauthorized', 'غير مصرّح'));
      return;
    }
    const newPoints = Math.max(0, (u.points || 0) + delta);
    setBusyUid(u.uid);
    try {
      await updateDoc(doc(db, "users", u.uid), { points: newPoints });
      toast.success(isAr ? `تم تحديث نقاط ${u.name || u.email} إلى ${newPoints}` : `Updated ${u.name || u.email}'s points to ${newPoints}`, t('Points adjusted', 'تم تعديل النقاط'));
      if (selectedUserForModal && selectedUserForModal.uid === u.uid) {
        setSelectedUserForModal({ ...selectedUserForModal, points: newPoints });
      }
    } catch (err) {
      console.error("Update points error:", err);
      toast.error(t('Failed to update points.', 'فشل تحديث النقاط.'), t('Update error', 'خطأ في التحديث'));
    } finally {
      if (isMountedRef.current) setBusyUid(null);
    }
  };

  const handleUpdateCognitiveLevel = async (u: UserProfile, newLevel: CognitiveLevel) => {
    if (!canManageAdmins) {
      toast.error(t('Only super administrators are authorized to change cognitive level.', 'فقط المشرفون العامون يمكنهم تغيير المستوى.'), t('Unauthorized', 'غير مصرّح'));
      return;
    }
    setBusyUid(u.uid);
    try {
      await updateDoc(doc(db, "users", u.uid), { level: newLevel });
      toast.success(isAr ? `تم تغيير المستوى إلى ${levelLabel(newLevel)}` : `Level changed to ${newLevel}`, t('Profile updated', 'تم تحديث الملف'));
      if (selectedUserForModal && selectedUserForModal.uid === u.uid) {
        setSelectedUserForModal({ ...selectedUserForModal, level: newLevel });
      }
    } catch (err) {
      console.error("Update cognitive level error:", err);
      toast.error(t('Failed to update cognitive level.', 'فشل تحديث المستوى.'), t('Update error', 'خطأ في التحديث'));
    } finally {
      if (isMountedRef.current) setBusyUid(null);
    }
  };

  const handleUpdateCountry = async (u: UserProfile, newCountry: string) => {
    setBusyUid(u.uid);
    try {
      await updateDoc(doc(db, "users", u.uid), { country: newCountry });
      toast.success(isAr ? `تم تحديث بلد ${u.name || u.email}` : `Updated ${u.name || u.email}'s country`, t('Country updated', 'تم تحديث البلد'));
      if (selectedUserForModal && selectedUserForModal.uid === u.uid) {
        setSelectedUserForModal({ ...selectedUserForModal, country: newCountry });
      }
    } catch (err) {
      console.error("Update country error:", err);
      toast.error(t('Failed to update country.', 'فشل تحديث البلد.'), t('Update error', 'خطأ في التحديث'));
    } finally {
      if (isMountedRef.current) setBusyUid(null);
    }
  };

  const exportAllJson = () => {
    const blob = new Blob([JSON.stringify(users, null, 2)], { type: 'application/json;charset=utf-8' });
    const a = document.createElement('a');
    const url = URL.createObjectURL(blob);
    a.href = url;
    a.download = `rafiqi-all-users-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
    toast.success(isAr ? `تم تصدير ${users.length} سجل مستخدم كامل كـ JSON.` : `Exported ${users.length} full user records as JSON.`, t('Backup Downloaded', 'تم تنزيل النسخة الاحتياطية'));
  };

  const exportAllCsv = () => {
    const rows = [
      ['UID', 'Name', 'Email', 'Section', 'Role', 'Level', 'Points', 'IQ Score', 'University', 'Faculty', 'Disability Type', 'Active Mode', 'Language', 'Last Active'],
      ...users.map((u) => [
        u.uid || '',
        u.name || 'Unnamed',
        u.email || '',
        sectionOf(u),
        u.role || 'Student',
        u.level || 'Intermediate',
        u.points || 0,
        u.iqScore || '',
        u.university || '',
        u.faculty || '',
        u.disabilityType || '',
        u.accessibilityMode || 'None',
        u.language || 'English',
        formatDate(newestActiveIso(u)),
      ]),
    ];
    const csv = '\uFEFF' + rows.map(r => r.map(c => sanitizeCsvCell(c)).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    const url = URL.createObjectURL(blob);
    a.href = url;
    a.download = `rafiqi-directory-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
    toast.success(isAr ? `تم تصدير ${users.length} مستخدم إلى CSV.` : `Exported ${users.length} users to CSV.`, t('Excel file ready', 'ملف Excel جاهز'));
  };

  const copyAllDirectoryEmails = async () => {
    const emails = users.map(u => u.email).filter(Boolean).join(', ');
    await copyToClipboard(emails, `${users.length} user emails copied`);
  };

  const onlineUsersCount = useMemo(() => {
    return users.filter(u => getUserPresenceStatus(u).status === 'online').length;
  }, [users]);

  const superAdminCount = useMemo(() => users.filter(u => isSuperAdminUser(u)).length, [users]);
  const normalUserCount = useMemo(() => users.filter(u => !isSuperAdminUser(u)).length, [users]);

  // Administrators list
  const adminUsers = users.filter(isAdminUser);
  const knownAdminEmails = new Set(adminUsers.map(u => norm(u.email)));
  const pending = (emails: string[], prefix: string) =>
    emails.filter(e => !knownAdminEmails.has(e)).map(e => ({ uid: `${prefix}-${e}`, email: e, name: '' } as UserProfile));

  const superAdmins = [
    ...adminUsers.filter(u => isSuperAdminUser(u)),
    ...pending(FOUNDER_SUPERADMIN_EMAILS, 'sa'),
  ];

  // Filtered Users
  const filteredUsers = users.filter(u => {
    const term = searchTerm.toLowerCase().trim();
    const matchesSearch =
      !term ||
      (u.email || "").toLowerCase().includes(term) ||
      (u.name && u.name.toLowerCase().includes(term)) ||
      (u.uid && u.uid.toLowerCase().includes(term)) ||
      (u.university && u.university.toLowerCase().includes(term)) ||
      (u.faculty && u.faculty.toLowerCase().includes(term)) ||
      (u.disabilityType && u.disabilityType.toLowerCase().includes(term));
    const matchesOnline = !onlyOnlineFilter || getUserPresenceStatus(u).status === 'online';
    const matchesRole =
      roleFilter === 'all' ||
      (roleFilter === 'superadmin' && isSuperAdminUser(u)) ||
      (roleFilter === 'normal' && !isSuperAdminUser(u));
    return matchesSearch && matchesOnline && matchesRole;
  });

  if (!isAdmin) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center bg-[#0C0C0F] text-[#F4F1EA] p-6">
        <ShieldAlert className="w-16 h-16 text-[#E58F99] mb-4" />
        <h2 className="text-2xl font-black uppercase tracking-tighter">{t('Access Denied', 'الوصول مرفوض')}</h2>
        <p className="text-[#A7A7AD] font-medium text-sm mt-2">{t('You do not have administrative privileges.', 'ليس لديك صلاحيات إدارية.')}</p>
      </div>
    );
  }

  return (
    <div
      dir={isAr ? 'rtl' : 'ltr'}
      data-security-zone={adminView === 'database' ? 'database-dashboard' : 'admin-dashboard'}
      className={`rf-field-page flex-1 flex flex-col min-w-0 w-full max-w-full text-white relative overflow-hidden custom-scrollbar font-sans ${isDarkTheme ? "" : "admin-light"} admin-stack selection:bg-[#C9A227] selection:text-[#E4C766] min-h-screen`}
    >
      {/* Background Nagm Gradient Accents */}
      <div className="absolute top-0 right-1/4 w-96 h-96 bg-[#C9A227] rounded-full blur-3xl pointer-events-none -z-10" />
      <div className="absolute top-1/3 left-10 w-96 h-96 bg-[#C9A227] rounded-full blur-3xl pointer-events-none -z-10" />
      <div className="absolute bottom-10 right-10 w-80 h-80 bg-[#C43D4D] rounded-full blur-3xl pointer-events-none -z-10" />

      {/* ── TOP REAL-TIME DEVTOOLS INSPECT SECURITY ALERT BANNER ────────────────── */}
      {activeSecurityAlert && isInspectOwner && (
        <div className="bg-[#C43D4D] border-b border-[#C43D4D] p-4 px-6 md:px-10 flex items-center justify-between gap-4 backdrop-blur-xl animate-in slide-in-from-top-4 duration-300 z-50 shadow-2xl">
          <div className="flex items-center gap-3 min-w-0">
            <span className="relative flex h-3.5 w-3.5 shrink-0">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[#C43D4D] opacity-75" />
              <span className="relative inline-flex rounded-full h-3.5 w-3.5 bg-[#C43D4D]" />
            </span>
            <ShieldAlert className="w-5 h-5 text-[#E58F99] shrink-0" />
            <div className="text-xs md:text-sm text-[#F4F1EA] min-w-0 truncate">
              <span className="font-black text-[#E58F99] uppercase tracking-wider mr-2">{t('🚨 DevTools Inspect Detected:', '🚨 تم رصد فتح أدوات المطور:')}</span>
              <span className="font-bold text-white mr-1.5">{activeSecurityAlert.name || activeSecurityAlert.email}</span>
              <span className="text-[#D6D3CB] mr-2">({activeSecurityAlert.email})</span>
              <span className="inline-flex items-center gap-1.5 font-mono text-xs font-black bg-[#C43D4D] border border-[#C43D4D] px-2 py-0.5 rounded-[10px] text-[#E58F99]">
                IP: {activeSecurityAlert.ip}
                <button
                  onClick={() => copyToClipboard(activeSecurityAlert.ip, `IP copied: ${activeSecurityAlert.ip}`)}
                  className="hover:text-white transition-colors"
                  title={t('Copy IP Address', 'نسخ عنوان IP')}
                >
                  <Copy className="w-3 h-3" />
                </button>
              </span>
              <span className="text-[#A7A7AD] ml-2 hidden lg:inline">
                Trigger: <span className="text-[#E58F99] font-semibold">{activeSecurityAlert.eventType}</span> on <span className="font-mono text-[#D6D3CB]">{activeSecurityAlert.path}</span>
              </span>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={() => { setAdminView('security'); setActiveSecurityAlert(null); }}
              className="px-3.5 py-1.5 bg-[#C43D4D] hover:bg-[#C43D4D] text-white font-black text-xs uppercase tracking-wider rounded-[12px] transition-all shadow-lg active:scale-95"
            >
              View Feed
            </button>
            <button
              onClick={() => setActiveSecurityAlert(null)}
              className="p-1.5 text-[#A7A7AD] hover:text-white rounded-[12px] hover:bg-[#C43D4D] transition-colors"
              title={t('Dismiss Alert', 'إخفاء التنبيه')}
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* ── HEADER ───────────────────────────────────────────────────────────── */}
      <header className="flex flex-wrap md:flex-nowrap items-center gap-3 md:gap-4 p-4 md:p-8 shrink-0 min-w-0 border-b border-[#1A1A1F]/60 bg-[#0C0C0F]/80 backdrop-blur-xl shadow-lg z-20">
        {onNavigateBack && (
          <button
            onClick={onNavigateBack}
            className="p-2.5 text-[#A7A7AD] hover:text-[#F4F1EA] bg-[#0C0C0F]/90 hover:bg-[#141419] border border-[#1A1A1F]/50/70 rounded-[12px] active:scale-95 transition-all flex items-center gap-1.5 shrink-0"
            title="Back to Assistant / العودة للمساعد"
          >
            <ArrowLeft className="w-5 h-5 rtl:rotate-180" />
            <span className="text-xs font-bold hidden sm:inline">{t('Back', 'رجوع')}</span>
          </button>
        )}
        <button
          onClick={onMenuClick}
          aria-label={t('Toggle menu', 'فتح القائمة')}
          title={t('Open Menu', 'فتح القائمة')}
          className="p-2.5 text-[#A7A7AD] hover:text-[#F4F1EA] bg-[#0C0C0F]/90 hover:bg-[#141419] border border-[#1A1A1F]/50/70 rounded-[12px] active:scale-95 shrink-0"
        >
          <Menu className="w-5 h-5" />
        </button>

        <div className="basis-full md:basis-0 flex-1 min-w-0 flex flex-col md:flex-row md:items-center justify-between gap-3 md:gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="p-3 rounded-[16px] shrink-0 bg-[#C9A227]/15 border border-white/10 shadow-inner">
              {adminView === 'database' ? (
                <Database className="w-6 h-6 text-[#E4C766]" />
              ) : adminView === 'security' ? (
                <ShieldAlert className="w-6 h-6 text-[#E58F99]" />
              ) : adminView === 'accessibility' ? (
                <Accessibility className="w-6 h-6 text-[#E58F99]" />
              ) : adminView === 'analytics' ? (
                <BarChart2 className="w-6 h-6 text-[#E4C766]" />
              ) : adminView === 'tenancy' ? (
                <Building2 className="w-6 h-6 text-[#E4C766]" />
              ) : adminView === 'api' ? (
                <Terminal className="w-6 h-6 text-[#E4C766]" />
              ) : adminView === 'resilience' ? (
                <Activity className="w-6 h-6 text-[#E4C766]" />
              ) : (
                <Users className="w-6 h-6 text-[#E4C766]" />
              )}
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-xl md:text-2xl font-black text-white uppercase tracking-tight leading-none">
                  {t('Rafiqi Admin Hub', 'لوحة تحكم رفيقى')}
                </h2>
                {isSuperAdmin && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-black uppercase tracking-widest bg-[#C9A227] text-[#E4C766] border border-[#C9A227]/40">
                    <Crown className="w-3 h-3" /> {t('Super Admin', 'مشرف عام')}
                  </span>
                )}
              </div>
              <p className="text-xs font-bold text-[#A7A7AD] uppercase tracking-widest mt-1 break-words">
                {adminView === 'database' ? t('Infrastructure & Database Operations (Frankfurt europe-west1)', 'البنية التحتية وعمليات قاعدة البيانات (فرانكفورت europe-west1)') :
                 adminView === 'security' ? t('Security & DevTools Inspect Telemetry Stream', 'سجل الأمان ومراقبة أدوات المطور') :
                 adminView === 'accessibility' ? t('Accessibility Center · Accessibility Users Command', 'مركز إمكانية الوصول · إدارة مستخدميها') :
                 adminView === 'analytics' ? t('System Insights & Cognitive Diagnostics', 'إحصائيات النظام والتشخيصات') :
                 adminView === 'tenancy' ? t('Multi-Tenant Business & Organization Management', 'إدارة المنظمات والأعمال متعددة المستأجرين') :
                 adminView === 'api' ? t('Developer API Console, Webhooks & Token Quotas', 'وحدة تحكم المطورين API والحصص') :
                 adminView === 'resilience' ? t('System Resilience, Circuit Breakers & Failover Hub', 'مرونة النظام وقواطع الحماية والتبديل التلقائي') :
                 t('Global User Directory & Access Management', 'دليل المستخدمين العام وإدارة الوصول')}
              </p>
            </div>
          </div>

          {/* Navigation Tabs Pill */}
          <div className="flex items-center gap-2 flex-wrap min-w-0 max-w-full">
            <div className="grid grid-cols-2 sm:flex sm:items-center sm:flex-wrap gap-2 p-2 w-full sm:w-auto max-w-full [&>*:last-child:nth-child(odd)]:col-span-2 sm:[&>*:last-child:nth-child(odd)]:col-span-1 bg-[#0C0C0F]/95 border border-[#1A1A1F]/60 rounded-[16px] backdrop-blur-md">
              <button
                onClick={() => setAdminView('directory')}
                className={`flex items-center justify-center gap-1.5 min-h-[48px] px-2.5 sm:px-3.5 py-2 rounded-[12px] text-xs font-black uppercase tracking-wide sm:tracking-wider transition-all min-w-0 ${
                  adminView === 'directory' ? 'bg-[#C9A227] text-white shadow-md font-extrabold' : 'text-[#D6D3CB] hover:text-white hover:bg-[#141419] border border-[#232327]'
                }`}
              >
                <Users className="w-3.5 h-3.5" /> {t('Directory', 'الدليل')}
              </button>
              <button
                onClick={() => setAdminView('accessibility')}
                className={`flex items-center justify-center gap-1.5 min-h-[48px] px-2.5 sm:px-3.5 py-2 rounded-[12px] text-xs font-black uppercase tracking-wide sm:tracking-wider transition-all min-w-0 ${
                  adminView === 'accessibility' ? 'bg-[#C43D4D] text-white shadow-md font-extrabold' : 'text-[#D6D3CB] hover:text-white hover:bg-[#141419] border border-[#232327]'
                }`}
              >
                <Accessibility className="w-3.5 h-3.5" /> {t('Accessibility', 'إمكانية الوصول')}
              </button>
              <button
                onClick={() => setAdminView('analytics')}
                className={`flex items-center justify-center gap-1.5 min-h-[48px] px-2.5 sm:px-3.5 py-2 rounded-[12px] text-xs font-black uppercase tracking-wide sm:tracking-wider transition-all min-w-0 ${
                  adminView === 'analytics' ? 'bg-[#C9A227] text-white shadow-md font-extrabold' : 'text-[#D6D3CB] hover:text-white hover:bg-[#141419] border border-[#232327]'
                }`}
              >
                <BarChart2 className="w-3.5 h-3.5" /> {t('Insights', 'الإحصائيات')}
              </button>
              {isAdmin && (
                <button
                  onClick={() => setAdminView('database')}
                  className={`flex items-center justify-center gap-1.5 min-h-[48px] px-2.5 sm:px-3.5 py-2 rounded-[12px] text-xs font-black uppercase tracking-wide sm:tracking-wider transition-all min-w-0 ${
                    adminView === 'database' ? 'bg-[#C9A227] text-[#08080A] shadow-md font-extrabold' : 'text-[#D6D3CB] hover:text-white hover:bg-[#141419] border border-[#232327]'
                  }`}
                >
                  <Database className="w-3.5 h-3.5" /> {t('Database', 'قاعدة البيانات')}
                  {isSuperAdmin ? (
                    <Crown className="w-3 h-3 text-[#E4C766]" />
                  ) : (
                    <span className="w-2 h-2 rounded-full bg-[#C9A227]" />
                  )}
                </button>
              )}
              {isInspectOwner && (
                <button
                  onClick={() => setAdminView('security')}
                  className={`flex items-center justify-center gap-1.5 min-h-[48px] px-2.5 sm:px-3.5 py-2 rounded-[12px] text-xs font-black uppercase tracking-wide sm:tracking-wider transition-all min-w-0 relative ${
                    adminView === 'security' ? 'bg-[#C43D4D] text-white shadow-md font-extrabold' : 'text-[#D6D3CB] hover:text-white hover:bg-[#141419] border border-[#232327]'
                  }`}
                >
                  <ShieldAlert className="w-3.5 h-3.5" /> {t('Inspect Tracker', 'متتبع الفحص')}
                  {securityAudits.length > 0 && (
                    <span className="px-1.5 py-0.2 rounded-full text-xs bg-[#C43D4D] text-white border border-[#C43D4D] font-mono">
                      {securityAudits.length}
                    </span>
                  )}
                </button>
              )}
              {isAdmin && (
                <>
                  <button
                    onClick={() => setAdminView('tenancy')}
                    className={`flex items-center justify-center gap-1.5 min-h-[48px] px-2.5 sm:px-3.5 py-2 rounded-[12px] text-xs font-black uppercase tracking-wide sm:tracking-wider transition-all min-w-0 ${
                      adminView === 'tenancy' ? 'bg-[#C9A227] text-white shadow-md font-extrabold' : 'text-[#D6D3CB] hover:text-white hover:bg-[#141419] border border-[#232327]'
                    }`}
                  >
                    <Building2 className="w-3.5 h-3.5" /> {t('Tenancy', 'المنظمات')}
                  </button>
                  <button
                    onClick={() => setAdminView('api')}
                    className={`flex items-center justify-center gap-1.5 min-h-[48px] px-2.5 sm:px-3.5 py-2 rounded-[12px] text-xs font-black uppercase tracking-wide sm:tracking-wider transition-all min-w-0 ${
                      adminView === 'api' ? 'bg-[#C9A227] text-[#08080A] shadow-md font-extrabold' : 'text-[#D6D3CB] hover:text-white hover:bg-[#141419] border border-[#232327]'
                    }`}
                  >
                    <Terminal className="w-3.5 h-3.5" /> API
                  </button>
                  <button
                    onClick={() => setAdminView('resilience')}
                    className={`flex items-center justify-center gap-1.5 min-h-[48px] px-2.5 sm:px-3.5 py-2 rounded-[12px] text-xs font-black uppercase tracking-wide sm:tracking-wider transition-all min-w-0 ${
                      adminView === 'resilience' ? 'bg-[#C9A227] text-white shadow-md font-extrabold' : 'text-[#D6D3CB] hover:text-white hover:bg-[#141419] border border-[#232327]'
                    }`}
                  >
                    <Activity className="w-3.5 h-3.5" /> {t('Resilience', 'المرونة')}
                  </button>
                </>
              )}
            </div>

            {/* Cloud Firestore Status Pill */}
            {isAdmin && (
              <div className="hidden xl:flex items-center gap-2 px-3 py-2 bg-[#0C0C0F]/95 border border-[#1A1A1F]/60 rounded-[12px] text-xs font-bold text-[#D6D3CB] shadow-inner">
                <span className="relative flex h-2 w-2">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[#C9A227] opacity-75" />
                  <span className="relative inline-flex rounded-full h-2 w-2 bg-[#C9A227]" />
                </span>
                <span>Frankfurt europe-west1</span>
                {dbHealth && (
                  <span className={`font-mono text-xs font-bold ${
                    dbHealth.latencyMs < 300
                      ? 'text-[#E4C766]'
                      : dbHealth.latencyMs < 600
                      ? 'text-[#E4C766]'
                      : 'text-[#E58F99]'
                  }`}>({dbHealth.latencyMs}ms)</span>
                )}
              </div>
            )}
          </div>
        </div>
      </header>

      {/* ── MAIN CONTENT CONTAINER ───────────────────────────────────────────── */}
      <div className="flex-1 overflow-y-auto overflow-x-hidden min-w-0 p-6 md:p-10 z-10 custom-scrollbar">
        <div className="max-w-7xl mx-auto space-y-8">

          {/* ════ VIEW 1: DIRECTORY ════ */}
          {adminView === 'directory' && (
            <div className="space-y-6 animate-in fade-in duration-200">
              {usersError && (
                <div role="alert" className="p-4 rounded-[16px] bg-[#C9A227]/10 dark:bg-[#C9A227] border border-[#C9A227]/40 text-[#C9A227] dark:text-[#E4C766] flex items-start gap-3 backdrop-blur-xl">
                  <AlertCircle className="w-5 h-5 text-[#C9A227] dark:text-[#E4C766] shrink-0 mt-0.5" />
                  <div className="flex-1 text-sm">
                    <p className="font-bold mb-0.5">{t('Directory Data Notice', 'تنبيه بيانات الدليل')}</p>
                    <p className="text-xs text-[#C9A227] dark:text-[#E4C766]/90 leading-relaxed">{usersError}</p>
                  </div>
                </div>
              )}
              {/* Super Admin Team Section */}
              <section className="backdrop-blur-xl bg-[#0C0C0F]/70 border border-[#1A1A1F]/60 shadow-2xl rounded-[16px] p-6">
                <div className="flex items-center justify-between gap-3 mb-5">
                  <div className="flex items-center gap-3">
                    <div className="p-2.5 bg-[#C9A227] text-[#E4C766] border border-[#C9A227]/40 rounded-[16px]">
                      <Crown className="w-5 h-5" />
                    </div>
                    <div>
                      <h3 className="text-base font-black text-white uppercase tracking-tight">{t('Super Admin Team', 'فريق المشرفين العامين')}</h3>
                      <p className="text-xs font-medium text-[#A7A7AD] mt-0.5">
                        {t(`${superAdmins.length} verified Super Admin Users`, `${superAdmins.length} مشرف عام موثّق`)}
                        {canManageAdmins ? t(' · Super admin management active', ' · إدارة المشرفين العامين مفعّلة') : t(' · Standard admin access', ' · وصول مشرف عادي')}
                      </p>
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {superAdmins.map((a) => {
                    const isMe = norm(a.email) === norm(profile.email);
                    const isFounder = isFounderSuperAdmin(a.email);
                    return (
                      <div
                        key={a.uid}
                        className="flex items-center gap-3 p-3.5 rounded-[16px] border backdrop-blur-md transition-all bg-[#C9A227] border-[#C9A227]/40 shadow-lg shadow-[#C9A227]"
                      >
                        <div
                          className="relative cursor-pointer shrink-0"
                          onClick={() => {
                            if (a.photoURL) {
                              setPhotoLightboxUrl(a.photoURL);
                              setPhotoLightboxUser(a);
                            }
                          }}
                          title={a.photoURL ? t('Click to inspect photo', 'اضغطي لمعاينة الصورة') : undefined}
                        >
                          {a.photoURL && !failedAvatarUrls[a.photoURL] ? (
                            <img
                              src={a.photoURL}
                              alt={a.name || t('Super Admin Avatar', 'صورة مشرف عام')}
                              onError={() => setFailedAvatarUrls(prev => ({ ...prev, [a.photoURL!]: true }))}
                              className="w-10 h-10 rounded-[16px] object-cover border border-[#C9A227]/40 hover:border-[#C9A227] transition-all shadow-md bg-[#141419]"
                            />
                          ) : (
                            <div className="w-10 h-10 rounded-[16px] flex items-center justify-center shrink-0 font-black text-sm bg-[#C9A227] text-[#E4C766] border border-[#C9A227]/40">
                              {(a.name || a.email || '?').charAt(0).toUpperCase()}
                            </div>
                          )}
                          <span
                            className={`absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full border-2 border-[#232327] ${getUserPresenceStatus(a).dotCls}`}
                            title={isAr ? `الحالة: ${presenceLabel(getUserPresenceStatus(a))}` : `${t('Status:', 'الحالة:')} ${presenceLabel(getUserPresenceStatus(a))}`}
                          />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5">
                            <span className="font-bold text-white text-sm truncate">{a.name || a.email?.split('@')[0]}</span>
                            {isMe && <span className="text-xs font-black text-[#A7A7AD] uppercase tracking-wider">{t('(you)', '(أنت)')}</span>}
                          </div>
                          <div className="text-xs text-[#A7A7AD] truncate" title={a.email}>{a.email}</div>
                        </div>
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-[12px] text-xs font-black uppercase tracking-wider shrink-0 bg-[#C9A227] text-[#E4C766] border border-[#C9A227]/40">
                          <Crown className="w-3 h-3" />
                          {t('Super Admin', 'مشرف عام')}
                        </span>
                        {isSuperAdmin && a.email && (
                          <button
                            onClick={() => setPasswordModalUser(a)}
                            disabled={busyUid === a.uid}
                            title={isAr ? `تغيير / إعادة تعيين كلمة المرور لـ ${a.email}` : `${t('Change / Reset Password for', 'تغيير / إعادة تعيين كلمة المرور لـ')} ${a.email}`}
                            className="p-1.5 rounded-[12px] text-[#E4C766] hover:bg-[#C9A227] transition-colors disabled:opacity-50 shrink-0"
                          >
                            <Key className="w-3.5 h-3.5" />
                          </button>
                        )}
                        {!isFounder && !isMe && canManageSuperAdmin(profile, a) && (
                          <button
                            onClick={() => handleToggleSuperAdmin(a, false)}
                            disabled={busyUid === a.uid}
                            title={t('Remove Super Admin', 'إزالة المشرف العام')}
                            className="p-1.5 rounded-[12px] text-[#E58F99] hover:bg-[#C43D4D] transition-colors disabled:opacity-50 shrink-0"
                          >
                            {busyUid === a.uid ? <Loader2 className="w-4 h-4 animate-spin" /> : <UserMinus className="w-4 h-4" />}
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </section>

              {/* Users summary cards (all non-super-admin accounts are shown as ordinary Users) */}
              <section className="grid grid-cols-2 gap-4">
                <div className="flex items-center gap-3 p-4 sm:p-5 rounded-[16px] border min-w-0 backdrop-blur-xl bg-[#1A1A1F]/40 border-[#C9A227]/50 ring-2 ring-[#C9A227]/20 shadow-xl">
                  <div className="p-3 rounded-[16px] bg-[#1A1A1F]/60 text-[#E4C766] border border-[#C9A227]/30 shrink-0">
                    <Users className="w-6 h-6" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-2xl md:text-3xl font-black text-white leading-none">{users.length}</div>
                    <div className="text-xs font-bold text-[#A7A7AD] uppercase tracking-widest mt-1.5 break-words">{t('Total', 'الإجمالي')}</div>
                  </div>
                </div>
                <div className="flex items-center gap-3 p-4 sm:p-5 rounded-[16px] border min-w-0 backdrop-blur-xl bg-[#0C0C0F]/70 border-[#1A1A1F]/60">
                  <div className="p-3 rounded-[16px] bg-[#1A1A1F]/60 text-[#E4C766] border border-[#C9A227]/30 shrink-0">
                    <UserIcon className="w-6 h-6" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-2xl md:text-3xl font-black text-white leading-none">{normalUserCount}</div>
                    <div className="text-xs font-bold text-[#A7A7AD] uppercase tracking-widest mt-1.5 break-words">{t('Users', 'المستخدمون')}</div>
                  </div>
                </div>
              </section>

              {/* Controls Bar */}
              <div className="flex flex-col lg:flex-row gap-4 items-stretch lg:items-center justify-between">
                <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center flex-1">
                  <div className="relative w-full max-w-md">
                    <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-[#6E6E75]" />
                    <input
                      type="text"
                      placeholder={t('Search by name, email, UID, faculty, disability...', 'ابحثي بالاسم أو الإيميل أو UID أو الكلية أو نوع الإعاقة...')}
                      value={searchTerm}
                      onChange={(e) => setSearchTerm(e.target.value)}
                      className="min-h-[48px] w-full pl-11 pr-4 py-2.5 bg-[#0C0C0F]/90 border border-[#1A1A1F]/60 rounded-[16px] text-sm font-medium text-white placeholder:text-[#6E6E75] focus:ring-2 focus:ring-[#C9A227]/30 focus:border-[#C9A227] outline-none focus-visible:ring-2 focus-visible:ring-[#C9A227] transition-all px-4 py-2.5"
                    />
                  </div>
                  <div className="flex items-center gap-1.5 p-1 bg-[#0C0C0F]/95 border border-[#1A1A1F]/60 rounded-[16px] flex-wrap max-w-full">
                    <button
                      onClick={() => setRoleFilter('all')}
                      className={`px-3 py-2 rounded-[12px] text-xs font-black uppercase tracking-wider transition-all ${
                        roleFilter === 'all' ? 'bg-[#1A1A1F] text-white font-bold' : 'text-[#A7A7AD] hover:text-white hover:bg-[#141419]'
                      }`}
                    >
                      {t('All Roles', 'كل الأدوار')}
                    </button>
                    <button
                      onClick={() => setRoleFilter('superadmin')}
                      className={`px-3 py-2 rounded-[12px] text-xs font-black uppercase tracking-wider transition-all flex items-center gap-1 ${
                        roleFilter === 'superadmin' ? 'bg-[#C9A227] text-[#08080A] font-black shadow-lg shadow-[#C9A227]' : 'text-[#E4C766] hover:text-[#E4C766] hover:bg-[#C9A227]'
                      }`}
                    >
                      <Crown className="w-3 h-3" /> {t('Super Admins', 'المشرفون العامون')} ({superAdminCount})
                    </button>
                    <button
                      onClick={() => setRoleFilter('normal')}
                      className={`px-3 py-2 rounded-[12px] text-xs font-black uppercase tracking-wider transition-all flex items-center gap-1 ${
                        roleFilter === 'normal' ? 'bg-[#C9A227] text-white font-bold' : 'text-[#A7A7AD] hover:text-white hover:bg-[#141419]'
                      }`}
                    >
                      <UserIcon className="w-3 h-3" /> {t('Users', 'المستخدمون')} ({normalUserCount})
                    </button>

                    <div className="w-px h-5 bg-[#141419] my-auto mx-1" />

                    <button
                      onClick={() => setOnlyOnlineFilter(prev => !prev)}
                      className={`px-3.5 py-2 rounded-[12px] text-xs font-black uppercase tracking-wider transition-all flex items-center gap-1.5 ${
                        onlyOnlineFilter
                          ? 'bg-[#C9A227] text-[#08080A] font-black shadow-lg shadow-[#C9A227]'
                          : 'text-[#A7A7AD] hover:text-white hover:bg-[#141419]'
                      }`}
                      title={t('Filter users who are active on Rafiqi right now', 'عرض النشطين على رفيقى الآن فقط')}
                    >
                      <span className="relative flex h-2 w-2">
                        <span className={`animate-ping absolute inline-flex h-full w-full rounded-full bg-[#C9A227] opacity-75 ${onlyOnlineFilter ? 'inline-flex' : 'hidden'}`} />
                        <span className="relative inline-flex rounded-full h-2 w-2 bg-[#C9A227]" />
                      </span>
                      {t('Online Now', 'متصل الآن')} ({onlineUsersCount})
                    </button>
                  </div>
                </div>

                <div className="flex items-center gap-2.5 flex-wrap">
                  <button
                    onClick={copyAllDirectoryEmails}
                    className="inline-flex items-center gap-2 px-4 py-2.5 bg-[#141419] hover:bg-[#141419] text-white text-xs font-black uppercase tracking-widest rounded-[12px] border border-[#1A1A1F]/50 transition-all shadow-md active:scale-95"
                  >
                    <Copy className="w-3.5 h-3.5" /> {t('Copy Emails', 'نسخ الإيميلات')}
                  </button>
                  <button
                    onClick={exportAllCsv}
                    className="inline-flex items-center gap-2 px-4 py-2.5 bg-[#C9A227] hover:bg-[#C9A227] text-white text-xs font-black uppercase tracking-widest rounded-[12px] transition-all shadow-md active:scale-95"
                  >
                    <Download className="w-3.5 h-3.5" /> CSV
                  </button>
                  <button
                    onClick={exportAllJson}
                    className="inline-flex items-center gap-2 px-4 py-2.5 bg-[#C9A227] hover:bg-[#C9A227] text-white text-xs font-black uppercase tracking-widest rounded-[12px] transition-all shadow-md active:scale-95"
                  >
                    <FileJson className="w-3.5 h-3.5" /> {t('JSON Backup', 'نسخة JSON')}
                  </button>
                </div>
              </div>

              {/* User Directory Table */}
              {loading ? (
                <div className="flex flex-col items-center justify-center p-24">
                  <Loader2 className="w-10 h-10 text-[#E4C766] animate-spin" />
                  <p className="text-[#A7A7AD] text-xs font-bold uppercase tracking-widest mt-4">{t('Loading directory...', 'جاري تحميل الدليل...')}</p>
                </div>
              ) : (
                <div className="backdrop-blur-xl bg-[#0C0C0F]/70 border border-[#1A1A1F]/60 shadow-2xl rounded-[16px] overflow-hidden">
                  <div className="md:overflow-x-auto">
                    <table className="w-full text-left border-collapse max-md:block">
                      <thead className="max-md:hidden">
                        <tr className="bg-[#0C0C0F]/95 text-xs uppercase font-black tracking-widest text-[#A7A7AD] border-b border-[#1A1A1F]/60">
                          <th className="p-4">{t('User & Profile Photo', 'المستخدم والصورة الشخصية')}</th>
                          <th className="p-4">{t('System Role', 'الدور')}</th>
                          <th className="p-4">{t('Points', 'النقاط')}</th>
                          <th className="p-4">{t('Score', 'الدرجة')}</th>
                          <th className="p-4">{t('Live Presence & Active', 'الحضور والنشاط')}</th>
                          <th className="p-4">{t('Email', 'الإيميل')}</th>
                          <th className="p-4 text-right">{t('Actions', 'إجراءات')}</th>
                        </tr>
                      </thead>
                      <tbody className="text-sm font-medium text-[#D6D3CB] divide-y border-[#232327] max-md:block">
                        {filteredUsers.length > 0 ? filteredUsers.map((u) => {
                          const presence = getUserPresenceStatus(u);
                          return (
                          <tr
                            key={u.uid}
                            onClick={() => setSelectedUserForModal(u)}
                            className="hover:bg-[#141419] transition-colors cursor-pointer group max-md:block max-md:border-b max-md:border-[#1A1A1F]/60"
                          >
                            <td className="max-md:block max-md:!py-2 p-4">
                              <div className="flex items-center gap-3">
                                <div
                                  className="relative group/avatar cursor-pointer shrink-0"
                                  onClick={(e) => {
                                    if (u.photoURL) {
                                      e.stopPropagation();
                                      setPhotoLightboxUrl(u.photoURL);
                                      setPhotoLightboxUser(u);
                                    }
                                  }}
                                  title={u.photoURL ? t('Click to inspect full-size photo', 'اضغطي لمعاينة الصورة بالحجم الكامل') : undefined}
                                >
                                  {u.photoURL && !failedAvatarUrls[u.photoURL] ? (
                                    <img
                                      src={u.photoURL}
                                      alt={u.name || t('User Avatar', 'صورة المستخدم')}
                                      onError={() => setFailedAvatarUrls(prev => ({ ...prev, [u.photoURL!]: true }))}
                                      className="w-10 h-10 rounded-[16px] object-cover border border-[#1A1A1F]/60 group-hover/avatar:border-[#C9A227] group-hover/avatar:scale-105 transition-all shadow-md bg-[#141419]"
                                    />
                                  ) : (
                                    <div className="w-10 h-10 rounded-[16px] flex items-center justify-center font-black text-sm bg-gradient-to-br from-[#A7A7AD] to-[#A7A7AD] border border-[#1A1A1F]/60 text-[#E4C766] shadow-inner">
                                      {(u.name || u.email || '?').charAt(0).toUpperCase()}
                                    </div>
                                  )}
                                  <span
                                    className={`absolute -bottom-0.5 -right-0.5 w-3.5 h-3.5 rounded-full border-2 border-[#232327] ${presence.dotCls}`}
                                    title={isAr ? `الحالة: ${presenceLabel(presence)}` : `${t('Status:', 'الحالة:')} ${presenceLabel(presence)}`}
                                  />
                                </div>

                                <div className="min-w-0">
                                  <div className="font-bold text-white group-hover:text-[#E4C766] transition-colors flex items-center gap-1.5 truncate">
                                    <span className="truncate">{u.name || u.email?.split('@')[0] || t('Unnamed User', 'مستخدم بلا اسم')}</span>
                                    {presence.status === 'online' && (
                                      <span className="px-1.5 py-0.2 rounded-[10px] text-xs font-black uppercase tracking-wider bg-[#C9A227] text-[#E4C766] border border-[#C9A227]/40">
                                        {t('Live', 'متصل')}
                                      </span>
                                    )}
                                    <Sliders className="w-3.5 h-3.5 text-[#6E6E75] opacity-0 group-hover:opacity-100 transition-opacity shrink-0" />
                                  </div>
                                  <div className="flex items-center gap-1.5 mt-0.5">
                                    <span className="font-mono text-xs text-[#A7A7AD] bg-[#141419] px-1.5 py-0.5 rounded-[10px] border border-[#1A1A1F]/50/50" title={u.uid}>
                                      {u.uid.slice(0, 8)}…
                                    </span>
                                    <button
                                      onClick={(e) => { e.stopPropagation(); copyToClipboard(u.uid, `UID copied: ${u.uid}`); }}
                                      className="text-[#6E6E75] hover:text-[#E4C766] p-0.5 transition-colors"
                                      title={t('Copy Firebase UID', 'نسخ معرّف Firebase')}
                                    >
                                      {copiedText === u.uid ? <Check className="w-3 h-3 text-[#E4C766]" /> : <Copy className="w-3 h-3" />}
                                    </button>
                                  </div>
                                </div>
                              </div>
                            </td>
                            <td className="max-md:block max-md:!py-2 p-4">
                              <div className="flex flex-col gap-1.5 items-start">
                                {isSuperAdminUser(u) ? (
                                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[12px] text-xs font-black uppercase tracking-wider bg-[#C9A227] text-[#E4C766] border border-[#C9A227]/40 shadow-sm shadow-[#C9A227]">
                                    <Crown className="w-3 h-3 text-[#E4C766]" /> {t('Super Admin User', 'مشرف عام')}
                                  </span>
                                ) : (
                                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[12px] text-xs font-black uppercase tracking-wider bg-[#141419] text-[#D6D3CB] border border-[#1A1A1F]/50/70">
                                    <UserIcon className="w-3 h-3 text-[#A7A7AD]" /> {t('User', 'مستخدم')}
                                  </span>
                                )}
                                <div className="flex items-center gap-1.5 text-xs text-[#A7A7AD] font-medium">
                                  <span>{roleLabel(u.role)}</span>
                                  <span>•</span>
                                  <span className="uppercase">{levelLabel(u.level)}</span>
                                  {u.country && u.country !== 'Unknown' && u.country !== 'N/A' && (
                                    <>
                                      <span>•</span>
                                      <span className="text-[#E4C766] font-bold">{u.country}</span>
                                    </>
                                  )}
                                </div>
                              </div>
                            </td>
                            <td className="max-md:flex max-md:items-baseline max-md:gap-3 max-md:!py-2 p-4 font-black text-white"><span className="md:hidden text-xs font-bold uppercase tracking-wider text-[#A7A7AD]" style={{ minWidth: "5rem", display: "inline-block", marginInlineEnd: "0.75rem" }}>{t('Points', 'النقاط')}</span>{u.points || 0}</td>
                            <td className="max-md:flex max-md:items-baseline max-md:gap-3 max-md:!py-2 p-4 font-black text-[#D6D3CB]"><span className="md:hidden text-xs font-bold uppercase tracking-wider text-[#A7A7AD]" style={{ minWidth: "5rem", display: "inline-block", marginInlineEnd: "0.75rem" }}>{t('Score', 'الدرجة')}</span>{u.iqScore || <span className="font-semibold"><span className="md:hidden">{t('Not set', 'غير محددة')}</span><span className="max-md:hidden">--</span></span>}</td>
                            <td className="max-md:block max-md:!py-2 p-4">
                              <div className="flex flex-col gap-1 items-start">
                                <span className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-[12px] text-xs font-black uppercase tracking-wider ${presence.badgeCls}`}>
                                  <span className={`w-1.5 h-1.5 rounded-full ${presence.dotCls}`} />
                                  {presenceLabel(presence)}
                                </span>
                                <span className="text-xs text-[#6E6E75] font-mono">
                                  {formatDate(newestActiveIso(u))}
                                </span>
                              </div>
                            </td>
                            <td className="max-md:block max-md:!py-2 p-4 text-xs text-[#D6D3CB] truncate max-w-[180px] max-md:max-w-full max-md:whitespace-normal max-md:break-all" title={u.email}>{u.email}</td>
                            <td className="max-md:block max-md:!py-2 p-4 text-right" onClick={(e) => e.stopPropagation()}>
                              <div className="flex items-center justify-end gap-1.5 flex-wrap">
                                <button
                                  onClick={() => setSelectedUserForModal(u)}
                                  title={t('Inspect full profile & details', 'عرض الملف الكامل والتفاصيل')}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-[#141419] hover:bg-[#1A1A1F] text-white text-xs font-bold uppercase tracking-widest rounded-[12px] border border-[#1A1A1F]/50 transition-colors"
                                >
                                  <Sliders className="w-3 h-3" /> {t('Details', 'التفاصيل')}
                                </button>

                                {isSuperAdmin && (
                                  <button
                                    onClick={() => setPasswordModalUser(u)}
                                    disabled={busyUid === u.uid}
                                    title={isAr ? `تغيير / إعادة تعيين كلمة المرور لـ ${u.name || u.email}` : `${t('Change / Reset Password for', 'تغيير / إعادة تعيين كلمة المرور لـ')} ${u.name || u.email}`}
                                    className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-[#C9A227] hover:bg-[#C9A227] text-[#E4C766] border border-[#C9A227]/40 text-xs font-bold uppercase tracking-widest rounded-[12px] transition-colors disabled:opacity-50"
                                  >
                                    <Key className="w-3 h-3" /> {t('Reset Pass', 'إعادة كلمة السر')}
                                  </button>
                                )}

                                {isSuperAdminUser(u) ? (
                                  isFounderSuperAdmin(u.email) ? (
                                    <span
                                      className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-[#C9A227] text-[#E4C766] border border-[#C9A227]/40 text-xs font-black uppercase tracking-widest rounded-[12px]"
                                      title={t('Founder Super Admin (Permanent)', 'مشرف عام مؤسس (دائم)')}
                                    >
                                      <Crown className="w-3 h-3 text-[#E4C766]" /> {t('Founder', 'مؤسس')}
                                    </span>
                                  ) : norm(profile.email) === norm(u.email) ? (
                                    <span className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-[#141419] text-[#A7A7AD] border border-[#1A1A1F]/50 text-xs font-bold uppercase tracking-widest rounded-[12px]">
                                      {t('(You)', '(أنت)')}
                                    </span>
                                  ) : canManageSuperAdmin(profile, u) ? (
                                    <button
                                      onClick={() => handleToggleSuperAdmin(u, false)}
                                      disabled={busyUid === u.uid}
                                      title={t('Remove Super Admin', 'إزالة المشرف العام')}
                                      className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-[#C43D4D] hover:bg-[#C43D4D] text-[#E58F99] border border-[#C43D4D] text-xs font-bold uppercase tracking-widest rounded-[12px] transition-colors disabled:opacity-50"
                                    >
                                      {busyUid === u.uid ? <Loader2 className="w-3 h-3 animate-spin" /> : <UserMinus className="w-3 h-3" />} {t('Make Normal', 'تحويل لمستخدم')}
                                    </button>
                                  ) : (
                                    <span className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-[#C9A227] text-[#E4C766] border border-[#C9A227]/40 text-xs font-bold uppercase tracking-widest rounded-[12px]">
                                      <Crown className="w-3 h-3" /> {t('Super Admin', 'مشرف عام')}
                                    </span>
                                  )
                                ) : canManageSuperAdmin(profile, u) ? (
                                  <button
                                    onClick={() => handleToggleSuperAdmin(u, true)}
                                    disabled={busyUid === u.uid}
                                    title={t('Promote to Super Admin User', 'ترقية لمشرف عام')}
                                    className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-[#C9A227] hover:bg-[#C9A227] text-[#E4C766] border border-[#C9A227]/40 text-xs font-bold uppercase tracking-widest rounded-[12px] transition-colors disabled:opacity-50"
                                  >
                                    {busyUid === u.uid ? <Loader2 className="w-3 h-3 animate-spin" /> : <Crown className="w-3 h-3" />} {t('Make Super Admin', 'تعيين مشرف عام')}
                                  </button>
                                ) : null}

                                {canDeleteUser(u) && (
                                  <button
                                    onClick={() => handleDeleteUser(u)}
                                    className="inline-flex items-center p-1.5 bg-[#C43D4D] hover:bg-[#C43D4D] text-[#E58F99] border border-[#C43D4D] rounded-[12px] transition-colors"
                                    title={t('Delete User', 'حذف المستخدم')}
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                          );
                        }) : (
                          <tr>
                            <td colSpan={8} className="p-12 text-center text-[#6E6E75] font-medium">
                              {t('No users found matching', 'لا يوجد مستخدمون مطابقون لـ')} &quot;{searchTerm}&quot;
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* ════ VIEW 2: ACCESSIBILITY CENTER ════ */}
          {adminView === 'accessibility' && (
            <AdminAccessibilityTab
              users={users}
              copyToClipboard={copyToClipboard}
              isArabic={isAr}
            />
          )}

          {/* ════ VIEW 3: SYSTEM INSIGHTS & ANALYTICS ════ */}
          {adminView === 'analytics' && (
            <AdminAnalyticsTab
              users={users}
              isArabic={isAr}
            />
          )}

          {/* ════ VIEW 4: SUPER ADMIN DATABASE OPERATIONS HUB ════ */}
          {adminView === 'database' && (
            <AdminDatabaseHub
              isArabic={isAr}
              users={users}
              securityAudits={securityAudits}
              isAdmin={isAdmin}
              isSuperAdmin={isSuperAdmin}
              canManageAdmins={canManageAdmins}
              onlineUsersCount={onlineUsersCount}
              httpMetrics={httpMetrics}
              dbHealth={dbHealth}
              onDbHealthChange={setDbHealth}
              copyToClipboard={copyToClipboard}
              exportAllCsv={exportAllCsv}
            />
          )}

          {/* ════ VIEW 5: DEVTOOLS INSPECT SECURITY TRACKER ════ */}
          {adminView === 'security' && (
            <AdminSecurityTab
              isArabic={isAr}
              securityAudits={securityAudits}
              isInspectOwner={isInspectOwner}
              auditLimit={auditLimit}
              setAuditLimit={setAuditLimit}
              onClearAllAudits={handleClearAllAudits}
              isClearingAudits={isClearingAudits}
              copyToClipboard={copyToClipboard}
            />
          )}

          {/* ════ VIEW 6: BUSINESS TENANCY ════ */}
          {adminView === 'tenancy' && (
            <div className="space-y-6">
              <BusinessTenancyView isArabic={profile.language === 'Arabic' || profile.language === 'Egyptian Ammiya'} />
            </div>
          )}

          {/* ════ VIEW 7: DEVELOPER API CONSOLE ════ */}
          {adminView === 'api' && (
            <div className="space-y-6">
              <DeveloperApiConsole isArabic={profile.language === 'Arabic' || profile.language === 'Egyptian Ammiya'} />
            </div>
          )}

          {/* ════ VIEW 8: SYSTEM RESILIENCE ════ */}
          {adminView === 'resilience' && (
            <div className="space-y-6">
              <SystemResilienceDashboard isArabic={profile.language === 'Arabic' || profile.language === 'Egyptian Ammiya'} />
            </div>
          )}

        </div>
      </div>

      {/* ── PHOTO LIGHTBOX INSPECTION MODAL ──────────────────────────────── */}
      {photoLightboxUrl && (
        <div
          className="fixed inset-0 z-[100] bg-black/90 backdrop-blur-xl flex items-center justify-center p-4 animate-in fade-in duration-200"
          onClick={closePhotoLightbox}
        >
          <div
            className="relative max-w-lg w-full bg-[#141419] border border-[#1A1A1F]/60 rounded-[16px] overflow-hidden shadow-2xl p-6 space-y-4 animate-in zoom-in-95 duration-200"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="p-2 rounded-[12px] bg-[#1A1A1F]/40 text-[#E4C766] border border-[#C9A227]/30">
                  <Eye className="w-5 h-5" />
                </div>
                <div>
                  <h4 className="text-sm font-black text-white">
                    {photoLightboxUser?.name || photoLightboxUser?.email || t('User Profile Photo', 'الصورة الشخصية')}
                  </h4>
                  <p className="text-xs text-[#A7A7AD]">{photoLightboxUser?.email}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={closePhotoLightbox}
                aria-label={t('Close photo viewer', 'إغلاق عارض الصور')}
                className="min-h-[48px] p-2 text-[#A7A7AD] hover:text-white bg-[#141419] hover:bg-[#1A1A1F] rounded-full transition-colors focus-visible:ring-2 focus-visible:ring-primary focus:outline-none px-4 py-2.5"
                title={t('Close photo viewer', 'إغلاق عارض الصور')}
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            <div className="relative rounded-[16px] overflow-hidden bg-[#0C0C0F] border border-[#1A1A1F]/60 flex items-center justify-center p-2 min-h-[280px]">
              {photoLightboxUrl && !failedAvatarUrls[photoLightboxUrl] ? (
                <img
                  src={photoLightboxUrl}
                  alt={photoLightboxUser?.name || t('High resolution profile avatar', 'الصورة الشخصية بدقة عالية')}
                  onError={() => setFailedAvatarUrls(prev => ({ ...prev, [photoLightboxUrl!]: true }))}
                  className="max-h-[60vh] max-w-full rounded-[12px] object-contain shadow-2xl"
                />
              ) : (
                <div className="w-24 h-24 rounded-[16px] flex items-center justify-center font-black text-3xl bg-[#141419] border border-[#1A1A1F]/50 text-[#E4C766]">
                  {(photoLightboxUser?.name || photoLightboxUser?.email || '?').charAt(0).toUpperCase()}
                </div>
              )}
            </div>

            <div className="flex items-center justify-between pt-1">
              <div className="text-xs text-[#A7A7AD]">
                {photoLightboxUser && (() => {
                  const p = getUserPresenceStatus(photoLightboxUser);
                  return (
                    <span className="inline-flex items-center gap-1.5 font-semibold">
                      <span className={`w-2 h-2 rounded-full ${p.dotCls}`} />
                      {presenceLabel(p)}
                    </span>
                  );
                })()}
              </div>
              <div className="flex items-center gap-2">
                <a
                  href={photoLightboxUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#141419] hover:bg-[#1A1A1F] text-white rounded-[12px] text-xs font-bold transition-colors border border-[#1A1A1F]/50"
                >
                  {t('Open Original', 'فتح الأصلية')}
                </a>
                <button
                  onClick={() => copyToClipboard(photoLightboxUrl, t('Photo URL copied', 'تم نسخ رابط الصورة'))}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#C9A227] hover:bg-[#C9A227] text-white rounded-[12px] text-xs font-black transition-colors"
                >
                  <Copy className="w-3 h-3" /> {t('Copy URL', 'نسخ الرابط')}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ── USER DETAILS & PROFILE MODAL ─────────────────────────────────────── */}
      {selectedUserForModal && (
        <AdminUserDetailModal
          isArabic={isAr}
          user={selectedUserForModal}
          callerProfile={profile}
          onClose={() => setSelectedUserForModal(null)}
          onOpenPhotoLightbox={(url, u) => {
            setPhotoLightboxUrl(url);
            setPhotoLightboxUser(u);
          }}
          onOpenPasswordReset={(u) => setPasswordModalUser(u)}
          canManageAdmins={canManageAdmins}
          canManageSuperAdmin={canManageSuperAdmin}
          busyUid={busyUid}
          onToggleSuperAdmin={handleToggleSuperAdmin}
          onUpdatePoints={handleUpdatePoints}
          onUpdateCognitiveLevel={handleUpdateCognitiveLevel}
          onUpdateCountry={handleUpdateCountry}
          copyToClipboard={copyToClipboard}
        />
      )}

      {/* ── PASSWORD RESET MODAL ───────────────────────────────────────────── */}
      {passwordModalUser && (
        <AdminPasswordResetModal
          isArabic={isAr}
          user={passwordModalUser}
          isSending={isSendingPasswordReset}
          onClose={() => setPasswordModalUser(null)}
          onSendReset={handleSendPasswordReset}
        />
      )}

    </div>
  );
}
