import { useState, useEffect } from "react";
import { UserProfile } from "../types";
import { db, handleFirestoreError, OperationType } from "../lib/firebase";
import { collection, onSnapshot, query, where, limit } from "firebase/firestore";
import { localize } from "../lib/translations";
import { Users, Activity, Mail, Loader2, Eye, Accessibility, AlertTriangle, Building2, ArrowLeft } from "lucide-react";

/**
 * OrgDashboard — the organization (charity) staff view INSIDE the disability hub.
 *
 * An "org manager" (isOrgManager + organization code, granted by a super admin)
 * sees ONLY the users who signed up with their organization's code. Read-only:
 * follow-up stats and a roster — no delete/promote powers of any kind.
 */
interface OrgDashboardProps {
  profile: UserProfile;
  onNavigateBack?: () => void;
}


/** ISO string of the user's MOST-RECENT activity signal, or undefined. */
function lastActiveIso(u: UserProfile): string | undefined {
  const ts = [u.lastActiveDate, u.lastQuizDate, ...(u.chatThreads || []).map((t) => t.updatedAt)]
    .filter(Boolean) as string[];
  if (ts.length === 0) return undefined;
  return ts.reduce((a, b) => (new Date(b).getTime() > new Date(a).getTime() ? b : a));
}

function daysSinceActive(u: UserProfile): number {
  // Most-recent signal (newest thread, not the oldest) so active members
  // never read as idle.
  const iso = lastActiveIso(u);
  if (!iso) return Infinity;
  const t = new Date(iso).getTime();
  if (isNaN(t)) return Infinity;
  return (Date.now() - t) / 86400000;
}

