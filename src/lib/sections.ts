/**
 * Rafiqi (رفيقي) — Six Official Product Sections Architecture
 *
 * Implements the single source of truth for the 6 permanent product sections:
 * 1. See & Understand (الرؤية والفهم)
 * 2. Read & Learn (القراءة والتعلّم)
 * 3. Work & Create (العمل والإبداع)
 * 4. Move & Explore (الحركة والاستكشاف)
 * 5. Communicate (التواصل والتعبير) - including Hear & Express (السمع والتعبير)
 * 6. Personalize (التخصيص والإعدادات)
 *
 * The Universal Accessibility Layer is cross-cutting and serves all six sections.
 */

import React from 'react';
import {
  Eye,
  Leaf,
  BookOpen,
  Briefcase,
  Compass,
  MessageSquare,
  Settings,
  ScanLine,
  Banknote,
  Palette,
  Users,
  Headphones,
  GraduationCap,
  Sparkles,
  BarChart3,
  Calendar,
  Brain,
  Radio,
  Ear,
  Mic,
  ShieldCheck,
  User,
  Shield,
  LifeBuoy,
  Volume2,
  Mail,
  Presentation,
  Table,
  CheckSquare,
  FileText,
  DoorOpen,
  Signpost,
  Bus,
  Building,
  Navigation,
  Video,
  CheckCircle2,
  Keyboard,
  History,
  Wifi,
  Layers,
} from 'lucide-react';

export type ProductSectionId =
  | 'see_understand'
  | 'read_learn'
  | 'work_create'
  | 'move_explore'
  | 'communicate'
  | 'personalize';

export type FeatureStatus = 'ready' | 'active' | 'foundational';

export interface SectionFeatureItem {
  id: string;
  titleEn: string;
  titleAr: string;
  descEn: string;
  descAr: string;
  iconName: string;
  status: FeatureStatus;
  statusLabelEn: string;
  statusLabelAr: string;
  tagsEn: string[];
  tagsAr: string[];
  targetView: string;
  targetTab?: string;
  targetTool?: string;
  isPrimaryAction?: boolean;
}

export interface ProductSectionDefinition {
  id: ProductSectionId;
  numericOrder: number;
  titleEn: string;
  titleAr: string;
  shortExplanationEn: string;
  shortExplanationAr: string;
  detailedPurposeEn: string;
  detailedPurposeAr: string;
  iconName: string;
  themeColor: string;
  accentBg: string;
  features: SectionFeatureItem[];
}

