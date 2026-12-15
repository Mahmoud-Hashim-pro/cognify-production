import React from 'react';
import { cn } from '../../lib/utils';

export type FeatureIconTone = 
  | 'indigo' 
  | 'teal' 
  | 'amber' 
  | 'emerald' 
  | 'purple' 
  | 'rose' 
  | 'neutral';

export type FeatureIconSize = 'sm' | 'md' | 'lg';

export interface FeatureIconProps extends React.HTMLAttributes<HTMLDivElement> {
  icon: React.ReactNode;
  tone?: FeatureIconTone;
  size?: FeatureIconSize;
  rounded?: 'lg' | 'xl' | '2xl' | 'full';
}

const toneStyles: Record<FeatureIconTone, { bg: string; text: string }> = {
  indigo: {
    bg: 'bg-[#232327]/10 dark:bg-[#B08F1F]/20 border border-[#232327]/20 dark:border-[#B08F1F]/30',
    text: 'text-[#232327] dark:text-[#E4C766]',
  },
  teal: {
    bg: 'bg-[#232327]/10 dark:bg-[#232327]/20 border border-[#232327]/20 dark:border-[#232327]/30',
    text: 'text-[#232327] dark:text-[#E4C766]',
  },
  amber: {
    bg: 'bg-[#C9A227] dark:bg-[#C9A227] border border-[#C9A227]/40 dark:border-[#C9A227]/40',
    text: 'text-[#C9A227] dark:text-[#E4C766]',
  },
  emerald: {
    bg: 'bg-[#C9A227] dark:bg-[#C9A227] border border-[#C9A227]/40 dark:border-[#C9A227]/40',
    text: 'text-[#C9A227] dark:text-[#E4C766]',
  },
  purple: {
    bg: 'bg-[#C9A227] dark:bg-[#C9A227] border border-[#C9A227]/40 dark:border-[#C9A227]/40',
    text: 'text-[#C9A227] dark:text-[#E4C766]',
  },
  rose: {
    bg: 'bg-[#C43D4D] dark:bg-[#C43D4D] border border-[#C43D4D] dark:border-[#C43D4D]',
    text: 'text-[#E58F99] dark:text-[#E58F99]',
  },
  neutral: {
    bg: 'bg-[#E6E1D6] dark:bg-[#141419] border border-[#232327] dark:border-[#232327]',
    text: 'text-[#3A3A40] dark:text-[#D6D3CB]',
  },
};

const sizeStyles: Record<FeatureIconSize, { container: string; icon: string }> = {
  sm: { container: 'w-8 h-8', icon: 'w-4 h-4' },
  md: { container: 'w-10 h-10', icon: 'w-5 h-5' },
  lg: { container: 'w-12 h-12', icon: 'w-6 h-6' },
};

const roundedMap = {
  lg: 'rounded-[12px]',
  xl: 'rounded-[12px]',
  '2xl': 'rounded-[16px]',
  full: 'rounded-full',
};

export const FeatureIcon: React.FC<FeatureIconProps> = ({
  icon,
  tone = 'teal',
  size = 'md',
  rounded = '2xl',
  className,
  ...props
}) => {
  const toneStyle = toneStyles[tone];
  const sizeStyle = sizeStyles[size];

  return (
    <div
      className={cn(
        'inline-flex items-center justify-center shrink-0 transition-colors duration-150 select-none shadow-xs',
        toneStyle.bg,
        toneStyle.text,
        sizeStyle.container,
        roundedMap[rounded],
        className
      )}
      aria-hidden="true"
      {...props}
    >
      <span className={cn('flex items-center justify-center', sizeStyle.icon)}>
        {icon}
      </span>
    </div>
  );
};

export default FeatureIcon;
