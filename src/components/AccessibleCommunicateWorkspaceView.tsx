/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * 
 * Rafiqi (رفيقي) — Phase 11: Accessible Communication Assistant Workspace
 * 
 * Comprehensive communication suite for blind and visually impaired users:
 * 1. Legitimate Human Assistance & Live Video Sharing with explicit consent and kill switch
 * 2. Handwriting Reader with uncertainty marking and source inspection
 * 3. Form & Document Reader separating required from optional fields (no data fabrication)
 * 4. Voice Message Transcriber & Summarizer preserving original audio
 * 5. Social Image Describer & Reply Drafter with strict review-before-send boundaries
 * 6. Currency & Payment Guidance with anti-transaction and anti-counterfeiting guards
 */

import HeaderMenu, { ToolSwitcherSlot } from './HeaderMenu';
import { ClampedNotice } from './ui/ClampedNotice';
import React, { useState, useEffect, useRef } from 'react';
import {
  Users,
  Video,
  FileText,
  Volume2,
  Image as ImageIcon,
  Banknote,
  ShieldCheck,
  AlertTriangle,
  ArrowLeft,
  Menu,
  Play,
  Square,
  Copy,
  Check,
  RefreshCw,
  Eye,
  Camera,
  Mic,
  MicOff,
  PhoneOff,
  AlertCircle,
  HelpCircle,
  Send,
  ZoomIn,
  Sparkles,
  CheckCircle2,
  ExternalLink,
  ChevronRight,
  Ear,
  Info,
} from 'lucide-react';
import { UserProfile } from '../types';
import { localize, isArabicLocale, L } from '../lib/translations';
import { speak, stopSpeaking } from '../lib/tts';
import { toast } from './Toast';
import {
  HUMAN_ASSIST_DISCLAIMER_AR,
  HUMAN_ASSIST_DISCLAIMER_EN,
  HumanAssistanceSession,
  AssistanceSessionState,
  AssistanceProviderType,
  createInitialAssistanceSession,
  updateAssistanceSessionState,
  parseHandwrittenText,
  HandwritingParseResult,
  analyzeCommunicationForm,
  FormExplanationResult,
  evaluatePaymentGuidance,
  PaymentGuidanceResult,
} from '../lib/communicateEngine';
import { downscaleImageFile, readImageWithPrompt, askTextWithPrompt } from '../lib/visionRead';
import { transcribeAudioLecture, generateLectureSummary } from '../lib/audioTranscriptionEngine';

export type CommunicateToolId =
  | 'human_assist'
  | 'handwriting'
  | 'form_reader'
  | 'voice_notes'
  | 'social_assistant'
  | 'payment_guidance'

// 'form_reader' is intentionally not listed: the Form & Invoice tool was removed
// from the UI at the user's request. Its engine and screen stay in place,
// unreachable, so nothing that shared them breaks.
// 'payment_guidance' is intentionally not listed: the Payment & Currency tool was
// removed at the user's request. The Visual assistant already reads banknotes and
// payment slips from a real photo. Its engine and screen stay in place, unreachable.
const VALID_COMMUNICATE_TOOLS: readonly CommunicateToolId[] = ['human_assist', 'handwriting', 'voice_notes', 'social_assistant'];


interface AccessibleCommunicateWorkspaceViewProps {
  profile: UserProfile;
  onMenuClick: () => void;
  onNavigateBack: () => void;
  initialTool?: CommunicateToolId;
  isDarkMode?: boolean;
}