export const PRODUCT_SECTIONS: ProductSectionDefinition[] = [
  {
    id: 'see_understand',
    numericOrder: 1,
    titleEn: 'See & Understand',
    titleAr: 'الرؤية والفهم',
    shortExplanationEn: 'Real-time AI camera descriptions, object finder, text OCR, currency reader, and spatial guidance.',
    shortExplanationAr: 'وصف فوري للمحيط بالكاميرا، البحث عن الأشياء، قراءة النصوص والعملات، والتوجيه البصري الذكي.',
    detailedPurposeEn: 'Transforms the camera into a trustworthy, fresh visual companion for blind and visually impaired users without stale hallucinations.',
    detailedPurposeAr: 'يحول كاميرا الهاتف إلى رفيق بصري ذكي وموثوق يقدم أوصافاً فورية دقيقة بدون هلوسة أو تأخير.',
    iconName: 'Eye',
    themeColor: '#1769AA',
    accentBg: 'rgba(23, 105, 170, 0.12)',
    features: [
      {
        id: 'feat_visual_assistant',
        titleEn: 'Visual Assistant & Scene Understanding',
        titleAr: 'المساعد البصري ووصف المشهد',
        descEn: 'Conversational visual assistant describing surrounding scenes, obstacles, and spatial landmarks.',
        descAr: 'مساعد بصري تحاوري يصف المشاهد المحيطة، يرصد العوائق، وينبهك للمسارات المفتوحة.',
        iconName: 'Eye',
        status: 'ready',
        statusLabelEn: 'Ready',
        statusLabelAr: 'جاهز للاستخدام',
        tagsEn: ['Scene Vision', 'Obstacle Alert', 'Spatial Clock'],
        tagsAr: ['وصف المشهد', 'تنبيه العوائق', 'ساعة الاتجاهات'],
        targetView: 'disability',
        targetTab: 'vision',
        targetTool: 'scene',
        isPrimaryAction: true,
      },
      {
        id: 'feat_text_reader',
        titleEn: 'Smart Text & Document OCR',
        titleAr: 'قارئ النصوص واللافتات (OCR)',
        descEn: 'Reads printed books, product packaging, street signs, and letters aloud in Arabic and English.',
        descAr: 'قراءة المستندات المطبوعة واللافتات والعبوات بصوت واضح مع الحفاظ على الترتيب الأصلي.',
        iconName: 'ScanLine',
        status: 'ready',
        statusLabelEn: 'Ready',
        statusLabelAr: 'جاهز للاستخدام',
        tagsEn: ['Arabic/English OCR', 'Continuous Reading', 'No Fabrication'],
        tagsAr: ['تعرف ضوئي عربي/إنجليزي', 'قراءة مستمرة', 'أمانة في النقل'],
        targetView: 'disability',
        targetTab: 'vision',
        targetTool: 'read',
      },
      {
        id: 'feat_currency_reader',
        titleEn: 'Cash & Currency Reader',
        titleAr: 'قارئ العملات والنقود',
        descEn: 'Accurately identifies banknotes and denominations with certainty levels and counterfeit notices.',
        descAr: 'التعرف على فئات النقود الورقية (جنيه، دولار، يورو، ريال) مع توضيح مستوى الثقة وتنبيه الأمان.',
        iconName: 'Banknote',
        status: 'ready',
        statusLabelEn: 'Ready',
        statusLabelAr: 'جاهز للاستخدام',
        tagsEn: ['EGP / USD / EUR / SAR', 'Voice Denomination', 'Safe Auditing'],
        tagsAr: ['جنيه / دولار / يورو / ريال', 'نطق القيمة', 'فحص آمن'],
        targetView: 'disability',
        targetTab: 'vision',
        targetTool: 'currency',
      },
      {
        id: 'feat_object_finder',
        titleEn: 'Object & Essential Item Finder',
        titleAr: 'البحث عن الأشياء والمقتنيات',
        descEn: 'Locates requested keys, phone, glasses, or cup in camera view with directional movement hints.',
        descAr: 'العثور على المفاتيح، الهاتف، النظارة، أو الكوب مع توجيه حركة الكاميرا (يمين، يسار، أمام).',
        iconName: 'Compass',
        status: 'ready',
        statusLabelEn: 'Ready',
        statusLabelAr: 'جاهز للاستخدام',
        tagsEn: ['Directional Guidance', 'Key Objects', 'No Metric Hallucination'],
        tagsAr: ['توجيه نسبي', 'مقتنيات أساسية', 'بدون مسافات وهمية'],
        targetView: 'disability',
        targetTab: 'vision',
        targetTool: 'object',
      },
      {
        id: 'feat_color_matcher',
        titleEn: 'Color & Outfit Matcher',
        titleAr: 'فحص وتنسيق الألوان',
        descEn: 'Announces exact garment and object colors with contrast and complementary coordination advice.',
        descAr: 'التعرف على درجات الألوان بدقة للملابس والمقتنيات وتقديم نصائح التنسيق والتباين.',
        iconName: 'Palette',
        status: 'ready',
        statusLabelEn: 'Ready',
        statusLabelAr: 'جاهز للاستخدام',
        tagsEn: ['Garment Colors', 'Color Contrast', 'Coordination Advice'],
        tagsAr: ['ألوان الملابس', 'تباين الألوان', 'نصائح التنسيق'],
        targetView: 'disability',
        targetTab: 'vision',
        targetTool: 'color',
      },
      {
        id: 'feat_person_recognition',
        titleEn: 'Person & Contact Recognition',
        titleAr: 'التعرف على الأشخاص والوجوه',
        descEn: 'Recognizes registered friends, family, and teachers when they enter the camera field of view.',
        descAr: 'التعرف على الوجوه المسجلة للأصدقاء والأساتذة وأفراد العائلة عند ظهورهم في الكاميرا.',
        iconName: 'Users',
        status: 'ready',
        statusLabelEn: 'Ready',
        statusLabelAr: 'جاهز للاستخدام',
        tagsEn: ['Enrolled Contacts', 'Proximity Alert', 'Voice Announcement'],
        tagsAr: ['جهات مسجلة', 'تنبيه الاقتراب', 'نطق الاسم'],
        targetView: 'disability',
        targetTab: 'vision',
        targetTool: 'face',
      },
      {
        id: 'feat_product_scanner',
        titleEn: 'Product, Barcode & Expiry Scanner',
        titleAr: 'فاحص المنتجات والباركود والصلاحية',
        descEn: 'Scans packaging barcodes, reads labels, and checks expiration and manufacturing dates.',
        descAr: 'مسح الباركود، قراءة بيانات الملصقات، وتدقيق تاريخ الإنتاج والصلاحية بدقة.',
        iconName: 'ShoppingBag',
        status: 'ready',
        statusLabelEn: 'Ready',
        statusLabelAr: 'جاهز للاستخدام',
        tagsEn: ['Barcode Scanner', 'Expiry Date', 'Packaging OCR'],
        tagsAr: ['ماسح الباركود', 'تاريخ الصلاحية', 'ملصقات العبوات'],
        targetView: 'disability',
        targetTab: 'vision',
        targetTool: 'product',
      },
    ],
  },
  {
    id: 'read_learn',
    numericOrder: 2,
    titleEn: 'Read & Learn',
    titleAr: 'القراءة والتعلّم',
    shortExplanationEn: 'Accessible document reading, lecture transcription, EPUB/PDF parser, and study intelligence.',
    shortExplanationAr: 'قراءة الكتب والمستندات التعليمية، تفريغ المحاضرات الصوتية، دعم EPUB و PDF، والتلخيص الذكي.',
    detailedPurposeEn: 'Transforms textbooks and lecture recordings into an accessible non-visual learning environment with honest grounded Q&A.',
    detailedPurposeAr: 'يحول الكتب والمحاضرات إلى بيئة تعليمية غير بصرية متكاملة مع أسئلة مدعومة بالمصادر وبدون تزييف.',
    iconName: 'BookOpen',
    themeColor: '#1769AA',
    accentBg: 'rgba(23, 105, 170, 0.12)',
    features: [
      {
        id: 'feat_audio_doc_intelligence',
        titleEn: 'Audio & Document Intelligence',
        titleAr: 'ذكاء الصوت والمستندات',
        descEn: 'Lecture intelligence, native EPUB/PDF reader, grounded content Q&A, and interactive quiz generator.',
        descAr: 'تفريغ المحاضرات الصوتية، قارئ كتب EPUB و PDF، أسئلة معتمدة على المستند، واختبارات تفاعلية.',
        iconName: 'Headphones',
        status: 'ready',
        statusLabelEn: 'Ready',
        statusLabelAr: 'جاهز للاستخدام',
        tagsEn: ['EPUB/PDF', 'Lecture Transcriber', 'Quiz Generator', 'Math & Braille'],
        tagsAr: ['كتب ومستندات', 'تفريغ محاضرات', 'اختبارات ذكية', 'رياضيات وبرايل'],
        targetView: 'audio_document_intelligence',
        isPrimaryAction: true,
      },
      {
        id: 'feat_book_studio',
        titleEn: 'Educational Book Studio',
        titleAr: 'استوديو الكتب والمناهج التعليمية',
        descEn: 'Converts textbooks into structured, screen-reader friendly digital books with chapter bookmarks.',
        descAr: 'تحويل المناهج إلى كتب رقمية مهيأة بالكامل لقارئات الشاشة مع علامات مرجعية للفصول.',
        iconName: 'BookOpen',
        status: 'ready',
        statusLabelEn: 'Ready',
        statusLabelAr: 'جاهز للاستخدام',
        tagsEn: ['Textbook Formatting', 'Chapter Marks', 'Offline Export'],
        tagsAr: ['تنسيق المناهج', 'علامات الفصول', 'تصدير للقراءة'],
        targetView: 'book_studio',
      },
      {
        id: 'feat_accessible_tutor',
        titleEn: 'Accessible AI Tutor',
        titleAr: 'المساعد الأكاديمي المهيأ',
        descEn: 'Adaptive multi-modal tutor explaining academic concepts step-by-step with zero markdown clutter.',
        descAr: 'معلم ذكي متكيف يشرح المفاهيم الأكاديمية خطوة بخطوة بلغة واضحة متوافقة مع قارئ الشاشة.',
        iconName: 'MessageSquare',
        status: 'ready',
        statusLabelEn: 'Ready',
        statusLabelAr: 'جاهز للاستخدام',
        tagsEn: ['Step-by-Step', 'Screen Reader Ready', 'Adaptive Pace'],
        tagsAr: ['شرح تفصيلي', 'جاهز لقارئ الشاشة', 'وتيرة متكيفة'],
        targetView: 'chat',
      },
      {
        id: 'feat_math_table_reader',
        titleEn: 'Accessible Table & Math Reader',
        titleAr: 'قارئ الجداول والمعادلات الرياضية',
        descEn: 'Cell-by-cell table navigation with coordinates and spoken verbalization of LaTeX fractions and roots.',
        descAr: 'تصفح الجداول خلية بخلية مع نطق الإحداثيات، وشرح لفظي صوتي لمعادلات LaTeX والكسور والجذور.',
        iconName: 'Volume2',
        status: 'ready',
        statusLabelEn: 'Ready',
        statusLabelAr: 'جاهز للاستخدام',
        tagsEn: ['Cell Coordinates', 'Spoken LaTeX', 'Semantics Intact'],
        tagsAr: ['إحداثيات الخلايا', 'نطق المعادلات', 'حفظ المعنى الرياضي'],
        targetView: 'audio_document_intelligence',
        targetTab: 'advanced',
      },
      {
        id: 'feat_braille_transcriber',
        titleEn: 'Braille Unicode Transcriber & .BRF',
        titleAr: 'محول برايل وقارئ ملفات BRF',
        descEn: 'Transcribes Arabic and English text into Unicode Braille patterns (U+2800..U+28FF) with downloadable .BRF.',
        descAr: 'تحويل النصوص العربية والإنجليزية إلى رموز برايل المعتمدة وتصدير ملفات BRF للطباعة البارزة.',
        iconName: 'Sparkles',
        status: 'ready',
        statusLabelEn: 'Ready',
        statusLabelAr: 'جاهز للاستخدام',
        tagsEn: ['Arabic/English Braille', 'BRF Download', 'Grade 1 Mapping'],
        tagsAr: ['برايل عربي وإنجليزي', 'تحميل BRF', 'المستوى الأول'],
        targetView: 'audio_document_intelligence',
        targetTab: 'advanced',
      },
    ],
  },
  {
    id: 'work_create',
    numericOrder: 3,
    titleEn: 'Work & Create',
    titleAr: 'العمل والإبداع',
    shortExplanationEn: 'Accessible academic command center, study planners, goal tracking, and cognitive tools.',
    shortExplanationAr: 'مركز القيادة الأكاديمي، جدول المذاكرة الميسر، تتبع الأهداف والمعدل، والتمارين الإدراكية.',
    detailedPurposeEn: 'Equips students and professionals with accessible executive tools to manage schedules, assignments, and learning velocity.',
    detailedPurposeAr: 'يمكّن الطلاب والمهنيين من إدارة مهامهم وجداولهم ومعدلاتهم التعليمية باستقلالية تامة.',
    iconName: 'Briefcase',
    themeColor: '#1769AA',
    accentBg: 'rgba(23, 105, 170, 0.12)',
    features: [
      {
        id: 'feat_productivity_workspace',
        titleEn: 'Accessible Productivity Workspace & AI Assistant',
        titleAr: 'مساحة الإنتاجية ومساعد العمل والإبداع الذكي',
        descEn: 'Voice-dictated documents, writing & email assistant, PowerPoint presentation creator, spreadsheet & formula analyst, chart describer, and accessible form filling.',
        descAr: 'إنشاء المستندات بالصوت، مساعد الصياغة والبريد الإلكتروني، صانع العروض التقديمية، مساعد الجداول والصيغ، واصف المخططات، وتعبئة النماذج الذكية.',
        iconName: 'Briefcase',
        status: 'ready',
        statusLabelEn: 'Ready',
        statusLabelAr: 'جاهز للاستخدام',
        tagsEn: ['Voice Docs', 'Email Assistant', 'PowerPoint PPTX', 'Excel Formulas', 'Chart Description'],
        tagsAr: ['مستندات صوتية', 'صياغة البريد', 'عروض PPTX', 'صيغ إكسل', 'وصف المخططات', 'مساعد النماذج'],
        targetView: 'productivity',
        isPrimaryAction: true,
      },
      {
        id: 'feat_voice_doc_creation',
        titleEn: 'Voice Document Creation & Dictation',
        titleAr: 'إنشاء المستندات بالصوت والإملاء الذكي',
        descEn: 'Dictate headings, paragraphs, lists, and punctuation with real-time spoken confirmation, safe replacement guards, and editable transcript.',
        descAr: 'إملاء العناوين والفقرات والقوائم وعلامات الترقيم بالصوت مع تأكيد صوتي فوري، حماية المستندات من الاستبدال، وتعديل النص المفرغ.',
        iconName: 'Mic',
        status: 'ready',
        statusLabelEn: 'Ready',
        statusLabelAr: 'جاهز للاستخدام',
        tagsEn: ['Voice Dictation', 'Punctuation Commands', 'Spoken Feedback', 'DOCX Export'],
        tagsAr: ['إملاء صوتي', 'أوامر الترقيم', 'تأكيد صوتي', 'تصدير DOCX'],
        targetView: 'productivity',
        targetTab: 'voice_doc',
      },
      {
        id: 'feat_writing_email_assistant',
        titleEn: 'Writing & Email Assistant',
        titleAr: 'مساعد الصياغة وتحرير البريد الإلكتروني',
        descEn: 'Draft, polish, and summarize messages in formal Arabic, Egyptian Ammiya, and English with tone/length controls and zero unauthorized sending.',
        descAr: 'صياغة وتنقيح وتلخيص الرسائل بالفصحى والعامية المصرية والإنجليزية مع ضبط النبرة والحجم وبدون إرسال غير مصرح.',
        iconName: 'Mail',
        status: 'ready',
        statusLabelEn: 'Ready',
        statusLabelAr: 'جاهز للاستخدام',
        tagsEn: ['Tone & Length', 'Formal/Egyptian/English', 'Subject & Sign-off', 'Draft Review'],
        tagsAr: ['النبرة والحجم', 'فصحى/عامية/إنجليزية', 'العنوان والتوقيع', 'مراجعة المسودة'],
        targetView: 'productivity',
        targetTab: 'writing_assistant',
      },
      {
        id: 'feat_powerpoint_creator',
        titleEn: 'Accessible PowerPoint & Slide Creator',
        titleAr: 'صانع العروض التقديمية الميسر (PowerPoint)',
        descEn: 'Generate structured presentations with titles, bullet points, speaker notes, screen-reader sequential review, and verified .PPTX export.',
        descAr: 'إنشاء عروض تقديمية منظمة مع عناوين ونقاط وملاحظات المتحدث، تصفح تتابعي لقارئ الشاشة، وتصدير PPTX حقيقي مجرب.',
        iconName: 'Presentation',
        status: 'ready',
        statusLabelEn: 'Ready',
        statusLabelAr: 'جاهز للاستخدام',
        tagsEn: ['Slide Titles', 'Speaker Notes', 'Screen Reader Review', 'Verified PPTX'],
        tagsAr: ['عناوين الشرائح', 'ملاحظات المتحدث', 'تصفح تتابعي', 'تصدير PPTX مجرب'],
        targetView: 'productivity',
        targetTab: 'powerpoint_creator',
      },
      {
        id: 'feat_excel_assistant',
        titleEn: 'Excel & Data Spreadsheet Assistant',
        titleAr: 'مساعد الجداول والبيانات وصيغ إكسل',
        descEn: 'Inspect table dimensions, summarize numeric columns, evaluate formulas (SUM, AVERAGE, IF), and safely update cells without silent overwriting.',
        descAr: 'قراءة أبعاد الجداول، تلخيص الأعمدة الرقمية، تقييم وشرح الصيغ (SUM, AVERAGE, IF)، والتعديل الآمن بدون الكتابة فوق البيانات دون تأكيد.',
        iconName: 'Table',
        status: 'ready',
        statusLabelEn: 'Ready',
        statusLabelAr: 'جاهز للاستخدام',
        tagsEn: ['Table Summary', 'Formula Explainer', 'Formula Safety', 'CSV/TSV Export'],
        tagsAr: ['ملخص الجدول', 'شرح الصيغ', 'أمان المعادلات', 'تصدير CSV/TSV'],
        targetView: 'productivity',
        targetTab: 'excel_assistant',
      },
      {
        id: 'feat_chart_describer',
        titleEn: 'Chart & Visual Data Describer',
        titleAr: 'واصف الرسوم البيانية والمخططات',
        descEn: 'Explains chart types, axes, series, trends, comparisons, and limitations with structured text equivalents and zero hallucinated numbers.',
        descAr: 'شرح نوع المخطط والمحاور والسلاسل والاتجاهات والمقارنات والقيود مع جدول بديل كامل وبدون افتعال أرقام غير موجودة.',
        iconName: 'BarChart3',
        status: 'ready',
        statusLabelEn: 'Ready',
        statusLabelAr: 'جاهز للاستخدام',
        tagsEn: ['Axes & Scales', 'Trend Analysis', 'Text Equivalent', 'Grounded Data'],
        tagsAr: ['المحاور والمقاييس', 'تحليل الاتجاهات', 'بديل نصي كامل', 'بيانات مثبتة'],
        targetView: 'productivity',
        targetTab: 'chart_describer',
      },
      // Removed (Esraa, Dec 2026): card claimed Ready but has no screen (no planner view). Re-add only with a real page.
      // Removed (Esraa, Dec 2026): card claimed Ready but has no screen (no goals view). Re-add only with a real page.
      {
        id: 'feat_cognitive_gym',
        titleEn: 'Cognitive Gym & Executive Functions',
        titleAr: 'الصالة المعرفية وتمارين الذاكرة',
        descEn: 'Auditory and logic exercises designed to sharpen working memory and focus for neurodivergent learners.',
        descAr: 'تمارين منطقية وصوتية مصممة لتقوية الذاكرة العاملة والتركيز لذوي التنوع العصبي وصعوبات التعلم.',
        iconName: 'Brain',
        status: 'ready',
        statusLabelEn: 'Ready',
        statusLabelAr: 'جاهز للاستخدام',
        tagsEn: ['Working Memory', 'Auditory Logic', 'Focus Training'],
        tagsAr: ['الذاكرة العاملة', 'المنطق الصوتي', 'تدريب التركيز'],
        targetView: 'gym',
      },
      // Removed (Esraa, Dec 2026): card claimed Ready but has no screen (no analytics view). Re-add only with a real page.
    ],
  },
  {
    id: 'move_explore',
    numericOrder: 4,
    titleEn: 'Move & Explore',
    titleAr: 'الحركة والاستكشاف',
    shortExplanationEn: 'Spatial memory for room items, environmental hazard detection, and ambient sound radar.',
    shortExplanationAr: 'الذاكرة المكانية للمقتنيات داخل الغرف، كشف العوائق بنبضات الاهتزاز، ورادار الأصوات المحيطة.',
    detailedPurposeEn: 'Supports physical orientation and independent room mobility with qualitative directional hints and zero metric distance hallucination.',
    detailedPurposeAr: 'يدعم التوجه المكاني والاستقلالية في الحركة داخل الغرف والمباني مع توجيهات نوعية صادقة.',
    iconName: 'Compass',
    themeColor: '#1769AA',
    accentBg: 'rgba(23, 105, 170, 0.12)',
    features: [
      {
        id: 'feat_mobility_workspace',
        titleEn: 'Mobility, Places & Public Transport Assistant',
        titleAr: 'مساعد الحركة واستكشاف الأماكن والنقل الميسر',
        descEn: 'Comprehensive orientation suite: place descriptions, sign reader, door assistance, bus transit identifier, accessible places directory, and navigation integration.',
        descAr: 'منظومة الحركة والتوجه الشاملة: وصف الأماكن، قراءة اللافتات، مرشد الأبواب، تمييز الحافلات، دليل الأماكن الميسرة، وتكامل خرائط الملاحة المعتمدة.',
        iconName: 'Compass',
        status: 'ready',
        statusLabelEn: 'Ready',
        statusLabelAr: 'جاهز للاستخدام',
        tagsEn: ['Orientation', 'Signs', 'Transit', 'Doors', 'Places Directory', 'Navigation'],
        tagsAr: ['التوجه المكاني', 'اللافتات', 'المواصلات', 'الأبواب', 'دليل الأماكن', 'الملاحة'],
        targetView: 'mobility',
        isPrimaryAction: true,
      },
      {
        id: 'feat_place_description',
        titleEn: 'Place & Landmark Description',
        titleAr: 'وصف المكان والمعالم المحيطة',
        descEn: 'Identifies entrances, counters, stairs, and doors using qualitative clock-face orientation without metric hallucination.',
        descAr: 'رصد المداخل ومكاتب الاستقبال والسلالم باتجاهات الساعة النوعية مع بيان حالات حجب الرؤية ودون افتعال مسافات.',
        iconName: 'Eye',
        status: 'ready',
        statusLabelEn: 'Ready',
        statusLabelAr: 'جاهز للاستخدام',
        tagsEn: ['Clock Directions', 'Landmarks', 'Obstruction Alerts'],
        tagsAr: ['ساعة الاتجاهات', 'معالم المكان', 'تنبيه حجب الرؤية'],
        targetView: 'mobility',
        targetTab: 'place_desc',
      },
      {
        id: 'feat_sign_direction_reader',
        titleEn: 'Sign & Direction Optical Reader',
        titleAr: 'قارئ اللافتات واللوحات الإرشادية',
        descEn: 'Strictly distinguishes verbatim OCR sign text from inferred directional advice across rooms, floors, and emergency exits.',
        descAr: 'فصل النص الحرفي المكتوب على اللافتات عن الإرشادات الاتجاهية المستنتجة لأرقام القاعات والطوابق ومخارج الطوارئ.',
        iconName: 'Signpost',
        status: 'ready',
        statusLabelEn: 'Ready',
        statusLabelAr: 'جاهز للاستخدام',
        tagsEn: ['Verbatim OCR', 'Inferred Directions', 'Room Numbers'],
        tagsAr: ['نص مطابق', 'توجيه مستنتج', 'أرقام القاعات'],
        targetView: 'mobility',
        targetTab: 'sign_reader',
      },
      {
        id: 'feat_entrance_door_assistant',
        titleEn: 'Entrance & Doorway Assistant',
        titleAr: 'مرشد المداخل والأبواب الميسر',
        descEn: 'Relative door direction and qualitative distance with honest disclosures of unverified accessibility features.',
        descAr: 'تحديد اتجاه الأبواب والمداخل بالساعة الإرشادية مع إقرار صادق بعدم التيقن من مواصفات الإتاحة عند غيابها.',
        iconName: 'DoorOpen',
        status: 'ready',
        statusLabelEn: 'Ready',
        statusLabelAr: 'جاهز للاستخدام',
        tagsEn: ['Door Finder', 'Qualitative Depth', 'Accessibility Disclosures'],
        tagsAr: ['رصد الأبواب', 'مسافة نوعية', 'فحص ميزات الإتاحة'],
        targetView: 'mobility',
        targetTab: 'entrance_door',
      },
      {
        id: 'feat_public_transit_assistant',
        titleEn: 'Public Transport & Bus Assistant',
        titleAr: 'مساعد وسائل النقل وحافلات الركاب',
        descEn: 'Reads bus route numbers and destinations with clear visual uncertainty warnings and zero fabricated live schedules.',
        descAr: 'قراءة أرقام خطوط الحافلات والوجهات مع إعلان صريح لعدم التيقن ومنع تلفيق مواعيد الوصول أو الجداول الحية.',
        iconName: 'Bus',
        status: 'ready',
        statusLabelEn: 'Ready',
        statusLabelAr: 'جاهز للاستخدام',
        tagsEn: ['Bus Numbers', 'Route Reading', 'Uncertainty Warnings'],
        tagsAr: ['أرقام الخطوط', 'قراءة الوجهات', 'تنبيه عدم التيقن'],
        targetView: 'mobility',
        targetTab: 'transit_assistant',
      },
      {
        id: 'feat_accessible_places_directory',
        titleEn: 'Verified Accessible Places Directory',
        titleAr: 'دليل الأماكن والمنشآت الميسرة المعتمدة',
        descEn: 'Non-fabricated directory of verified accessible facilities with data provenance, contact info, and navigation links.',
        descAr: 'دليل موثق بمواصفات الإتاحة الواقعية للمرافق والجامعات ومحطات النقل مع إقرار مصدر البيانات وتاريخ التحديث.',
        iconName: 'Building',
        status: 'ready',
        statusLabelEn: 'Ready',
        statusLabelAr: 'جاهز للاستخدام',
        tagsEn: ['Provenance', 'Verified Accessibility', 'External Navigation'],
        tagsAr: ['مصدر موثق', 'إتاحة معتمدة', 'تكامل الملاحة'],
        targetView: 'mobility',
        targetTab: 'places_directory',
      },
      {
        id: 'feat_navigation_gps_integration',
        titleEn: 'Navigation & External GPS Maps',
        titleAr: 'الملاحة وتكامل الخرائط المعتمدة',
        descEn: 'GPS accuracy evaluation and deep links to established navigation apps (Google Maps, Apple Maps, Waze, OSM).',
        descAr: 'تقييم دقة إشارة الأقمار الصناعية وفتح الوجهة في تطبيقات الملاحة الصوتية المعتمدة بتصريح مسبق.',
        iconName: 'Navigation',
        status: 'ready',
        statusLabelEn: 'Ready',
        statusLabelAr: 'جاهز للاستخدام',
        tagsEn: ['GPS Accuracy', 'Permission Guards', 'External Maps'],
        tagsAr: ['دقة GPS', 'إذن الموقع', 'خرائط معتمدة'],
        targetView: 'mobility',
        targetTab: 'gps_nav',
      },
      {
        id: 'feat_environment_assistant',
        titleEn: 'Adaptive Environment Assistant',
        titleAr: 'مساعد البيئة التكيفية',
        descEn: 'Checks ambient light and surrounding noise on-device and suggests real adaptations, without inventing readings.',
        descAr: 'يفحص إضاءة المكان والضجيج المحيط على الجهاز نفسه ويقترح تعديلات حقيقية مناسبة، دون اختلاق أي قراءات.',
        iconName: 'Leaf',
        status: 'ready',
        statusLabelEn: 'Ready',
        statusLabelAr: 'جاهز للاستخدام',
        tagsEn: ['Ambient Light', 'Noise Check', 'On-device'],
        tagsAr: ['الإضاءة المحيطة', 'فحص الضجيج', 'على الجهاز'],
        targetView: 'mobility',
        targetTab: 'environment',
      },
      // Removed (Esraa, Dec 2026): duplicate door — opens the same object-finder tool as feat_object_finder in See & Understand. Code (vision object tool) is unchanged; only this extra card went away.
      // Removed (Esraa, Dec 2026): duplicate door — opens the same scene tool as feat_visual_assistant. Obstacle alerts still live inside the visual assistant itself.
      // Removed (Esraa, Dec 2026): stale card — its target (toolkit radar tab) no longer exists anywhere in the app.
    ],
  },
  {
    id: 'communicate',
    numericOrder: 5,
    titleEn: 'Communicate & Express',
    titleAr: 'التواصل والتعبير',
    shortExplanationEn: 'Accessible everyday communication, human assistance, handwriting reader, voice notes, and payment guidance.',
    shortExplanationAr: 'التواصل اليومي الميسر، المساعدة البشرية المباشرة، قراءة الخط اليدوي، الرسائل الصوتية، وإرشادات الدفع.',
    detailedPurposeEn: 'Equips blind and visually impaired users with audio, tactile, and visual communication autonomy.',
    detailedPurposeAr: 'يمكّن المكفوفين وضعاف البصر من التواصل باستقلالية تامة عبر وسائل صوتية ولمسية متكاملة.',
    iconName: 'MessageSquare',
    themeColor: '#1769AA',
    accentBg: 'rgba(23, 105, 170, 0.12)',
    features: [
      {
        id: 'feat_accessible_communication_workspace',
        titleEn: 'Accessible Communication Assistant Workspace',
        titleAr: 'مساعد التواصل الشامل',
        descEn: 'Everyday communication suite: handwriting reader, voice note transcriber, and social message describer.',
        descAr: 'منظومة التواصل اليومي: قراءة الخط اليدوي، تفريغ الرسائل الصوتية، ووصف صور المحادثات.',
        iconName: 'MessageSquare',
        status: 'ready',
        statusLabelEn: 'Ready',
        statusLabelAr: 'جاهز للاستخدام',
        tagsEn: ['Handwriting', 'Voice Notes', 'Social Messaging'],
        tagsAr: ['خط يدوي', 'رسائل صوتية', 'محادثات'],
        targetView: 'communicate',
        isPrimaryAction: true,
      },
      // Removed (Esraa, Dec 2026): duplicate door — handwriting/prescription reading stays available from the vision page quick reads; the communication tab went away.
      // Removed (Esraa, Dec 2026): duplicate door — voice/audio transcription lives under Read & Learn (Audio & Documents); the communication tab went away.
      {
        id: 'feat_social_message_describer',
        titleEn: 'Social Message Image Describer & Drafter',
        titleAr: 'واصف صور المحادثات ومساعد الصياغة',
        descEn: 'Explains photos received in messaging apps and drafts replies with strict review-before-send protection.',
        descAr: 'شرح الصور الواردة بالمحادثات وصياغة الردود بنبرات متعددة مع حظر كامل للإرسال التلقائي دون مراجعة.',
        iconName: 'MessageSquare',
        status: 'ready',
        statusLabelEn: 'Ready',
        statusLabelAr: 'جاهز للاستخدام',
        tagsEn: ['Image Description', 'Reply Drafter', 'Review Before Send'],
        tagsAr: ['وصف الصور', 'صياغة الرد', 'مراجعة قبل الإرسال'],
        targetView: 'communicate',
        targetTab: 'social_assistant',
      },
      // Preserved Deaf & Hard-of-Hearing Features:
    ],
  },
  {
    id: 'personalize',
    numericOrder: 6,
    titleEn: 'Personalize',
    titleAr: 'التخصيص والإعدادات',
    shortExplanationEn: 'Accessibility passport, privacy & security controls, student progress, and care circle.',
    shortExplanationAr: 'جواز التيسير، إعدادات الخصوصية والأمان، تقدم الطالب، وإدارة دائرة الرعاية والدعم.',
    detailedPurposeEn: 'A central privacy-first control hub where users customize speech, text size, contrast, language, and security settings.',
    detailedPurposeAr: 'مركز تحكم موحد يضمن الخصوصية ويتيح تخصيص الصوت والخطوط والتباين واللغات ومشاركة التقدم بأمان.',
    iconName: 'Settings',
    themeColor: '#1769AA',
    accentBg: 'rgba(23, 105, 170, 0.12)',
    features: [
      {
        id: 'feat_accessibility_passport',
        titleEn: 'Unified Accessibility Passport & Preferences',
        titleAr: 'جواز التيسير وإعدادات الوصول',
        descEn: 'Personalized accessibility adjustments (speech rate, voice, contrast, screen reader font scaling, haptics).',
        descAr: 'تخصيص شامل لتفضيلات الإتاحة (سرعة الصوت، التباين، حجم الخط، الاهتزاز اللمسي) وحفظها محلياً.',
        iconName: 'ShieldCheck',
        status: 'ready',
        statusLabelEn: 'Ready',
        statusLabelAr: 'جاهز للاستخدام',
        tagsEn: ['Speech Rate', 'High Contrast', 'Passport Export'],
        tagsAr: ['سرعة الصوت', 'تباين فائق', 'تصدير الجواز'],
        targetView: 'settings',
        isPrimaryAction: true,
      },
      {
        id: 'feat_voice_audio_preferences',
        titleEn: 'Voice, Pitch & Speech Controls',
        titleAr: 'تفضيلات الصوت وسرعة القراءة والطبقة',
        descEn: 'Configure speech synthesis language, native system voice, reading speed, volume, and pitch with browser capability disclosures.',
        descAr: 'تخصيص لغة النطق والصوت المحلي للنظام وسرعة القراءة والطبقة ومستوى الصوت مع بيان قيود المتصفح.',
        iconName: 'Volume2',
        status: 'ready',
        statusLabelEn: 'Ready',
        statusLabelAr: 'جاهز للاستخدام',
        tagsEn: ['Voice Select', 'Rate 0.5-2.0x', 'Pitch', 'Tashkeel'],
        tagsAr: ['اختيار الصوت', 'السرعة', 'طبقة الصوت', 'التشكيل'],
        targetView: 'settings',
        targetTab: 'voice',
      },
      {
        id: 'feat_description_reading_preferences',
        titleEn: 'Visual Descriptions & Reading Defaults',
        titleAr: 'تفضيلات الوصف البصري والقراءة والعملات',
        descEn: 'Set concise or detailed scene descriptions, description dialect, default reading mode, preferred currency, and units.',
        descAr: 'تحديد عمق الوصف البصري (موجز/مفصل)، لغة الشرح، العملة المفضلة، نمط نطق الأرقام، ووحدات القياس.',
        iconName: 'FileText',
        status: 'ready',
        statusLabelEn: 'Ready',
        statusLabelAr: 'جاهز للاستخدام',
        tagsEn: ['Concise/Detailed', 'Currency', 'Units', 'Reading Mode'],
        tagsAr: ['موجز ومفصل', 'العملة', 'الوحدات', 'نمط القراءة'],
        targetView: 'settings',
        targetTab: 'descriptions',
      },
      {
        id: 'feat_shortcuts_commands',
        titleEn: 'Personal Commands & Accessible Shortcuts',
        titleAr: 'الأوامر الصوتية واختصارات لوحة المفاتيح',
        descEn: 'Discoverable keyboard shortcuts matrix, screen reader conflict prevention, custom voice phrases, and restore defaults.',
        descAr: 'مصفوفة اختصارات لوحة المفاتيح الميسرة مع منع التعارض مع قارئات الشاشة والأمر الصوتي المخصص.',
        iconName: 'Keyboard',
        status: 'ready',
        statusLabelEn: 'Ready',
        statusLabelAr: 'جاهز للاستخدام',
        tagsEn: ['Keyboard Matrix', 'No Conflict', 'Voice Phrase', 'Restore'],
        tagsAr: ['مصفوفة الاختصارات', 'منع التعارض', 'أمر صوتي', 'استعادة'],
        targetView: 'settings',
        targetTab: 'shortcuts',
      },
      {
        id: 'feat_reading_history_manager',
        titleEn: 'Reading History & Learning Bookmark Manager',
        titleAr: 'سجل القراءة واستئناف الكتب والمحاضرات',
        descEn: 'Resume documents and audio lectures from exact page/second markers without storing heavy binary content unnecessarily.',
        descAr: 'استئناف قراءة الكتب والمحاضرات من موضع التوقف مع إمكانية مسح السجلات وحفظ الخصوصية محلياً.',
        iconName: 'History',
        status: 'ready',
        statusLabelEn: 'Ready',
        statusLabelAr: 'جاهز للاستخدام',
        tagsEn: ['Resume Progress', 'Local Bookmarks', 'Clear History'],
        tagsAr: ['استئناف القراءة', 'علامات محلية', 'مسح السجل'],
        targetView: 'settings',
        targetTab: 'history',
      },
      {
        id: 'feat_assistant_memory_privacy',
        titleEn: 'Privacy-First Assistant Memory & Opt-in',
        titleAr: 'ذاكرة المساعد الشخصي بخصوصية تامة',
        descEn: 'Strict opt-in assistant memory: review, edit, or delete stored entries, pause memory, and block sensitive national IDs/passwords.',
        descAr: 'ذاكرة مساعد باشتراك اختياري صريح مع إمكانية التعديل والحذف والإيقاف المؤقت ومنع حفظ البيانات السرية.',
        iconName: 'Brain',
        status: 'ready',
        statusLabelEn: 'Ready',
        statusLabelAr: 'جاهز للاستخدام',
        tagsEn: ['Strict Opt-in', 'Edit/Delete', 'Pause', 'No Sensitive Data'],
        tagsAr: ['اشتراك اختياري', 'تعديل وحذف', 'إيقاف مؤقت', 'حماية الأرقام القومية'],
        targetView: 'settings',
        targetTab: 'memory',
      },
      {
        id: 'feat_offline_connectivity_status',
        titleEn: 'Offline Capabilities & Connectivity Status',
        titleAr: 'إمكانيات العمل دون إنترنت وحالة الاتصال',
        descEn: 'Real-time online/offline network indicator and honest capability matrix distinguishing genuine offline tools from cloud AI.',
        descAr: 'مؤشر فوري لحالة الاتصال مع مصفوفة صادقة توضح الميزات التي تعمل دون إنترنت وتلك التي تتطلب شبكة.',
        iconName: 'Wifi',
        status: 'ready',
        statusLabelEn: 'Ready',
        statusLabelAr: 'جاهز للاستخدام',
        tagsEn: ['Real-time Status', 'Offline Tools', 'Zero Fake Offline AI'],
        tagsAr: ['حالة الشبكة', 'أدوات دون إنترنت', 'بيانات دقيقة'],
        targetView: 'settings',
        targetTab: 'offline',
      },
      {
        id: 'feat_student_profile',
        titleEn: 'Student Progress & Identity Passport',
        titleAr: 'تقدمي التعليمي وجواز الهوية',
        descEn: 'Summary of completed study modules, learning streaks, earned badges, and assistive preferences.',
        descAr: 'سجل إنجاز الموديولات التعليمية، شارات الإتقان المكتسبة، وخطة التيسير الأكاديمية.',
        iconName: 'User',
        status: 'ready',
        statusLabelEn: 'Ready',
        statusLabelAr: 'جاهز للاستخدام',
        tagsEn: ['Learning Streaks', 'Mastery Badges', 'Academic Plan'],
        tagsAr: ['استمرارية التعلم', 'شارات الإتقان', 'الخطة الأكاديمية'],
        targetView: 'profile',
      },
      {
        id: 'feat_privacy_security',
        titleEn: 'Privacy & Security Center',
        titleAr: 'الخصوصية وأمان البيانات',
        descEn: 'Zero-knowledge client encryption controls, data export, local cache clearing, and permission manager.',
        descAr: 'إدارة أذونات الكاميرا والميكروفون، تصدير البيانات، مسح السجلات محلياً، والتشفير الكامل للبيانات.',
        iconName: 'Shield',
        status: 'ready',
        statusLabelEn: 'Ready',
        statusLabelAr: 'جاهز للاستخدام',
        tagsEn: ['Zero Knowledge', 'Audit Logs', 'Clear Cache'],
        tagsAr: ['تشفير تام', 'سجل الفحص', 'مسح الذاكرة المؤقتة'],
        targetView: 'privacy_security',
      },
      {
        id: 'feat_caregiver_support',
        // Relabeled (Esraa, Dec 2026): no caregiver-linking feature exists; the target is the
        // Support Center (FAQ + email). Honest name instead of a promised care circle.
        titleEn: 'Support & Assistance',
        titleAr: 'الدعم والمساعدة',
        descEn: 'Answers to common questions and a direct email channel to the support team.',
        descAr: 'إجابات للأسئلة الشائعة وقناة تواصل مباشرة مع فريق الدعم بالبريد.',
        iconName: 'LifeBuoy',
        status: 'ready',
        statusLabelEn: 'Ready',
        statusLabelAr: 'جاهز للاستخدام',
        tagsEn: ['Consent Linking', 'Direct Support', 'Safety Circle'],
        tagsAr: ['ربط بموافقة', 'دعم مباشر', 'دائرة الأمان'],
        targetView: 'support',
      },
    ],
  },
];

