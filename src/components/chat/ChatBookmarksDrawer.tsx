import React from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Bookmark, X, Copy, Trash2, ExternalLink, Sparkles } from 'lucide-react';
import { L, isArabicLocale, localize } from '../../lib/translations';
import { toast } from '../Toast';
import { pedagogyLabel } from '../../lib/adaptiveLearning';

export interface BookmarkedInsight {
  id: string;
  messageId: string;
  content: string;
  timestamp: string;
  pedagogyStyle?: string;
}

export interface ChatBookmarksDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  bookmarks: BookmarkedInsight[];
  onRemoveBookmark: (id: string) => void;
  onJumpToMessage?: (messageId: string) => void;
  language?: string;
}

export default function ChatBookmarksDrawer({
  isOpen,
  onClose,
  bookmarks,
  onRemoveBookmark,
  onJumpToMessage,
  language = 'Arabic',
}: ChatBookmarksDrawerProps) {
  const isAr = isArabicLocale(language);

  const handleCopy = (text: string) => {
    navigator.clipboard.writeText(text);
    toast.success(
      isAr ? 'تم نسخ الفكرة بنجاح' : L('Insight copied to clipboard'),
      isAr ? 'تم النسخ' : L('Copied')
    );
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <>
          {/* Backdrop */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50"
          />

          {/* Drawer */}
          <motion.div
            initial={{ x: isAr ? -380 : 380, opacity: 0 }}
            animate={{ x: 0, opacity: 1 }}
            exit={{ x: isAr ? -380 : 380, opacity: 0 }}
            transition={{ type: 'spring', damping: 25, stiffness: 280 }}
            className={`fixed inset-y-0 ${isAr ? 'start-0' : 'end-0'} z-50 w-full max-w-sm bg-[#0C0C0F]/95 border-${isAr ? 'e' : 's'} border-[#1A1A1F]/70 shadow-2xl backdrop-blur-2xl flex flex-col ring-1 ring-[#C9A227]/10`}
          >
            {/* Header */}
            <div className="flex items-center justify-between p-4 border-b border-[#1A1A1F]/50 bg-[#0C0C0F]/90">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-[12px] bg-[#1A1A1F]/40 border border-[#C9A227]/40 flex items-center justify-center text-[#C9A227]">
                  <Bookmark className="w-4 h-4 fill-[#C9A227]" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-white">
                    {localize(language, 'Saved Insights & Notes', 'بنك الأفكار والإجابات المحفوظة')}
                  </h3>
                  <p className="text-xs text-[#C9A227]/80">
                    {bookmarks.length} {localize(language, 'saved key points', 'نقاط محفوظة للمراجعة')}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label={localize(language, 'Close saved insights drawer', 'إغلاق قائمة الملاحظات المحفوظة')}
                className="min-h-[48px] p-1.5 rounded-[12px] text-[#A7A7AD] hover:text-[#C9A227] hover:bg-[#1A1A1F]/30 transition-colors focus-visible:ring-2 focus-visible:ring-[#C9A227] focus:outline-none px-4 py-2.5"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            {/* List */}
            <div className="flex-1 overflow-y-auto p-4 space-y-3 custom-scrollbar">
              {bookmarks.length === 0 ? (
                <div className="h-full flex flex-col items-center justify-center text-center p-6 text-[#A7A7AD] space-y-3">
                  <div className="w-12 h-12 rounded-[16px] bg-[#0C0C0F] border border-[#1A1A1F]/50 flex items-center justify-center text-[#C9A227]/60">
                    <Bookmark className="w-6 h-6" />
                  </div>
                  <p className="text-xs leading-relaxed font-medium">
                    {localize(
                      language,
                      'No saved insights yet. Click the bookmark icon on any AI explanation to pin it here for quick exam review.',
                      'لم تحفظ أي إجابات بعد. اضغط على أيقونة الحفظ (📌) أسفل أي شرح لتثبيته هنا والمراجعة السريعة ليلة الامتحان.'
                    )}
                  </p>
                </div>
              ) : (
                bookmarks.map((b) => (
                  <div
                    key={b.id}
                    className="p-3.5 rounded-[16px] bg-[#0C0C0F] border border-[#1A1A1F]/50 hover:border-[#C9A227]/50 transition-all space-y-2 group shadow-md"
                  >
                    <div className="flex items-center justify-between text-xs text-[#A7A7AD] border-b border-[#1A1A1F]/40 pb-1.5">
                      <span className="flex items-center gap-1 font-mono text-[#C9A227]/80">
                        <Sparkles className="w-3 h-3 text-[#C9A227]" />
                        {new Date(b.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                      </span>
                      {pedagogyLabel(b.pedagogyStyle, language) && (
                        <span className="px-1.5 py-0.5 rounded-[10px] bg-[#2D0B16] text-[#C9A227] border border-[#1A1A1F]/60 font-semibold text-xs">
                          {pedagogyLabel(b.pedagogyStyle, language)}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-[#D6D3CB] line-clamp-4 leading-relaxed font-normal">
                      {b.content}
                    </p>
                    <div className="flex items-center justify-between pt-1 text-[#A7A7AD]">
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleCopy(b.content)}
                          className="p-1 rounded-[10px] hover:text-[#C9A227] hover:bg-[#1A1A1F]/30 transition-colors text-xs flex items-center gap-1"
                          title={localize(language, 'Copy', 'نسخ')}
                        >
                          <Copy className="w-3.5 h-3.5" />
                          <span>{localize(language, 'Copy', 'نسخ')}</span>
                        </button>
                        {onJumpToMessage && (
                          <button
                            type="button"
                            onClick={() => {
                              onJumpToMessage(b.messageId);
                              onClose();
                            }}
                            className="p-1 rounded-[10px] hover:text-[#C9A227] hover:bg-[#1A1A1F]/30 transition-colors text-xs flex items-center gap-1"
                            title={localize(language, 'Jump to message', 'الانتقال إلى الرسالة')}
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                            <span>{localize(language, 'Jump', 'انتقال')}</span>
                          </button>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => onRemoveBookmark(b.id)}
                        className="p-1 rounded-[10px] hover:text-[#E58F99] hover:bg-[#C43D4D] transition-colors text-[#6E6E75]"
                        title={localize(language, 'Delete', 'حذف')}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );
}
