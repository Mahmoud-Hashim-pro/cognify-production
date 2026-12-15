import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";
import { Mic, MicOff, Video, VideoOff, Brain, Sparkles, MessageSquare, Eye, Camera, RefreshCw, Hand, Heart, HelpCircle, ThumbsUp, ThumbsDown, Smile, Frown, Clock, Ear, MessageCircle, Home, Briefcase, Octagon, User } from 'lucide-react';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export const getSignIconForWord = (word: string) => {
  const w = word.toLowerCase().replace(/[^a-z]/g, '');
  switch (w) {
    case 'hello': case 'hi': case 'hey': return <Hand className="w-5 h-5 text-[#E4C766]" />;
    case 'bye': case 'goodbye': return <Hand className="w-5 h-5 text-[#E58F99]" />;
    case 'love': case 'like': return <Heart className="w-5 h-5 text-[#E58F99]" />;
    case 'you': case 'your': case 'yours': return <User className="w-5 h-5 text-[#E4C766]" />;
    case 'i': case 'me': case 'my': case 'mine': return <User className="w-5 h-5 text-[#E4C766]" />;
    case 'what': case 'why': case 'how': case 'who': case 'where': case 'when': return <HelpCircle className="w-5 h-5 text-[#E4C766]" />;
    case 'yes': case 'yeah': case 'yup': case 'ok': case 'okay': return <ThumbsUp className="w-5 h-5 text-[#E4C766]" />;
    case 'no': case 'nah': case 'nope': return <ThumbsDown className="w-5 h-5 text-[#E58F99]" />;
    case 'good': case 'great': case 'awesome': return <Smile className="w-5 h-5 text-[#E4C766]" />;
    case 'bad': case 'terrible': case 'awful': return <Frown className="w-5 h-5 text-[#E58F99]" />;
    case 'time': case 'wait': case 'soon': case 'later': return <Clock className="w-5 h-5 text-[#6E6E75]" />;
    case 'see': case 'look': case 'watch': return <Eye className="w-5 h-5 text-[#E4C766]" />;
    case 'hear': case 'listen': case 'sound': return <Ear className="w-5 h-5 text-[#E4C766]" />;
    case 'speak': case 'say': case 'talk': case 'tell': return <MessageCircle className="w-5 h-5 text-primary" />;
    case 'home': case 'house': return <Home className="w-5 h-5 text-[#C9A227]" />;
    case 'work': case 'job': return <Briefcase className="w-5 h-5 text-[#6E6E75]" />;
    case 'stop': case 'halt': case 'end': return <Octagon className="w-5 h-5 text-[#E58F99]" />;
    default: return <span className="font-black text-[#A7A7AD] text-sm uppercase">{w.charAt(0) || '?'}</span>;
  }
};

export function formatDate(date: string | Date) {
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  }).format(new Date(date));
}