export default function OrgDashboard({ profile, onNavigateBack }: OrgDashboardProps) {
  const [members, setMembers] = useState<UserProfile[]>([]);
  const [loading, setLoading] = useState(true);
  const org = (profile.organization || '').trim();
  const L = (en: string, ar: string) => localize(profile.language, en, ar);

  useEffect(() => {
    if (!org || !profile.isOrgManager) { setLoading(false); return; }
    // Scoped query: ONLY this organization's users (enforced by firestore.rules too).
    const q = query(collection(db, "users"), where("organization", "==", org), limit(500));
    const unsub = onSnapshot(q, (snap) => {
      const rows: UserProfile[] = [];
      snap.forEach((d) => rows.push({ ...(d.data() as UserProfile), uid: d.id }));
      rows.sort((a, b) => daysSinceActive(a) - daysSinceActive(b));
      setMembers(rows);
      setLoading(false);
    }, (err) => {
      handleFirestoreError(err, OperationType.LIST, "users");
      setLoading(false);
    });
    return () => unsub();
  }, [org, profile.isOrgManager]);

  if (!profile.isOrgManager || !org) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center p-10 text-center">
        <Building2 className="w-12 h-12 text-faint mb-3" />
        <p className="text-sm font-bold text-text-muted max-w-sm">
          {L("This dashboard is for organization staff. Ask the platform team to activate your organization access.",
             "اللوحة دي مخصصة لمشرفي الجهات. اطلب من فريق المنصة تفعيل صلاحية جهتك.")}
        </p>
      </div>
    );
  }

  const active7 = members.filter((u) => daysSinceActive(u) <= 7).length;
  const idle14 = members.filter((u) => { const d = daysSinceActive(u); return d >= 14 && d !== Infinity; });

  const formatDate = (iso?: string) => {
    if (!iso) return L("Never", "لم يبدأ");
    return new Date(iso).toLocaleDateString(profile.language === 'English' ? 'en-GB' : 'ar-EG');
  };

  return (
    <div className="rf-field-page w-full h-full overflow-y-auto custom-scrollbar p-4 md:p-8">
      <div className="max-w-5xl mx-auto space-y-5 pb-24">
        {/* Header */}
        <div className="flex items-center gap-3">
          {onNavigateBack && (
            <button
              type="button"
              onClick={onNavigateBack}
              aria-label={L("Back to Dashboard Hub", "الرجوع للوحة الميزات الرئيسية")}
              title={L("Back to Dashboard Hub", "الرجوع للوحة الميزات الرئيسية")}
              className="min-h-[44px] min-w-[44px] px-3.5 py-2 rounded-[12px] bg-[#08080A] hover:bg-[#141419] border border-[#2A1216]/60 text-[#D6D3CB] hover:text-white transition-all shadow-sm active:scale-95 flex items-center justify-center gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            >
              <ArrowLeft className="w-4 h-4 rtl:rotate-180" />
              <span className="text-xs font-bold">{L("Back", "رجوع")}</span>
            </button>
          )}
          <div className="p-3 bg-primary-soft rounded-[12px]">
            <Building2 className="w-6 h-6 text-primary" />
          </div>
          <div>
            <h2 className="text-lg font-black text-text-main leading-none">
              {L("Organization Dashboard", "لوحة متابعة الجهة")}
              <span className="ms-2 text-xs font-black text-primary bg-primary-soft px-2 py-0.5 rounded-[12px] align-middle">{org}</span>
            </h2>
            <p className="text-xs font-bold text-text-muted uppercase tracking-widest mt-1.5">
              {L("Your organization's users only — follow-up view", "مستخدمو جهتك فقط — لوحة متابعة")}
            </p>
          </div>
        </div>

        {/* KPIs — single column on narrow phones so the numbers stay readable */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {[
            { label: L("Total users", "إجمالي المستخدمين"), value: members.length, Icon: Users, cls: "bg-primary-soft text-primary" },
            { label: L("Active · 7 days", "نشطون · ٧ أيام"), value: active7, Icon: Activity, cls: "bg-[#C9A227] text-[#E4C766]" },
            { label: L("Need follow-up", "محتاجون متابعة"), value: idle14.length, Icon: AlertTriangle, cls: "bg-[#C9A227] text-[#E4C766]" },
          ].map(({ label, value, Icon, cls }) => (
            <div key={label} className="bg-[#08080A]/95 border border-[#2A1216]/60 shadow-lg backdrop-blur-md rounded-[16px] p-4 flex items-center gap-3">
              <div className={`p-2.5 rounded-[12px] ${cls}`}><Icon className="w-5 h-5" /></div>
              <div>
                <div className="text-2xl font-black text-[#08080A] dark:text-white leading-none tabular-nums">{value}</div>
                <div className="text-xs font-bold text-[#A7A7AD] uppercase tracking-widest mt-1">{label}</div>
              </div>
            </div>
          ))}
        </div>

        {/* Roster */}
        {loading ? (
          <div className="flex items-center justify-center p-16">
            <Loader2 className="w-8 h-8 text-primary animate-spin" />
          </div>
        ) : (
          <div className="bg-[#08080A]/95 border border-[#2A1216]/60 shadow-2xl rounded-[16px] overflow-hidden backdrop-blur-md">
            <div className="md:overflow-x-auto">
              <table className="w-full text-start border-collapse max-md:block">
                <thead className="max-md:hidden">
                  <tr className="bg-[#08080A]/80 text-xs uppercase font-black tracking-widest text-[#A7A7AD] border-b border-[#2A1216]/60">
                    <th className="p-4 text-start">{L("User", "المستخدم")}</th>
                    <th className="p-4 text-start">{L("Disability", "نوع الإعاقة")}</th>
                    <th className="p-4 text-start">{L("Mode", "الوضع")}</th>
                    <th className="p-4 text-start">{L("Status", "الحالة")}</th>
                    <th className="p-4 text-start">{L("Last active", "آخر نشاط")}</th>
                    <th className="p-4 text-end">{L("Contact", "تواصل")}</th>
                  </tr>
                </thead>
                <tbody className="text-sm font-medium text-[#D6D3CB] divide-y border-[#232327] max-md:block">
                  {members.length > 0 ? members.map((u) => {
                    const d = daysSinceActive(u);
                    const idle = d >= 14 && d !== Infinity;
                    return (
                      <tr key={u.uid} className={(idle ? "bg-[#C9A227] hover:bg-white/[0.02]" : "hover:bg-white/[0.02]") + " max-md:block max-md:border-b max-md:border-[#2A1216]/60"}>
                        <td className="p-4 font-bold text-[#08080A] dark:text-white max-md:block max-md:!py-2">{u.name || u.email?.split('@')[0] || L("Unnamed", "بدون اسم")}</td>
                        <td className="p-4 max-md:block max-md:!py-2">
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[12px] text-xs font-black uppercase tracking-wider bg-[#08080A]/80 text-[#D6D3CB] border border-[#2A1216]/50/50">
                            <Eye className="w-3.5 h-3.5 text-[#E4C766]" /> {L("Visual", "بصري")}
                          </span>
                        </td>
                        <td className="p-4 text-xs font-bold text-[#A7A7AD] max-md:block max-md:!py-2">{u.accessibilityMode ? L("Visual", "بصري") : '—'}</td>
                        <td className="p-4 max-md:block max-md:!py-2">
                          {d <= 7 ? (
                            <span className="inline-flex items-center gap-1.5 text-xs font-black uppercase text-[#E4C766]">
                              <span className="w-1.5 h-1.5 rounded-full bg-[#C9A227] animate-pulse" /> {L("Active", "نشط")}
                            </span>
                          ) : d === Infinity ? (
                            <span className="text-xs font-black uppercase text-[#6E6E75]">{L("Never", "لم يبدأ")}</span>
                          ) : (
                            <span className="text-xs font-black uppercase text-[#E4C766] tabular-nums">
                              {Math.floor(d)} {L("d idle", "يوم خمول")}
                            </span>
                          )}
                        </td>
                        <td className="p-4 text-xs font-bold text-[#A7A7AD] max-md:block max-md:!py-2">{formatDate(lastActiveIso(u))}</td>
                        <td className="p-4 text-end max-md:block max-md:!py-2">
                          <a
                            href={`mailto:${u.email}`}
                            className="inline-flex items-center gap-2 px-3 py-1.5 bg-[#141419] hover:bg-[#1A1A1F] text-white text-xs font-bold uppercase tracking-widest rounded-[12px] transition-colors border border-[#2A1216]/50"
                          >
                            <Mail className="w-3 h-3" /> {L("Email", "إيميل")}
                          </a>
                        </td>
                      </tr>
                    );
                  }) : (
                    <tr>
                      <td colSpan={6} className="p-10 text-center text-[#6E6E75] font-medium">
                        {L(`No users have joined with the ${org} code yet.`, `لسه مفيش مستخدمين سجّلوا بكود ${org}.`)}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        <p className="text-xs text-faint font-medium">
          {L("Read-only view: organization staff can follow up but cannot modify or delete accounts.",
             "لوحة قراءة فقط: مشرف الجهة يتابع مستخدميه ولا يمكنه تعديل أو حذف أي حساب.")}
        </p>
      </div>
    </div>
  );
}