/**
 * Helper: Find section by ID
 */
export function getProductSection(id: ProductSectionId): ProductSectionDefinition | undefined {
  return PRODUCT_SECTIONS.find((s) => s.id === id);
}

/**
 * Helper: Resolve icon component dynamically
 */
export function getSectionIconComponent(iconName: string): React.ComponentType<{ className?: string }> {
  switch (iconName) {
    case 'Eye': return Eye;
    case 'BookOpen': return BookOpen;
    case 'Briefcase': return Briefcase;
    case 'Compass': return Compass;
    case 'MessageSquare': return MessageSquare;
    case 'Settings': return Settings;
    case 'ScanLine': return ScanLine;
    case 'Banknote': return Banknote;
    case 'Palette': return Palette;
    case 'Users': return Users;
    case 'Headphones': return Headphones;
    case 'GraduationCap': return GraduationCap;
    case 'Sparkles': return Sparkles;
    case 'BarChart3': return BarChart3;
    case 'Calendar': return Calendar;
    case 'Brain': return Brain;
    case 'Radio': return Radio;
    case 'Ear': return Ear;
    case 'Mic': return Mic;
    case 'ShieldCheck': return ShieldCheck;
    case 'User': return User;
    case 'Shield': return Shield;
    case 'LifeBuoy': return LifeBuoy;
    case 'Volume2': return Volume2;
    case 'Mail': return Mail;
    case 'Presentation': return Presentation;
    case 'Table': return Table;
    case 'CheckSquare': return CheckSquare;
    case 'FileText': return FileText;
    case 'DoorOpen': return DoorOpen;
    case 'Signpost': return Signpost;
    case 'Bus': return Bus;
    case 'Building': return Building;
    case 'Navigation': return Navigation;
    case 'Video': return Video;
    case 'CheckCircle2': return CheckCircle2;
    case 'Keyboard': return Keyboard;
    case 'History': return History;
    case 'Wifi': return Wifi;
    case 'Layers': return Layers;
    case 'Leaf': return Leaf;
    default: return Sparkles;
  }
}
