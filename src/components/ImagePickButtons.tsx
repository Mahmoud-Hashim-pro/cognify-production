import React from 'react';
import { Camera, ImageUp } from 'lucide-react';
import { L } from '../lib/translations';

/**
 * Shared photo input: a primary "take a photo with the camera" button (native
 * capture) and a secondary "choose a photo from the device" button. Both give
 * the same File to onChange. Targets are 48px.
 */
export default function ImagePickButtons({
  id,
  isAr,
  onChange,
  capture = 'environment',
}: {
  id: string;
  isAr: boolean;
  onChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
  capture?: 'environment' | 'user';
}) {
  const loc = (en: string, ar: string) => (isAr ? ar : L(en));
  return (
    <div className="flex flex-col gap-2 w-full">
      <label
        htmlFor={`${id}-camera`}
        className="w-full min-h-[48px] px-4 py-2.5 rounded-xl border border-slate-300 dark:border-[#33404E] bg-transparent text-sm font-bold flex items-center justify-center gap-2 cursor-pointer transition-all focus-within:ring-2 focus-within:ring-[#1769AA]"
      >
        <Camera className="w-4 h-4" />
        <span>{loc('Take a photo with the camera', 'تصوير بالكاميرا')}</span>
        <input id={`${id}-camera`} aria-label={loc('Take a photo with the camera', 'تصوير بالكاميرا')} type="file" accept="image/*" capture={capture} onChange={onChange} className="sr-only" />
      </label>
      <label
        htmlFor={id}
        className="w-full min-h-[48px] px-4 py-2.5 rounded-xl border border-slate-300 dark:border-[#33404E] bg-transparent text-sm font-bold flex items-center justify-center gap-2 cursor-pointer transition-all focus-within:ring-2 focus-within:ring-[#1769AA]"
      >
        <ImageUp className="w-4 h-4" />
        <span>{loc('Choose a photo from your device', 'اختيار صورة من الجهاز')}</span>
        <input id={id} aria-label={loc('Choose a photo from your device', 'اختيار صورة من الجهاز')} type="file" accept="image/*" onChange={onChange} className="sr-only" />
      </label>
    </div>
  );
}