export default function AccessibleCommunicateWorkspaceView({
  profile,
  onMenuClick,
  onNavigateBack,
  initialTool = 'human_assist',
  isDarkMode = true,
}: AccessibleCommunicateWorkspaceViewProps) {
  const isAr = isArabicLocale(profile.language);

  // Active Tool state
  const [activeTool, setActiveTool] = useState<CommunicateToolId>(() =>
    VALID_COMMUNICATE_TOOLS.includes(initialTool) ? initialTool : 'human_assist'
  );
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [showPrivacyModal, setShowPrivacyModal] = useState(false);

  // ── 1. HUMAN ASSISTANCE STATE ──
  const [session, setSession] = useState<HumanAssistanceSession>(() => createInitialAssistanceSession('trusted_contact'));
  const [selectedProvider, setSelectedProvider] = useState<AssistanceProviderType>('trusted_contact');

  // ── 2. HANDWRITING READER STATE ──
  const [hwPreview, setHwPreview] = useState<string | null>(null);
  const [hwText, setHwText] = useState<string | null>(null);
  const [hwStatus, setHwStatus] = useState<'idle' | 'working' | 'done' | 'error'>('idle');
  const [hwError, setHwError] = useState<string | null>(null);

  // ── 3. FORM ASSISTANT STATE ──
  const [formInput, setFormInput] = useState(
    'استمارة تسجيل بطاقة الخدمات المتكاملة\nالاسم: أحمد مصطفى\nالرقم القومي: \nرقم الهاتف: \nالبريد: \nالتوقيع: '
  );
  const [formResult, setFormResult] = useState<FormExplanationResult | null>(() =>
    analyzeCommunicationForm('استمارة تسجيل بطاقة الخدمات المتكاملة', 'Arabic')
  );
  const [isReviewConfirmed, setIsReviewConfirmed] = useState(false);

  // ── 4. VOICE NOTE STATE ──
  // Nothing is shown until she picks a real recording: no sample transcript.
  const [voiceFile, setVoiceFile] = useState<File | null>(null);
  const [voiceAudioUrl, setVoiceAudioUrl] = useState<string | null>(null);
  const [voiceDuration, setVoiceDuration] = useState<number | null>(null);
  const [voiceStatus, setVoiceStatus] = useState<'idle' | 'working' | 'done' | 'error'>('idle');
  const [voiceProgress, setVoiceProgress] = useState<string>('');
  const [voiceTranscript, setVoiceTranscript] = useState<string | null>(null);
  const [voiceSummary, setVoiceSummary] = useState<string | null>(null);
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [isVoiceCopied, setIsVoiceCopied] = useState(false);
  const voiceAudioRef = useRef<HTMLAudioElement | null>(null);

  // ── 5. SOCIAL ASSISTANT STATE ── starts empty, nothing invented
  const [socialPreview, setSocialPreview] = useState<string | null>(null);
  const [socialDescription, setSocialDescription] = useState<string | null>(null);
  const [socialStatus, setSocialStatus] = useState<'idle' | 'working' | 'done' | 'error'>('idle');
  const [socialError, setSocialError] = useState<string | null>(null);
  const [incomingMessageText, setIncomingMessageText] = useState('');
  const [replyTone, setReplyTone] = useState<'polite' | 'casual' | 'formal'>('polite');
  const [replyText, setReplyText] = useState('');
  const [replyStatus, setReplyStatus] = useState<'idle' | 'working' | 'error'>('idle');
  const [isCopied, setIsCopied] = useState(false);

  const handleSocialImagePicked = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setSocialError(isAr ? 'اختار صورة (jpg أو png).' : L('Choose an image (jpg or png).'));
      return;
    }
    setSocialError(null);
    setSocialDescription(null);
    setSocialStatus('working');
    try {
      const dataUrl = await downscaleImageFile(file);
      setSocialPreview(dataUrl);
      const prompt = isAr
        ? 'صف هذه الصورة لشخص كفيف بالعربية المصرية البسيطة في بضع جمل. اذكر الأشخاص والأشياء والمكان وأي نص مكتوب فيها كما هو. لا تخمن ما لا يظهر. إذا لم تكن متأكداً قل ذلك.'
        : 'Describe this image for a blind person in a few plain sentences. Mention people, objects, the place and any visible text exactly as written. Do not guess what is not visible. Say when you are unsure.';
      const res = await readImageWithPrompt(dataUrl, prompt);
      if (res.ok && res.text) {
        setSocialDescription(res.text);
        setSocialStatus('done');
      } else {
        setSocialStatus('error');
        setSocialError(
          res.reason === 'too-large'
            ? (isAr ? 'الصورة كبيرة قوي. جرّب صورة أصغر.' : L('The image is too large. Try a smaller one.'))
            : (isAr ? 'الوصف ماحصلش. الخدمة ماردتش، ومفيش وصف متألف معروض. جرّب تاني.' : L('Description did not happen. The service did not answer, and no invented description is shown. Try again.'))
        );
      }
    } catch {
      setSocialStatus('error');
      setSocialError(isAr ? 'مقدرتش أفتح الصورة دي.' : L('Could not open that image.'));
    }
  };

  const handleHandwritingPicked = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setHwError(isAr ? 'اختار صورة (jpg أو png).' : L('Choose an image (jpg or png).'));
      return;
    }
    setHwError(null);
    setHwText(null);
    setHwStatus('working');
    try {
      const dataUrl = await downscaleImageFile(file, 1800, 0.9);
      setHwPreview(dataUrl);
      const prompt = isAr
        ? 'اقرأ النص المكتوب بخط اليد في الصورة كما هو بالضبط، سطر بسطر. أي كلمة مش متأكد منها اكتبها بين أقواس مربعة وعلامة استفهام هكذا [كلمة؟]. أي كلمة مش مقروءة خالص اكتب مكانها [غير مقروء]. لا تخمن ولا تكمل ولا تصحح الجرعات أو الأسماء. لو مفيش خط يد قل: لا يوجد نص مقروء.'
        : 'Transcribe the handwriting in the image exactly as written, line by line. Put any word you are not sure about in square brackets with a question mark, like [word?]. Write [cannot read] for any word you cannot read at all. Do not guess, complete or correct doses or names. If there is no handwriting, say: No readable text.';
      const res = await readImageWithPrompt(dataUrl, prompt);
      if (res.ok && res.text) {
        setHwText(res.text);
        setHwStatus('done');
      } else {
        setHwStatus('error');
        setHwError(
          res.reason === 'too-large'
            ? (isAr ? 'الصورة كبيرة قوي. جرّب صورة أصغر.' : L('The image is too large. Try a smaller one.'))
            : (isAr ? 'القراءة ماحصلتش. الخدمة ماردتش، ومفيش نص متألف معروض. جرّب تاني.' : L('Reading did not happen. The service did not answer, and no invented text is shown. Try again.'))
        );
      }
    } catch {
      setHwStatus('error');
      setHwError(isAr ? 'مقدرتش أفتح الصورة دي.' : L('Could not open that image.'));
    }
  };

  const handleDraftReply = async (tone: 'polite' | 'casual' | 'formal') => {
    setReplyTone(tone);
    if (!incomingMessageText.trim()) return;
    setReplyStatus('working');
    const toneAr = tone === 'polite' ? 'مهذبة' : tone === 'casual' ? 'ودية' : 'رسمية';
    const prompt = isAr
      ? `اكتب مسودة رد قصير ${toneAr} بالعربية على الرسالة التالية. لا تضف وعوداً أو مواعيد أو معلومات لم ترد في الرسالة، واترك [..] مكان أي معلومة ينقصها المستخدم. اكتب نص الرد فقط.

الرسالة:
${incomingMessageText}`
      : `Write a short ${tone} draft reply to the message below. Do not add promises, times or facts that are not in the message; put [..] where the user must fill something in. Output the reply text only.

Message:
${incomingMessageText}`;
    const res = await askTextWithPrompt(prompt);
    if (res.ok && res.text) {
      setReplyText(res.text);
      setReplyStatus('idle');
    } else {
      setReplyStatus('error');
    }
  };

  // ── 6. PAYMENT GUIDANCE STATE ──
  const [paymentOcrText, setPaymentOcrText] = useState(
    'إشعار دفع خدمة فوري رقم الكود: 78923412 المطلوب: 180 ج.م صلاحية الكود: 24 ساعة'
  );
  const [paymentResult, setPaymentResult] = useState<PaymentGuidanceResult | null>(() =>
    evaluatePaymentGuidance(
      'إشعار دفع خدمة فوري رقم الكود: 78923412 المطلوب: 180 ج.م',
      'مئتا جنيه مصري (200 EGP)',
      'Arabic'
    )
  );

  // Speech helper
  const speakText = (text: string) => {
    if (!text) return;
    stopSpeaking();
    setIsSpeaking(true);
    speak(text, isAr ? 'ar-SA' : 'en-US', {
      onEnd: () => setIsSpeaking(false),
      onError: () => setIsSpeaking(false),
    });
  };

  const stopAudio = () => {
    stopSpeaking();
    setIsSpeaking(false);
    if (voiceAudioRef.current) voiceAudioRef.current.pause();
  };

  // The recording is sent whole in one request, so the real ceiling is the
  // 3 MB the AI route accepts (4 MB of base64). Checked before sending.
  const VOICE_NOTE_MAX_BYTES = 3 * 1024 * 1024;
  const VOICE_NOTE_FORMATS = ['.m4a', '.mp3', '.wav', '.ogg'];

  const countUnclearParts = (text: string): number =>
    (text.match(/\[(غير مسموع|غير واضح|inaudible|unclear)\]/gi) || []).length;

  const handleVoiceFilePicked = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    const lowerName = file.name.toLowerCase();
    if (!VOICE_NOTE_FORMATS.some((ext) => lowerName.endsWith(ext))) {
      const msg = isAr
        ? 'الملف ده مش بصيغة صوت بنقبلها. اختار ملف m4a أو mp3 أو wav أو ogg.'
        : L('That file is not one of the accepted audio formats. Choose an m4a, mp3, wav or ogg file.');
      setVoiceError(msg);
      toast.error(msg);
      speakText(msg);
      return;
    }

    if (file.size > VOICE_NOTE_MAX_BYTES) {
      const sizeMb = (file.size / (1024 * 1024)).toFixed(1);
      const msg = isAr
        ? `حجم الملف ${sizeMb} ميجا، والحد الأقصى 3 ميجا، لأن التسجيل كله بيتبعت للخدمة في طلب واحد. قسّم التسجيل أو استخدم رسالة أقصر.`
        : L(`This file is ${sizeMb} MB. The limit is 3 MB, because the whole recording is sent to the AI service in one request. Split it or use a shorter note.`);
      setVoiceError(msg);
      toast.error(msg);
      speakText(msg);
      return;
    }

    if (voiceAudioUrl) URL.revokeObjectURL(voiceAudioUrl);
    setVoiceFile(file);
    setVoiceAudioUrl(URL.createObjectURL(file));
    setVoiceDuration(null);
    setVoiceTranscript(null);
    setVoiceSummary(null);
    setVoiceError(null);
    setIsVoiceCopied(false);
    setVoiceStatus('working');
    setVoiceProgress(isAr ? 'جاري إرسال التسجيل للتفريغ...' : L('Sending the recording to be transcribed...'));

    try {
      const result = await transcribeAudioLecture(file, file.name, {
        language: isAr ? 'ar' : 'en',
        profile,
        onProgress: (_pct, message) => setVoiceProgress(message || ''),
      });
      const transcript = (result.transcript || '').trim();
      if (!transcript) {
        const msg = isAr
          ? 'الخدمة ردت من غير أي نص، فمفيش تفريغ نعرضه. جرّب تسجيل أوضح أو أقرب للميكروفون.'
          : L('The service came back with no text, so there is nothing to show. Try a clearer recording, closer to the microphone.');
        setVoiceStatus('error');
        setVoiceError(msg);
        toast.error(msg);
        return;
      }
      setVoiceTranscript(transcript);
      setVoiceStatus('done');
      setVoiceProgress('');

      try {
        const summary = await generateLectureSummary(transcript, 'short', isAr ? 'ar' : 'en', profile);
        setVoiceSummary((summary || '').trim() || null);
      } catch {
        setVoiceSummary(null);
      }
    } catch (err: any) {
      setVoiceStatus('error');
      const msg = isAr
        ? 'التفريغ ماحصلش. الخدمة ماردتش أو حصل خطأ في الشبكة، ومفيش نص متألف معروض هنا. جرّب تاني.'
        : L('Transcription did not happen. The service did not answer or the network failed, and no invented text is shown here. Try again.');
      setVoiceError(msg);
      toast.error(msg);
      console.warn('Voice note transcription failed:', err);
    }
  };

  // Human Assistance Actions
  const handleStartAssistanceRequest = () => {
    // Human assistance is NOT a live service yet. Never fake a connection:
    // a blind user must never believe a real human is watching their camera.
    // Record that consent was reviewed, keep the session idle, and say plainly
    // that the service is under development and nothing is being shared.
    const reviewed = updateAssistanceSessionState(session, 'idle');
    reviewed.consent = {
      userAgreed: true,
      shareCamera: false,
      shareMicrophone: false,
      shareLocation: false,
      consentTimestamp: Date.now(),
    };
    setSession(reviewed);

    const unavailableMsg = isAr
      ? 'خدمة المساعدة البشرية المباشرة لسه قيد التطوير ومش متاحة دلوقتي. مفيش أي شخص حقيقي متصل، والكاميرا والميكروفون مش بتبث أي حاجة. هنعلمك أول ما الخدمة تشتغل فعلاً.'
      : L('Live human assistance is still under development and not available yet. No real person is connected, and your camera and microphone are not broadcasting anything. We will let you know once the service is truly live.');
    toast.info(unavailableMsg, isAr ? 'الخدمة قيد التطوير' : L('Under development'), 8000);
    speakText(unavailableMsg);
  };

  const handleDisconnectAssistance = () => {
    const disconnectedSession = updateAssistanceSessionState(session, 'disconnected');
    setSession(disconnectedSession);
    const msg = isAr ? 'تم إنهاء جلسة المساعدة وقطع بث الكاميرا والميكروفون فوراً.' : L('Assistance stream terminated immediately. Camera and audio stopped.');
    toast.success(msg);
    speakText(msg);
  };

  // Tools definition
  const tools: Array<{ id: CommunicateToolId; titleAr: string; titleEn: string; icon: any }> = [
    { id: 'human_assist', titleAr: 'المساعدة البشرية المباشرة', titleEn: 'Human & Video Assist', icon: Users },
    { id: 'handwriting', titleAr: 'قارئ الخط اليدوي', titleEn: 'Handwriting Reader', icon: FileText },
    { id: 'voice_notes', titleAr: 'تفريغ وتلخيص الرسائل الصوتية', titleEn: 'Voice Notes & Summaries', icon: Volume2 },
    { id: 'social_assistant', titleAr: 'وصف صور وصياغة الردود', titleEn: 'Social & Messaging', icon: ImageIcon },
  ];

  return (
    <div
      className={`w-full min-w-0 max-w-full overflow-x-hidden min-h-screen flex flex-col ${
        isDarkMode ? 'bg-[#0A2342] text-[#F8FAFC]' : 'tool-light bg-[#F5F9FD] text-[#0A2342]'
      } font-sans selection:bg-[#1769AA]/30`}
      dir={isAr ? 'rtl' : 'ltr'}
    >
      {/* Screen reader live announcements */}
      <div role="status" aria-live="polite" aria-atomic="true" className="sr-only">
        {isSpeaking ? (isAr ? 'جاري القراءة الصوتية للإرشادات...' : L('Speaking communication guidance...')) : ''}
        {session.sharingNoticeAr}
      </div>

      {/* ── HEADER ── */}
      <header
        role="banner"
        className="sticky top-0 z-30 flex items-center justify-between gap-2 px-3 sm:px-6 py-2.5 bg-[#112C4F]/95 backdrop-blur-md border-b border-[#24476F] shadow-md"
      >
        <div className="flex items-center gap-3 min-w-0 flex-1">
          <button
            type="button"
            onClick={onNavigateBack}
            aria-label={localize(profile.language, 'Back to Move & Explore', 'الرجوع للقسم السابق')}
            className="min-h-[44px] min-w-[44px] p-2.5 rounded-xl bg-[#17355C] border border-[#24476F] text-[#94A3B8] hover:text-white hover:border-[#1769AA] transition-all cursor-pointer flex items-center justify-center focus-visible:ring-2 focus-visible:ring-[#F59E0B]"
          >
            <ArrowLeft className={`w-5 h-5 ${isAr ? 'rotate-180' : ''}`} />
          </button>

          <button
            type="button"
            onClick={onMenuClick}
            aria-label={localize(profile.language, 'Open navigation menu', 'فتح القائمة الرئيسية')}
            className="hidden min-h-[44px] min-w-[44px] p-2.5 rounded-xl bg-[#17355C] border border-[#24476F] text-[#94A3B8] hover:text-white cursor-pointer flex items-center justify-center focus-visible:ring-2 focus-visible:ring-[#F59E0B]"
          >
            <Menu className="w-5 h-5" />
          </button>

          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="hidden text-xs font-bold uppercase tracking-widest px-2 py-0.5 rounded-md bg-[#1769AA]/20 text-[#4B9FE1] border border-[#1769AA]/40">
                {localize(profile.language, 'Section 5 · Communication', 'القسم 5 · التواصل والتعبير')}
              </span>
              {session.state === 'connected' && (
                <span className="flex items-center gap-1 text-xs font-black uppercase tracking-wider px-2 py-0.5 rounded-md bg-red-600/30 text-red-400 border border-red-500 animate-pulse">
                  <span className="w-2 h-2 rounded-full bg-red-500" />
                  {localize(profile.language, 'Live Stream Active', 'بث حي نشط')}
                </span>
              )}
            </div>
            <h1 className="text-base sm:text-lg font-black text-[#F8FAFC] truncate">
              <span>{localize(profile.language, 'Communication', 'التواصل')}</span>
              <span className="hidden">{localize(profile.language, 'Accessible Communication Assistant', 'مساعد التواصل الشامل')}</span>
            </h1>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <ToolSwitcherSlot />
          <HeaderMenu
            ariaLabel={localize(profile.language, 'More actions', 'المزيد')}
            isDarkMode={isDarkMode}
            items={[
              {
                key: 'privacy',
                label: localize(profile.language, 'Privacy rules', 'إرشادات الخصوصية'),
                ariaLabel: localize(profile.language, 'Communication Safety & Privacy Guidelines', 'إرشادات أمان وخصوصية التواصل'),
                icon: <ShieldCheck className="w-4 h-4" />,
                onSelect: () => setShowPrivacyModal(true),
              },
              ...(isSpeaking
                ? [
                    {
                      key: 'stop',
                      label: localize(profile.language, 'Stop Audio', 'إيقاف الصوت'),
                      ariaLabel: localize(profile.language, 'Stop Voice', 'إيقاف نطق الصوت'),
                      icon: <Square className="w-3.5 h-3.5 fill-current" />,
                      danger: true,
                      onSelect: stopAudio,
                    },
                  ]
                : []),
            ]}
          />
        </div>
      </header>

      {/* ── EMERGENCY NOTICE BANNER ── */}
      <section
        role="region"
        aria-label={localize(profile.language, 'Privacy and Assistance Boundary Notice', 'تنبيه الخصوصية وحدود المساعدة')}
        className="px-4 sm:px-6 py-2.5 bg-[#0D2542] border-b border-[#24476F] flex flex-col sm:flex-row sm:items-center justify-between gap-2 sm:gap-3 text-xs"
      >
        <div className="flex items-center gap-2.5 text-[#94A3B8]">
          <ShieldCheck className="w-4 h-4 text-[#4B9FE1] shrink-0" />
          <ClampedNotice isAr={isAr}>
          <p className="leading-relaxed">
            <strong className="text-[#F8FAFC]">
              {localize(profile.language, 'Strict Privacy Invariant:', 'مبدأ الخصوصية الصارم:')}
            </strong>{' '}
            {localize(
              profile.language,
              'No live video, microphone, or private data is ever shared without your explicit consent. Auto-sending is strictly prohibited.',
              'لن يتم مشاركة أي فيديو حي أو صوت أو بيانات شخصية دون موافقتك الصريحة. يُمنع إرسال الرسائل تلقائياً.'
            )}
          </p>
          </ClampedNotice>
        </div>
        <button
          type="button"
          onClick={() => setShowPrivacyModal(true)}
          className="text-[#4B9FE1] hover:underline font-bold text-xs shrink-0 cursor-pointer"
        >
          {localize(profile.language, 'Read Privacy Rules', 'قراءة قواعد الخصوصية')}
        </button>
      </section>

      {/* ── TOOL NAVIGATION BAR (TABLIST) ── */}
      <nav
        role="tablist"
        aria-label={localize(profile.language, 'Communication Tools', 'أدوات التواصل')}
        className="z-20 shrink-0 flex items-center flex-nowrap overflow-x-auto custom-scrollbar gap-2 px-3 sm:px-6 py-2 bg-[#0D2542] border-b border-[#24476F]"
      >
        {tools.map((t) => {
          const IconComponent = t.icon;
          const isSelected = activeTool === t.id;
          return (
            <button
              key={t.id}
              role="tab"
              aria-selected={isSelected}
              onClick={() => {
                setActiveTool(t.id);
                speakText(isAr ? t.titleAr : L(t.titleEn));
              }}
              className={`shrink-0 whitespace-nowrap flex items-center justify-center gap-2 px-3.5 py-2 min-h-[44px] rounded-xl text-xs font-bold transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F59E0B] ${
                isSelected
                  ? 'bg-[#1769AA] text-white shadow-md shadow-[#1769AA]/40 border border-[#4B9FE1]'
                  : 'bg-[#17355C] text-[#94A3B8] border border-[#24476F] hover:text-[#F8FAFC] hover:border-[#1769AA]/50'
              }`}
            >
              <IconComponent className="w-4 h-4 text-[#4B9FE1]" />
              <span>{isAr ? t.titleAr : L(t.titleEn)}</span>
            </button>
          );
        })}
      </nav>

      {/* ── MAIN WORKSPACE CONTENT ── */}
      <main className="flex-1 max-w-7xl mx-auto w-full p-3 sm:p-4 lg:p-5 pb-24 space-y-4">
        {/* ═══════════════════════════════════════════════════════════════════ */}
        {/* TOOL 1: HUMAN & LIVE VIDEO ASSISTANCE                              */}
        {/* ═══════════════════════════════════════════════════════════════════ */}
        {activeTool === 'human_assist' && (
          <div className="space-y-4">
            {/* Persistent honesty notice: this service is not live yet */}
            <div
              role="status"
              className="p-4 rounded-2xl bg-[#1F1A0D] border border-amber-500/50 text-amber-100 text-sm font-bold flex items-start gap-3"
            >
              <AlertTriangle className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" aria-hidden="true" />
              <ClampedNotice isAr={isAr}>
              <p className="leading-relaxed">
                {localize(
                  profile.language,
                  'Under development: live human assistance is not available yet. No real person can connect, and your camera and microphone never broadcast from this screen. The controls below are a preview of how it will work.',
                  'قيد التطوير: خدمة المساعدة البشرية المباشرة لسه مش متاحة. مفيش أي شخص حقيقي يقدر يتصل، والكاميرا والميكروفون مش بتبث أي حاجة من الشاشة دي. الأزرار اللي تحت معاينة لشكل الخدمة لما تشتغل.'
                )}
              </p>
              </ClampedNotice>
            </div>
            <div className="p-6 rounded-3xl bg-[#112C4F] border border-[#24476F] space-y-4 text-start shadow-xl">
              <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <div className="w-12 h-12 rounded-2xl bg-[#1769AA]/20 border border-[#1769AA]/40 flex items-center justify-center text-[#4B9FE1]">
                    <Users className="w-6 h-6" />
                  </div>
                  <div>
                    <h2 className="text-lg font-bold text-[#F8FAFC]">
                      {localize(profile.language, 'Legitimate Human Assistance & Live Video', 'المساعدة البشرية ومشاركة الفيديو الحي')}
                    </h2>
                    <p className="text-xs text-[#94A3B8] mt-0.5">
                      {localize(
                        profile.language,
                        'Connect directly with a verified sighted companion or trusted family member with clear consent controls.',
                        'تواصل مباشرة مع مرافق مبصر معتمد أو أحد أفراد الأسرة الموثوقين مع تحكم صارم بالموافقة.'
                      )}
                    </p>
                  </div>
                </div>

                {/* Status indicator */}
                <div className="flex items-center gap-2">
                  <span
                    className={`px-3 py-1 rounded-full text-xs font-bold border ${
                      session.state === 'connected'
                        ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                        : session.state === 'connecting'
                        ? 'bg-amber-500/20 text-amber-300 border-amber-500/40 animate-pulse'
                        : 'bg-[#17355C] text-[#94A3B8] border-[#24476F]'
                    }`}
                  >
                    {session.state === 'connected'
                      ? localize(profile.language, 'Stream Active', 'البث نشط')
                      : session.state === 'connecting'
                      ? localize(profile.language, 'Connecting...', 'جاري الاتصال...')
                      : localize(profile.language, 'Disconnected', 'غير متصل')}
                  </span>
                </div>
              </div>

              {/* Live Streaming Notification */}
              {session.state === 'connected' ? (
                <div className="p-5 rounded-2xl bg-red-950/40 border border-red-500/50 space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2.5 text-red-400 font-bold text-sm">
                      <Camera className="w-5 h-5 animate-pulse" />
                      <span>{session.sharingNoticeAr}</span>
                    </div>
                    <button
                      type="button"
                      onClick={handleDisconnectAssistance}
                      className="min-h-[44px] px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-black flex items-center gap-2 cursor-pointer shadow-lg active:scale-95 transition-all focus-visible:ring-2 focus-visible:ring-[#F59E0B]"
                    >
                      <PhoneOff className="w-4 h-4" />
                      <span>{localize(profile.language, 'End & Stop Stream Now', 'إنهاء الاتصال وقطع البث فوراً')}</span>
                    </button>
                  </div>
                  <p className="text-xs text-red-300/80 leading-relaxed">
                    {localize(
                      profile.language,
                      'Your camera feed and microphone audio are being shared. You can terminate the call at any moment.',
                      'يتم الآن بث إشارة الكاميرا وصوت الميكروفون للطرف الآخر. يمكنك إنهاء الجلسة فوراً بالضغط على الزر أعلاه.'
                    )}
                  </p>
                </div>
              ) : (
                <div className="space-y-4 pt-2">
                  {/* Provider Selection */}
                  <div className="space-y-2">
                    <label className="text-xs font-bold text-[#94A3B8]">
                      {localize(profile.language, 'Select Assistance Provider Type', 'اختر نوع مزود المساعدة:')}
                    </label>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <button
                        type="button"
                        onClick={() => setSelectedProvider('trusted_contact')}
                        className={`p-3.5 rounded-2xl border text-start flex items-center gap-3 transition-all cursor-pointer ${
                          selectedProvider === 'trusted_contact'
                            ? 'bg-[#1769AA]/20 border-[#1769AA] text-white shadow-md'
                            : 'bg-[#17355C] border-[#24476F] text-[#94A3B8]'
                        }`}
                      >
                        <Users className="w-5 h-5 text-[#4B9FE1]" />
                        <div>
                          <h4 className="text-xs font-bold">{localize(profile.language, 'Trusted Contact (Family / Guide)', 'مرافق موثوق (الأسرة / صديق)')}</h4>
                          <p className="text-xs text-[#94A3B8]">{localize(profile.language, 'Direct connection with a known person', 'اتصال مباشر بشخص تعرفه ومعتمد في حسابك')}</p>
                        </div>
                      </button>

                    </div>
                  </div>

                  {/* One plain line instead of consent checkboxes: the browser's own
                      camera and microphone prompt is the real permission gate. */}
                  <p className="text-xs text-[#94A3B8] leading-relaxed">
                    {localize(
                      profile.language,
                      'When you connect, your camera and microphone are shared with the person you are talking to, for that call only. Your browser will ask your permission first.',
                      'لما تتوصل، الكاميرا والميكروفون بيتشاركوا مع الشخص اللي بتتكلم معاه، للمكالمة دي بس. المتصفح هيسألك إذنك الأول.'
                    )}
                  </p>

                  {/* Connect Button */}
                  <button
                    type="button"
                    onClick={handleStartAssistanceRequest}
                    disabled={session.state === 'connecting'}
                    className="w-full min-h-[48px] py-3 px-5 rounded-2xl bg-[#1769AA] hover:bg-[#0D4778] text-white font-bold text-sm flex items-center justify-center gap-2 transition-all shadow-lg active:scale-95 cursor-pointer disabled:opacity-50 focus-visible:ring-2 focus-visible:ring-[#F59E0B]"
                  >
                    <Video className="w-5 h-5" />
                    <span>
                      {session.state === 'connecting'
                        ? localize(profile.language, 'Connecting to companion...', 'جاري الاتصال بالمرافق...')
                        : localize(profile.language, 'Start Live Assistance Session', 'بدء جلسة المساعدة الحية الآن')}
                    </span>
                  </button>
                </div>
              )}
            </div>
          </div>
        )}

        {/* ═══════════════════════════════════════════════════════════════════ */}
        {/* TOOL 2: HANDWRITING READER                                        */}
        {/* ═══════════════════════════════════════════════════════════════════ */}
        {activeTool === 'handwriting' && (
          <div className="space-y-4">
            <div className="p-6 rounded-3xl bg-[#112C4F] border border-[#24476F] space-y-4 text-start shadow-xl">
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 rounded-2xl bg-[#1769AA]/20 border border-[#1769AA]/40 flex items-center justify-center text-[#4B9FE1]">
                  <FileText className="w-6 h-6" />
                </div>
                <div>
                  <h2 className="text-lg font-bold text-[#F8FAFC]">
                    {localize(profile.language, 'Handwriting & Doctor Note Reader', 'قارئ الخط اليدوي والروشتات الطبية')}
                  </h2>
                  <p className="text-xs text-[#94A3B8] mt-0.5">
                    {localize(
                      profile.language,
                      'Reads handwritten prescriptions, memos, and letters with explicit uncertainty marking.',
                      'قراءة الخطوط اليدوية والملاحظات الورقية مع تمييز الكلمات غير المؤكدة بدقة.'
                    )}
                  </p>
                </div>
              </div>

              <p className="text-xs text-[#A9C4DD]">
                {localize(profile.language, 'The photo is sent to an AI service to be read. It is not saved by Rafiqi.', 'الصورة بتتبعت لخدمة ذكاء اصطناعي عشان تتقرأ. رفيقي مابيحفظهاش.')}
              </p>
              <div className="p-3.5 rounded-xl bg-amber-950/30 border border-amber-500/40 flex items-start gap-2.5 text-amber-300 text-xs">
                <AlertTriangle className="w-4 h-4 shrink-0 text-amber-400 mt-0.5" />
                <span>
                  {localize(
                    profile.language,
                    'Medical warning: handwriting is easy to misread. Never take a medicine or dose based only on this reading. Ask the doctor or pharmacist to confirm.',
                    'تحذير طبي: الخط اليدوي سهل يتقرأ غلط. ماتاخدش دواء أو جرعة اعتمادا على القراءة دي لوحدها. اسأل الدكتور أو الصيدلي يأكد.'
                  )}
                </span>
              </div>
              <label
                htmlFor="handwriting-upload"
                className="px-4 py-2.5 rounded-xl bg-[#1769AA] hover:bg-[#0D4778] text-white text-xs font-bold inline-flex items-center gap-2 cursor-pointer transition-all focus-within:ring-2 focus-within:ring-[#4B9FE1]"
              >
                <Camera className="w-4 h-4" />
                <span>{localize(profile.language, 'Take or choose a photo of the handwriting', 'صوّر أو اختار صورة الخط اليدوي')}</span>
              </label>
              <input id="handwriting-upload" type="file" accept="image/*" onChange={handleHandwritingPicked} className="sr-only" />
              {hwPreview && (
                <img src={hwPreview} alt={localize(profile.language, 'The photo you picked', 'الصورة اللي اخترتها')} className="max-h-56 rounded-xl border border-[#24476F]" />
              )}
              {hwStatus === 'working' && (
                <p aria-live="polite" className="text-xs text-[#A9C4DD] flex items-center gap-2">
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                  <span>{localize(profile.language, 'Reading the handwriting...', 'جاري قراءة الخط...')}</span>
                </p>
              )}
              {hwError && <p role="alert" className="text-xs text-rose-300">{hwError}</p>}
              {hwStatus === 'idle' && !hwText && (
                <p className="text-xs text-[#94A3B8]">
                  {localize(profile.language, 'Nothing read yet. Choose a photo to start.', 'لسه ماقريناش حاجة. اختار صورة عشان نبدأ.')}
                </p>
              )}
              {hwText && (
                <div className="p-5 rounded-2xl bg-[#17355C] border border-[#24476F] space-y-3">
                  <p className="text-xs font-bold text-[#94A3B8]">
                    {localize(profile.language, 'Reading (uncertain words are in brackets):', 'القراءة (الكلمات غير المؤكدة بين أقواس):')}
                  </p>
                  <p className="text-sm text-[#F8FAFC] leading-relaxed whitespace-pre-wrap">
                    {hwText.split(/(\[[^\]]*\])/g).map((part, idx) =>
                      /^\[[^\]]*\]$/.test(part)
                        ? <span key={idx} className="px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-200 border border-amber-500/50 font-bold">{part}</span>
                        : <span key={idx}>{part}</span>
                    )}
                  </p>
                  <button
                    type="button"
                    onClick={() => speakText(hwText)}
                    className="px-4 py-2 rounded-xl bg-[#1769AA] hover:bg-[#0D4778] text-white text-xs font-bold flex items-center gap-2 cursor-pointer transition-all"
                  >
                    <Volume2 className="w-4 h-4" />
                    <span>{localize(profile.language, 'Listen to Transcript', 'استمع للنص كاملاً')}</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        )}

        {/* ═══════════════════════════════════════════════════════════════════ */}
        {/* TOOL 3: FORM & INVOICE ASSISTANT                                   */}
        {/* ═══════════════════════════════════════════════════════════════════ */}
        {activeTool === 'form_reader' && (
          <div className="space-y-4">
            <div className="p-6 rounded-3xl bg-[#112C4F] border border-[#24476F] space-y-4 text-start shadow-xl">
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 rounded-2xl bg-[#1769AA]/20 border border-[#1769AA]/40 flex items-center justify-center text-[#4B9FE1]">
                  <CheckCircle2 className="w-6 h-6" />
                </div>
                <div>
                  <h2 className="text-lg font-bold text-[#F8FAFC]">
                    {localize(profile.language, 'Form & Official Document Assistant', 'مساعد تعبئة النماذج والاستمارات الرسمية')}
                  </h2>
                  <p className="text-xs text-[#94A3B8] mt-0.5">
                    {localize(
                      profile.language,
                      'Explains required vs optional fields with a strict rule against inventing missing personal data.',
                      'يشرح الحقول الإلزامية والاختيارية مع مبدأ صارم يمنع تخمين أي بيانات شخصية.'
                    )}
                  </p>
                </div>
              </div>

              {/* Anti-Fabrication Notice */}
              <div className="p-4 rounded-2xl bg-[#17355C] border border-[#24476F] flex items-center gap-3 text-xs text-[#94A3B8]">
                <ShieldCheck className="w-5 h-5 text-[#4B9FE1] shrink-0" />
                <p>{formResult?.safetyAntiFabricationRuleAr}</p>
              </div>

              {/* Form Fields List */}
              {formResult && (
                <div className="space-y-3">
                  <h3 className="text-xs font-bold text-[#F8FAFC]">
                    {formResult.summaryExplanationAr}
                  </h3>

                  <div className="space-y-2.5">
                    {formResult.fields.map((field) => (
                      <div
                        key={field.id}
                        className="p-4 rounded-2xl bg-[#17355C] border border-[#24476F] flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-start"
                      >
                        <div>
                          <div className="flex items-center gap-2 mb-1">
                            <span className="text-sm font-bold text-[#F8FAFC]">{field.labelAr}</span>
                            <span
                              className={`text-xs font-bold px-2 py-0.5 rounded-md ${
                                field.isRequired
                                  ? 'bg-red-500/20 text-red-300 border border-red-500/30'
                                  : 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                              }`}
                            >
                              {field.isRequired
                                ? localize(profile.language, 'Required *', 'إلزامي *')
                                : localize(profile.language, 'Optional', 'اختياري')}
                            </span>
                          </div>
                          <p className="text-xs text-[#94A3B8]">{field.instructionAr}</p>
                        </div>

                        <div className="text-xs text-[#4B9FE1] font-bold">
                          {field.isFilled ? 'تم إدخاله سابقاً' : 'بانتظار إدخالك الشخصي'}
                        </div>
                      </div>
                    ))}
                  </div>

                  <div className="pt-2">
                    <button
                      type="button"
                      onClick={() => {
                        setIsReviewConfirmed(!isReviewConfirmed);
                        speakText(
                          isAr
                            ? 'تمت مراجعة الحقول الإلزامية. تذكر: لا يتم اعتماد أو إرسال الاستمارة دون موافقتك الصريحة.'
                            : L('Required fields reviewed. Remember: no form is submitted without your explicit confirmation.')
                        );
                      }}
                      className="px-5 py-3 rounded-2xl bg-[#1769AA] hover:bg-[#0D4778] text-white text-xs font-bold flex items-center gap-2 cursor-pointer transition-all shadow-md focus-visible:ring-2 focus-visible:ring-[#F59E0B]"
                    >
                      <Check className="w-4 h-4" />
                      <span>{localize(profile.language, 'Confirm and Prepare Submission Review', 'تأكيد المراجعة واعتماد الاستمارة')}</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* ═══════════════════════════════════════════════════════════════════ */}
        {/* TOOL 4: VOICE NOTE TRANSCRIPTION                                  */}
        {/* ═══════════════════════════════════════════════════════════════════ */}
        {activeTool === 'voice_notes' && (
          <div className="space-y-4">
            <div className="p-6 rounded-3xl bg-[#112C4F] border border-[#24476F] space-y-4 text-start shadow-xl">
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 rounded-2xl bg-[#1769AA]/20 border border-[#1769AA]/40 flex items-center justify-center text-[#4B9FE1]">
                  <Volume2 className="w-6 h-6" />
                </div>
                <div>
                  <h2 className="text-lg font-bold text-[#F8FAFC]">
                    {localize(profile.language, 'Voice Note Transcription & Summary', 'تفريغ وتلخيص الرسائل الصوتية')}
                  </h2>
                  <p className="text-xs text-[#94A3B8] mt-0.5">
                    {localize(
                      profile.language,
                      'Pick a voice note from your phone or computer and Rafiqi writes it out and summarises it.',
                      'اختار رسالة صوتية من تليفونك أو الكمبيوتر ورفيقي يكتبها لك ويكتب ملخصها.'
                    )}
                  </p>
                </div>
              </div>

              {/* What actually happens to the recording */}
              <div className="p-4 rounded-2xl bg-[#17355C] border border-[#24476F] text-xs text-[#94A3B8] flex items-start gap-3">
                <ShieldCheck className="w-5 h-5 text-[#4B9FE1] shrink-0 mt-0.5" />
                <p className="leading-relaxed">
                  {localize(
                    profile.language,
                    'Your recording leaves this device to be transcribed by the AI service. Rafiqi does not keep the audio after the request, and the transcript is only shown on this screen, not saved to your account. Nothing is transcribed until you pick a file.',
                    'التسجيل بيطلع من جهازك عشان خدمة الذكاء الاصطناعي تفرغه. رفيقي مش بيحتفظ بالصوت بعد الطلب، والنص بيتعرض على الشاشة دي بس ومش بيتحفظ في حسابك. مفيش أي تفريغ بيحصل قبل ما تختار ملف.'
                  )}
                </p>
              </div>

              {/* File picker */}
              <div className="space-y-2">
                <label
                  htmlFor="voice-note-upload"
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#1769AA] hover:bg-[#0D4778] text-white text-sm font-bold cursor-pointer transition-all"
                >
                  <Mic className="w-4 h-4" />
                  <span>
                    {voiceFile
                      ? localize(profile.language, 'Choose a different recording', 'اختار تسجيل تاني')
                      : localize(profile.language, 'Choose a voice note', 'اختار رسالة صوتية')}
                  </span>
                </label>
                <input
                  id="voice-note-upload"
                  type="file"
                  accept=".m4a,.mp3,.wav,.ogg,audio/m4a,audio/mp3,audio/mpeg,audio/wav,audio/ogg"
                  onChange={handleVoiceFilePicked}
                  className="sr-only"
                />
                <p className="text-xs text-[#94A3B8]">
                  {localize(profile.language, 'm4a, mp3, wav or ogg · up to 3 MB', 'm4a أو mp3 أو wav أو ogg · بحد أقصى 3 ميجا')}
                </p>
              </div>

              {/* Honest failure */}
              {voiceError && (
                <div role="alert" className="p-4 rounded-2xl bg-rose-500/15 border border-rose-500/40 text-xs text-[#F8FAFC] flex items-start gap-3">
                  <AlertCircle className="w-5 h-5 text-rose-300 shrink-0 mt-0.5" />
                  <p className="leading-relaxed">{voiceError}</p>
                </div>
              )}

              {/* The picked recording, played for real */}
              {voiceFile && (
                <div className="p-5 rounded-2xl bg-[#17355C] border border-[#24476F] space-y-3">
                  <div>
                    <h4 className="text-sm font-bold text-[#F8FAFC] break-all">{voiceFile.name}</h4>
                    <p className="text-xs text-[#94A3B8]">
                      {(voiceFile.size / 1024).toFixed(0)} KB
                      {voiceDuration && Number.isFinite(voiceDuration)
                        ? localize(
                            profile.language,
                            ` · ${Math.floor(voiceDuration / 60)}:${String(Math.round(voiceDuration % 60)).padStart(2, '0')}`,
                            ` · ${Math.floor(voiceDuration / 60)}:${String(Math.round(voiceDuration % 60)).padStart(2, '0')}`
                          )
                        : ''}
                    </p>
                  </div>
                  <audio
                    ref={voiceAudioRef}
                    controls
                    src={voiceAudioUrl || undefined}
                    onLoadedMetadata={(e) => setVoiceDuration(e.currentTarget.duration)}
                    className="w-full"
                  />
                </div>
              )}

              {/* Progress while working */}
              {voiceStatus === 'working' && (
                <p aria-live="polite" className="text-xs text-[#A9C4DD] flex items-center gap-2">
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                  <span>{voiceProgress || localize(profile.language, 'Working...', 'جاري العمل...')}</span>
                </p>
              )}

              {/* Real transcript and summary */}
              {voiceTranscript && (
                <div className="p-5 rounded-2xl bg-[#17355C] border border-[#24476F] space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[#24476F]">
                    <div>
                      <h4 className="text-sm font-bold text-[#F8FAFC]">
                        {localize(profile.language, 'What the recording says', 'اللي مكتوب في التسجيل')}
                      </h4>
                      <p className="text-xs text-[#94A3B8] mt-0.5">
                        {countUnclearParts(voiceTranscript) > 0
                          ? localize(
                              profile.language,
                              `${countUnclearParts(voiceTranscript)} part(s) were unclear and are marked in the text.`,
                              `${countUnclearParts(voiceTranscript)} جزء مش واضح في التسجيل ومعلّم في النص.`
                            )
                          : localize(
                              profile.language,
                              'Nothing was marked unclear by the transcriber.',
                              'مفيش جزء معلّم كغير واضح في النص.'
                            )}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => speakText(voiceTranscript)}
                        className="px-3 py-2 rounded-xl bg-[#1769AA] hover:bg-[#0D4778] text-white text-xs font-bold flex items-center gap-2 cursor-pointer transition-all"
                      >
                        <Play className="w-3.5 h-3.5 fill-current" />
                        <span>{localize(profile.language, 'Read the text aloud', 'اقرأ النص بصوت عالي')}</span>
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            await navigator.clipboard.writeText(voiceTranscript);
                            setIsVoiceCopied(true);
                            setTimeout(() => setIsVoiceCopied(false), 2000);
                          } catch {
                            toast.error(localize(profile.language, 'Copy did not work on this device.', 'النسخ مش شغال على الجهاز ده.'));
                          }
                        }}
                        className="px-3 py-2 rounded-xl bg-[#112C4F] hover:bg-[#0D2542] border border-[#24476F] text-[#A9C4DD] text-xs font-bold flex items-center gap-2 cursor-pointer transition-all"
                      >
                        {isVoiceCopied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                        <span>
                          {isVoiceCopied
                            ? localize(profile.language, 'Copied', 'تم النسخ')
                            : localize(profile.language, 'Copy text', 'انسخ النص')}
                        </span>
                      </button>
                    </div>
                  </div>

                  {voiceSummary && (
                    <div className="p-4 rounded-xl bg-[#112C4F] border border-[#24476F] space-y-1.5">
                      <h5 className="text-xs font-bold text-[#4B9FE1] flex items-center gap-1.5">
                        <Sparkles className="w-3.5 h-3.5" />
                        <span>{localize(profile.language, 'Summary of the note', 'ملخص الرسالة')}</span>
                      </h5>
                      <p className="text-xs text-[#F8FAFC] leading-relaxed">{voiceSummary}</p>
                    </div>
                  )}
                  {!voiceSummary && voiceStatus === 'done' && (
                    <p className="text-xs text-[#94A3B8]">
                      {localize(profile.language, 'The summary did not come back. The text above is complete.', 'الملخص ماجاش. النص اللي فوق كامل.')}
                    </p>
                  )}

                  <div className="space-y-1.5">
                    <h5 className="text-xs font-bold text-[#94A3B8]">
                      {localize(profile.language, 'Full text', 'النص الكامل')}
                    </h5>
                    <p className="p-4 rounded-xl bg-[#112C4F] border border-[#24476F] text-xs text-[#F8FAFC] leading-relaxed whitespace-pre-wrap">
                      {voiceTranscript}
                    </p>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* ═══════════════════════════════════════════════════════════════════ */}
        {/* TOOL 5: SOCIAL & MESSAGING ASSISTANT                               */}
        {/* ═══════════════════════════════════════════════════════════════════ */}
        {activeTool === 'social_assistant' && (
          <div className="space-y-4">
            <div className="p-6 rounded-3xl bg-[#112C4F] border border-[#24476F] space-y-4 text-start shadow-xl">
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 rounded-2xl bg-[#1769AA]/20 border border-[#1769AA]/40 flex items-center justify-center text-[#4B9FE1]">
                  <ImageIcon className="w-6 h-6" />
                </div>
                <div>
                  <h2 className="text-lg font-bold text-[#F8FAFC]">
                    {localize(profile.language, 'Social Image Describer & Reply Drafter', 'واصف صور المحادثات ومساعد الصياغة')}
                  </h2>
                  <p className="text-xs text-[#94A3B8] mt-0.5">
                    {localize(
                      profile.language,
                      'Explains photos received in messages and drafts replies with strict review-before-send protections.',
                      'يشرح الصور المرفقة في رسائل الواتساب والرسائل النصية ويصيغ ردوداً مسبقة مع حماية منع الإرسال التلقائي.'
                    )}
                  </p>
                </div>
              </div>

              {/* What leaves the device */}
              <div className="p-4 rounded-2xl bg-[#17355C] border border-[#24476F] text-xs text-[#94A3B8] flex items-start gap-3">
                <ShieldCheck className="w-5 h-5 text-[#4B9FE1] shrink-0 mt-0.5" />
                <p className="leading-relaxed">
                  {localize(
                    profile.language,
                    'The photo you pick and the message text you paste are sent to the AI service to describe or answer. Nothing is kept on Rafiqi after the request, and nothing is ever sent to anyone for you: you copy the reply yourself.',
                    'الصورة اللي بتختارها ونص الرسالة اللي بتلصقه بيتبعتوا لخدمة الذكاء الاصطناعي عشان توصف أو ترد. رفيقي مش بيحتفظ بحاجة بعد الطلب، ومفيش حاجة بتتبعت لأي حد بدالك: انت اللي بتنسخ الرد بنفسك.'
                  )}
                </p>
              </div>

              {/* Image picker + real description */}
              <div className="p-5 rounded-2xl bg-[#17355C] border border-[#24476F] space-y-3">
                <h4 className="text-xs font-bold text-[#4B9FE1] flex items-center gap-1.5">
                  <Eye className="w-4 h-4" />
                  <span>{localize(profile.language, 'Describe a photo from a chat', 'وصف صورة من محادثة')}</span>
                </h4>
                <label
                  htmlFor="social-image-upload"
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#1769AA] hover:bg-[#0D4778] text-white text-sm font-bold cursor-pointer transition-all"
                >
                  <Camera className="w-4 h-4" />
                  <span>{localize(profile.language, 'Choose a photo', 'اختار صورة')}</span>
                </label>
                <input id="social-image-upload" type="file" accept="image/*" onChange={handleSocialImagePicked} className="sr-only" />
                {socialPreview && (
                  <img src={socialPreview} alt={localize(profile.language, 'The photo you picked', 'الصورة اللي اخترتها')} className="max-h-48 rounded-xl border border-[#24476F]" />
                )}
                {socialStatus === 'working' && (
                  <p aria-live="polite" className="text-xs text-[#A9C4DD] flex items-center gap-2">
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    <span>{localize(profile.language, 'Describing the photo...', 'جاري وصف الصورة...')}</span>
                  </p>
                )}
                {socialError && (
                  <p role="alert" className="text-xs text-rose-300">{socialError}</p>
                )}
                {socialDescription && (
                  <>
                    <p className="text-xs text-[#F8FAFC] leading-relaxed whitespace-pre-wrap">{socialDescription}</p>
                    <p className="text-xs text-[#94A3B8]">
                      {localize(profile.language, 'AI descriptions can be wrong. Do not rely on this for anything important.', 'وصف الذكاء الاصطناعي ممكن يغلط. ماتعتمدش عليه في حاجة مهمة.')}
                    </p>
                    <button
                      type="button"
                      onClick={() => speakText(socialDescription)}
                      className="px-3.5 py-1.5 rounded-xl bg-[#112C4F] border border-[#24476F] text-[#4B9FE1] hover:text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                    >
                      <Volume2 className="w-3.5 h-3.5" />
                      <span>{localize(profile.language, 'Listen to Description', 'استمع للوصف')}</span>
                    </button>
                  </>
                )}
              </div>

              {/* Reply Drafter */}
              <div className="p-5 rounded-2xl bg-[#17355C] border border-[#24476F] space-y-4">
                <h4 className="text-xs font-bold text-[#F8FAFC] flex items-center gap-1.5">
                  <Send className="w-4 h-4 text-[#4B9FE1]" />
                  <span>{localize(profile.language, 'Draft a reply', 'صياغة رد')}</span>
                </h4>
                <textarea
                  value={incomingMessageText}
                  onChange={(e) => setIncomingMessageText(e.target.value)}
                  rows={3}
                  placeholder={localize(profile.language, 'Paste the message you received', 'الصق الرسالة اللي وصلتك')}
                  aria-label={localize(profile.language, 'Message you received', 'الرسالة اللي وصلتك')}
                  className="w-full p-4 rounded-xl bg-[#112C4F] border border-[#24476F] text-xs text-[#F8FAFC] leading-relaxed outline-none focus-visible:ring-2 focus-visible:ring-[#1769AA]"
                />
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs text-[#94A3B8]">{localize(profile.language, 'Tone:', 'نبرة الرد:')}</span>
                  {(['polite', 'casual', 'formal'] as const).map((t) => (
                    <button
                      key={t}
                      type="button"
                      disabled={!incomingMessageText.trim() || replyStatus === 'working'}
                      onClick={() => handleDraftReply(t)}
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer disabled:opacity-50 ${
                        replyTone === t && replyText
                          ? 'bg-[#1769AA] text-white shadow-sm'
                          : 'bg-[#112C4F] text-[#94A3B8] border border-[#24476F]'
                      }`}
                    >
                      {t === 'polite'
                        ? localize(profile.language, 'Polite', 'مهذب')
                        : t === 'casual'
                        ? localize(profile.language, 'Casual', 'ودي')
                        : localize(profile.language, 'Formal', 'رسمي')}
                    </button>
                  ))}
                </div>
                {replyStatus === 'working' && (
                  <p aria-live="polite" className="text-xs text-[#A9C4DD] flex items-center gap-2">
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    <span>{localize(profile.language, 'Writing a draft...', 'جاري كتابة المسودة...')}</span>
                  </p>
                )}
                {replyStatus === 'error' && (
                  <p role="alert" className="text-xs text-rose-300">
                    {localize(profile.language, 'The draft did not come back. Try again.', 'المسودة ماجاتش. جرّب تاني.')}
                  </p>
                )}
                {replyText && (
                  <div className="space-y-3">
                    <textarea
                      value={replyText}
                      onChange={(e) => setReplyText(e.target.value)}
                      rows={4}
                      aria-label={localize(profile.language, 'Draft reply, you can edit it', 'مسودة الرد، تقدر تعدلها')}
                      className="w-full p-4 rounded-xl bg-[#112C4F] border border-[#24476F] text-xs text-[#F8FAFC] leading-relaxed outline-none focus-visible:ring-2 focus-visible:ring-[#1769AA]"
                    />
                    <div className="p-3.5 rounded-xl bg-amber-950/20 border border-amber-500/30 text-amber-300 text-xs flex items-center gap-2.5">
                      <ShieldCheck className="w-4 h-4 shrink-0 text-amber-400" />
                      <span>{localize(profile.language, 'This is only a draft. Read it, edit it, then copy and send it yourself. Rafiqi never sends anything.', 'ده مجرد مسودة. اقرأها وعدلها وبعدين انسخها وابعتها انت. رفيقي مابيبعتش أي حاجة.')}</span>
                    </div>
                    <div className="flex items-center gap-3">
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            await navigator.clipboard.writeText(replyText);
                            setIsCopied(true);
                            setTimeout(() => setIsCopied(false), 2500);
                          } catch {
                            toast.error(localize(profile.language, 'Copy did not work on this device.', 'النسخ مش شغال على الجهاز ده.'));
                          }
                        }}
                        className="px-4 py-2.5 rounded-xl bg-[#1769AA] hover:bg-[#0D4778] text-white text-xs font-bold flex items-center gap-2 cursor-pointer transition-all shadow-md"
                      >
                        {isCopied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                        <span>{isCopied ? localize(profile.language, 'Copied!', 'تم النسخ!') : localize(profile.language, 'Copy the reply', 'انسخ الرد')}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => speakText(replyText)}
                        className="px-4 py-2.5 rounded-xl bg-[#112C4F] border border-[#24476F] text-[#4B9FE1] hover:text-white text-xs font-bold flex items-center gap-2 cursor-pointer"
                      >
                        <Volume2 className="w-4 h-4" />
                        <span>{localize(profile.language, 'Listen to Draft', 'استمع للمسودة')}</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* ═══════════════════════════════════════════════════════════════════ */}
        {/* TOOL 6: PAYMENT & CURRENCY GUIDANCE                                */}
        {/* ═══════════════════════════════════════════════════════════════════ */}
        {activeTool === 'payment_guidance' && (
          <div className="space-y-4">
            <div className="p-6 rounded-3xl bg-[#112C4F] border border-[#24476F] space-y-4 text-start shadow-xl">
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 rounded-2xl bg-[#1769AA]/20 border border-[#1769AA]/40 flex items-center justify-center text-[#4B9FE1]">
                  <Banknote className="w-6 h-6" />
                </div>
                <div>
                  <h2 className="text-lg font-bold text-[#F8FAFC]">
                    {localize(profile.language, 'Payment Guidance & Banknote Explainer', 'إرشادات الدفع وشرح العملات الورقية')}
                  </h2>
                  <p className="text-xs text-[#94A3B8] mt-0.5">
                    {localize(
                      profile.language,
                      'Explains visible payment instructions (Fawry, InstaPay) and recognized cash with anti-transaction safeguards.',
                      'يشرح تعليمات الدفع المكتوبة (فوري، انستاباي) وفئات النقود مع حظر كامل لأي معاملات مالية تلقائية.'
                    )}
                  </p>
                </div>
              </div>

              {/* Strict Anti-Transaction Banner */}
              <div className="p-4 rounded-2xl bg-red-950/30 border border-red-500/40 text-red-300 text-xs flex items-center gap-3">
                <AlertTriangle className="w-5 h-5 shrink-0 text-red-400" />
                <p>
                  <strong>{localize(profile.language, 'Crucial Invariant:', 'مبدأ مالي صارم:')}</strong>{' '}
                  {localize(
                    profile.language,
                    'Rafiqi NEVER executes money transfers, payments, or banking debits. It also CANNOT certify banknotes as genuine or counterfeit.',
                    'رفيقي لا ينفذ أي تحويل مالي أو خصم بنكي إطلاقاً، ولا يمكنه الجزم بصحة أو تزييف الأوراق النقدية بصرياً.'
                  )}
                </p>
              </div>

              {/* Payment OCR Sample Input */}
              <div className="space-y-2">
                <label className="text-xs font-bold text-[#94A3B8]">
                  {localize(profile.language, 'Payment Slip or Invoice Text:', 'نص إيصال الدفع أو الفاتورة:')}
                </label>
                <textarea
                  value={paymentOcrText}
                  onChange={(e) => setPaymentOcrText(e.target.value)}
                  rows={2}
                  className="w-full p-4 rounded-2xl bg-[#17355C] border border-[#24476F] text-xs text-[#F8FAFC] outline-none focus-visible:ring-2 focus-visible:ring-[#1769AA]"
                />
                <button
                  type="button"
                  onClick={() => {
                    const res = evaluatePaymentGuidance(paymentOcrText, 'مئتا جنيه مصري (200 EGP)', 'Arabic');
                    setPaymentResult(res);
                    speakText(res.spokenGuidanceAr);
                  }}
                  className="px-4 py-2 rounded-xl bg-[#1769AA] hover:bg-[#0D4778] text-white text-xs font-bold flex items-center gap-2 cursor-pointer transition-all"
                >
                  <RefreshCw className="w-4 h-4" />
                  <span>{localize(profile.language, 'Analyze Payment Guidance', 'تحليل إرشادات الدفع')}</span>
                </button>
              </div>

              {/* Payment Guidance Breakdown */}
              {paymentResult && (
                <div className="p-5 rounded-2xl bg-[#17355C] border border-[#24476F] space-y-3.5">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div className="p-3.5 rounded-xl bg-[#112C4F] border border-[#24476F]">
                      <span className="text-xs font-bold text-[#94A3B8] uppercase">{localize(profile.language, 'Service Provider', 'جهة الخدمة')}</span>
                      <p className="text-sm font-bold text-[#4B9FE1] mt-0.5">
                        {paymentResult.paymentProviderDetected?.toUpperCase() || 'إشعار عام'}
                      </p>
                    </div>

                    <div className="p-3.5 rounded-xl bg-[#112C4F] border border-[#24476F]">
                      <span className="text-xs font-bold text-[#94A3B8] uppercase">{localize(profile.language, 'Reference Code', 'رقم الكود / المرجع')}</span>
                      <p className="text-sm font-bold text-[#F8FAFC] mt-0.5">
                        {paymentResult.referenceNumber || 'غير مذكور'}
                      </p>
                    </div>

                    <div className="p-3.5 rounded-xl bg-[#112C4F] border border-[#24476F]">
                      <span className="text-xs font-bold text-[#94A3B8] uppercase">{localize(profile.language, 'Amount Due', 'المبلغ المطلوب')}</span>
                      <p className="text-sm font-bold text-emerald-400 mt-0.5">
                        {paymentResult.dueAmount || 'غير محدد'}
                      </p>
                    </div>
                  </div>

                  <div className="p-4 rounded-xl bg-[#112C4F] border border-[#24476F] space-y-1.5">
                    <h5 className="text-xs font-bold text-[#F8FAFC]">{localize(profile.language, 'Guidance Summary:', 'ملخص الإرشادات:')}</h5>
                    <p className="text-xs text-[#94A3B8] leading-relaxed">{paymentResult.guidanceTextAr}</p>
                  </div>

                  <button
                    type="button"
                    onClick={() => speakText(paymentResult.spokenGuidanceAr)}
                    className="px-4 py-2.5 rounded-xl bg-[#1769AA] hover:bg-[#0D4778] text-white text-xs font-bold flex items-center gap-2 cursor-pointer transition-all"
                  >
                    <Volume2 className="w-4 h-4" />
                    <span>{localize(profile.language, 'Listen to Payment Guidance', 'استمع لتعليمات الدفع')}</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        )}
      </main>

      {/* ── SAFETY & PRIVACY NOTICE MODAL ── */}
      {showPrivacyModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={localize(profile.language, 'Communication Privacy & Safety Principles', 'مبادئ أمان وخصوصية التواصل')}
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm"
        >
          <div className="max-w-lg w-full rounded-3xl bg-[#112C4F] border border-[#24476F] p-6 space-y-5 text-start shadow-2xl">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-[#1769AA]/20 border border-[#1769AA]/40 flex items-center justify-center text-[#4B9FE1]">
                <ShieldCheck className="w-6 h-6" />
              </div>
              <div>
                <h3 className="text-base font-bold text-[#F8FAFC]">
                  {localize(profile.language, 'Communication Safety & Privacy Charter', 'ميثاق أمان وخصوصية التواصل')}
                </h3>
                <p className="text-xs text-[#94A3B8] mt-0.5">
                  {localize(profile.language, 'Strict boundaries for blind & visually impaired users', 'حدود حماية صارمة لخصوصية واستقلالية المستخدم')}
                </p>
              </div>
            </div>

            <div className="space-y-3 text-xs text-[#94A3B8] leading-relaxed">
              <div className="p-3.5 rounded-xl bg-[#17355C] border border-[#24476F] space-y-1">
                <strong className="text-[#F8FAFC] block">1. لا محاكاة لمساعدين بشريين وهميين:</strong>
                <p>نلتزم بالشفافية الكاملة وتوضيح ما إذا كانت المساعدة آلية أو بشرية حقيقية، مع اشتراط الموافقة الصريحة قبل فتح الكاميرا.</p>
              </div>

              <div className="p-3.5 rounded-xl bg-[#17355C] border border-[#24476F] space-y-1">
                <strong className="text-[#F8FAFC] block">2. حظر تنفيذ المعاملات المالية المباشرة:</strong>
                <p>التطبيق إرشادي فقط ولا ينفذ أي مدفوعات أو تحويلات، ولا يدعي قدرة الكاميرا على كشف الأوراق النقدية المزيفة.</p>
              </div>

              <div className="p-3.5 rounded-xl bg-[#17355C] border border-[#24476F] space-y-1">
                <strong className="text-[#F8FAFC] block">3. منع الإرسال التلقائي دون مراجعة:</strong>
                <p>لن يتم إرسال أو نشر أي رسالة نصية أو بريد إلكتروني دون مراجعتك ونقرك الصريح على زر الإرسال أو النسخ.</p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setShowPrivacyModal(false)}
              className="w-full py-3 rounded-xl bg-[#1769AA] hover:bg-[#0D4778] text-white font-bold text-xs cursor-pointer shadow-md transition-all focus-visible:ring-2 focus-visible:ring-[#F59E0B]"
            >
              {localize(profile.language, 'Close and Understand', 'فهمت وأوافق على المتابعة')}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
