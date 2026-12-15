import React, { useState } from 'react';
import { L } from '../lib/translations';
import {
  Compass,
  MapPin,
  Clock,
  CheckCircle,
  HelpCircle,
  Edit3,
  History,
  Sparkles,
  ChevronRight,
  ShieldCheck,
} from 'lucide-react';
import type {
  SpatialObjectIdentity,
  SpatialLocationObservation,
  SpatialDisambiguationResult,
} from '../types/spatialMemory2';
import { applySpatialCorrection } from '../lib/spatialMemoryEngine';

interface SpatialMemoryTrajectoryViewProps {
  uid: string;
  disambiguation?: SpatialDisambiguationResult;
  selectedObject?: SpatialObjectIdentity;
  onSelectCandidate?: (object: SpatialObjectIdentity) => void;
  onCorrectionApplied?: (updated: SpatialObjectIdentity) => void;
  lang?: 'en' | 'ar' | 'fr';
}

export const SpatialMemoryTrajectoryView: React.FC<SpatialMemoryTrajectoryViewProps> = ({
  uid,
  disambiguation,
  selectedObject,
  onSelectCandidate,
  onCorrectionApplied,
  lang = 'ar',
}) => {
  const isAr = lang === 'ar';
  const [currentObj, setCurrentObj] = useState<SpatialObjectIdentity | undefined>(
    selectedObject || disambiguation?.primaryMatch || disambiguation?.candidateMatches?.[0]
  );
  const [isEditing, setIsEditing] = useState(false);
  const [correctedRoom, setCorrectedRoom] = useState('');
  const [correctedSurface, setCorrectedSurface] = useState('');

  const handleSelect = (cand: SpatialObjectIdentity) => {
    setCurrentObj(cand);
    setIsEditing(false);
    if (onSelectCandidate) onSelectCandidate(cand);
  };

  const handleSaveCorrection = () => {
    if (!currentObj || !correctedRoom.trim() || !correctedSurface.trim()) return;

    const updated = applySpatialCorrection(uid, {
      userId: uid,
      targetObjectId: currentObj.id,
      category: currentObj.category,
      correctedRoomEn: correctedRoom.trim(),
      correctedRoomAr: correctedRoom.trim(),
      correctedSurfaceEn: correctedSurface.trim(),
      correctedSurfaceAr: correctedSurface.trim(),
    });

    setCurrentObj(updated);
    setIsEditing(false);
    setCorrectedRoom('');
    setCorrectedSurface('');
    if (onCorrectionApplied) onCorrectionApplied(updated);
  };

  return (
    <div className="rf-field-page w-full rounded-[16px] p-6 font-sans space-y-5 text-white">
      {/* Header */}
      <div className="flex items-center justify-between pb-4 border-b border-[#2A1216]/50">
        <div className="flex items-center gap-2.5">
          <span className="p-2 rounded-[12px] bg-[#C9A227] text-[#E4C766] border border-[#C9A227]/40">
            <Compass className="w-5 h-5" />
          </span>
          <div>
            <h3 className="text-base font-bold text-white">
              {isAr ? 'الذاكرة المكانية الذكية 2.0 (Spatial Memory)' : L('Spatial Memory 2.0 & Object Trajectory')}
            </h3>
            <p className="text-xs text-[#A7A7AD]">
              {isAr
                ? 'تتبع الكائنات الفيزيائية متعددة الهويات مع مسار الحركة الزمني وحلقة تصحيح المستخدم.'
                : L('Multi-instance physical object tracking with movement timeline and user correction loop.')}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#C9A227] border border-[#C9A227]/40 text-[#E4C766] text-xs font-mono">
          <ShieldCheck className="w-3 h-3" />
          <span>{isAr ? 'عزل تام للمستخدم' : L('Isolated User State')}</span>
        </div>
      </div>

      {/* Disambiguation Section if ambiguous */}
      {disambiguation?.isAmbiguous && disambiguation.candidateMatches.length > 1 && (
        <div className="p-4 rounded-[16px] bg-[#141419] border border-[#E4C766]/30 space-y-3">
          <div className="flex items-start gap-2 text-[#E4C766]">
            <HelpCircle className="w-4 h-4 mt-0.5 flex-shrink-0 text-[#E4C766]" />
            <p className="text-xs font-semibold leading-relaxed">
              {isAr ? disambiguation.clarificationPromptAr : L(disambiguation.clarificationPromptEn)}
            </p>
          </div>

          <div className="flex items-center gap-2 flex-wrap pt-1">
            {disambiguation.candidateMatches.map((cand) => {
              const isChosen = currentObj?.id === cand.id;
              return (
                <button
                  key={cand.id}
                  onClick={() => handleSelect(cand)}
                  className={`px-3.5 py-1.5 rounded-[12px] text-xs font-bold transition-all flex items-center gap-2 border ${
                    isChosen
                      ? 'bg-[#C9A227] text-white border-[#E4C766] shadow-md shadow-[#E4C766]/20'
                      : 'bg-[#141419] text-[#D6D3CB] border-[#2A1216]/50 hover:border-[#232327]'
                  }`}
                >
                  <MapPin className="w-3 h-3" />
                  <span>{isAr ? cand.labelAr : L(cand.labelEn)}</span>
                  <span className="text-xs opacity-75">
                    ({isAr ? cand.roomAr : L(cand.roomEn)})
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Active Object Details Card */}
      {currentObj ? (
        <div className="p-5 rounded-[16px] bg-[#08080A]/80 border border-[#2A1216]/60 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <span className="text-sm font-black text-white">
                  {isAr ? currentObj.labelAr : L(currentObj.labelEn)}
                </span>
                <span className="px-2 py-0.5 rounded-[12px] text-xs font-mono bg-[#141419] text-[#D6D3CB] border border-[#2A1216]/50">
                  {Math.round(currentObj.confidence * 100)}% {isAr ? 'دقة' : L('confidence')}
                </span>
                {currentObj.correctionsCount > 0 && (
                  <span className="px-2 py-0.5 rounded-[12px] text-xs font-mono bg-[#2A1216]/40 text-[#E4C766] border border-[#2A1216]/60">
                    {isAr ? `مصحح ${currentObj.correctionsCount}x` : `Corrected ${currentObj.correctionsCount}x`}
                  </span>
                )}
              </div>
              <p className="text-xs text-[#A7A7AD] mt-1">
                {isAr ? 'الموقع الحالي:' : L('Current Location:')}{' '}
                <span className="text-[#E4C766] font-semibold">
                  {isAr ? currentObj.surfaceAr : L(currentObj.surfaceEn)}
                </span>{' '}
                {isAr ? 'في' : 'in'}{' '}
                <span className="text-[#E4C766] font-semibold">
                  {isAr ? currentObj.roomAr : L(currentObj.roomEn)}
                </span>
              </p>
            </div>

            <button
              onClick={() => setIsEditing(!isEditing)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[12px] text-xs font-semibold bg-[#141419] hover:bg-[#1A1A1F] text-[#D6D3CB] transition-all border border-[#2A1216]/50"
            >
              <Edit3 className="w-3.5 h-3.5" />
              <span>{isAr ? 'تصحيح يدوي' : L('Correct Location')}</span>
            </button>
          </div>

          {/* Correction Input Form */}
          {isEditing && (
            <div className="p-4 rounded-[12px] bg-[#141419] border border-[#2A1216]/50 space-y-3 animate-in fade-in">
              <div className="text-xs font-bold text-[#D6D3CB]">
                {isAr ? 'أين يوجد هذا الشيء بالضبط؟' : L('Where is this item actually located?')}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <input
                  type="text"
                  placeholder={isAr ? 'الغرفة (مثال: غرفة المعيشة)' : L('Room (e.g. Living Room)')}
                  value={correctedRoom}
                  onChange={(e) => setCorrectedRoom(e.target.value)}
                  className="min-h-[48px] px-4 py-2.5 rounded-[12px] bg-[#08080A] border border-[#2A1216]/50 text-sm text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-[#C9A227] focus:border-[#E4C766]"
                />
                <input
                  type="text"
                  placeholder={isAr ? 'السطح (مثال: ترابيزة القهوة)' : L('Surface (e.g. Coffee Table)')}
                  value={correctedSurface}
                  onChange={(e) => setCorrectedSurface(e.target.value)}
                  className="min-h-[48px] px-4 py-2.5 rounded-[12px] bg-[#08080A] border border-[#2A1216]/50 text-sm text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-[#C9A227] focus:border-[#E4C766]"
                />
              </div>
              <div className="flex justify-end gap-2 pt-1">
                <button
                  onClick={() => setIsEditing(false)}
                  className="px-3 py-1.5 rounded-[12px] text-xs text-[#A7A7AD] hover:text-[#D6D3CB]"
                >
                  {isAr ? 'إلغاء' : L('Cancel')}
                </button>
                <button
                  onClick={handleSaveCorrection}
                  disabled={!correctedRoom.trim() || !correctedSurface.trim()}
                  className="px-4 py-1.5 rounded-[12px] text-xs font-bold bg-[#C9A227] text-white hover:bg-[#E4C766] disabled:opacity-50 transition-all"
                >
                  {isAr ? 'حفظ التصحيح' : L('Save Correction')}
                </button>
              </div>
            </div>
          )}

          {/* Movement Trajectory Timeline */}
          {currentObj.movementHistory && currentObj.movementHistory.length > 0 && (
            <div className="pt-3 border-t border-[#2A1216]/60">
              <div className="flex items-center gap-2 mb-3 text-xs font-bold text-[#D6D3CB]">
                <History className="w-3.5 h-3.5 text-[#E4C766]" />
                <span>{isAr ? 'سجل مسار الحركة الزمني (Movement History)' : L('Chronological Movement Timeline')}</span>
              </div>

              <div className="relative pl-5 space-y-3 before:absolute before:left-2 before:top-2 before:bottom-2 before:w-0.5 before:bg-[#141419]">
                {currentObj.movementHistory.map((obs, idx) => {
                  const isLatest = idx === currentObj.movementHistory.length - 1;
                  return (
                    <div key={idx} className="relative text-xs">
                      <span
                        className={`absolute -left-5 top-1 w-2.5 h-2.5 rounded-full border-2 ${
                          isLatest
                            ? 'bg-[#E4C766] border-[#E4C766]/40 shadow-sm shadow-[#E4C766]/20'
                            : 'bg-[#1A1A1F] border-[#232327]'
                        }`}
                      />
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-semibold text-white">
                          {isAr ? obs.surfaceAr : L(obs.surfaceEn)}
                        </span>
                        <span className="text-[#A7A7AD]">
                          {isAr ? `في ${obs.roomAr}` : `in ${obs.roomEn}`}
                        </span>
                        <span className="text-xs font-mono text-[#6E6E75]">
                          {new Date(obs.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="py-8 text-center text-xs text-[#6E6E75]">
          {isAr ? 'لا توجد كائنات مكانية مسجلة حالياً.' : L('No spatial objects recorded yet.')}
        </div>
      )}
    </div>
  );
};

export default SpatialMemoryTrajectoryView;
