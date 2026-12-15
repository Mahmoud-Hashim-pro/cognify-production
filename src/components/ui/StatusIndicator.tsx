import React from 'react';
import { cn } from '../../lib/utils';
import { CheckCircle2, AlertTriangle, AlertCircle, Clock, Disc } from 'lucide-react';

export type StatusType = 'active' | 'processing' | 'warning' | 'error' | 'idle';

export interface StatusIndicatorProps extends React.HTMLAttributes<HTMLDivElement> {
  status: StatusType;
  label: string;
  showIcon?: boolean;
  size?: 'sm' | 'md';
}

const statusConfig: Record<
  StatusType,
  {
    icon: React.ReactNode;
    dotClass: string;
    textClass: string;
    containerClass: string;
  }
> = {
  active: {
    icon: <CheckCircle2 className="w-3.5 h-3.5 text-[#C9A227] dark:text-[#E4C766]" aria-hidden="true" />,
    dotClass: 'bg-[#C9A227] ring-2 ring-[#C9A227]/40',
    textClass: 'text-[#C9A227] dark:text-[#E4C766] font-semibold',
    containerClass: 'bg-[#C9A227]/10 dark:bg-[#141419] border-[#C9A227]/40 dark:border-[#232327]',
  },
  processing: {
    icon: <Clock className="w-3.5 h-3.5 text-rafiqi-primary dark:text-rafiqi-primary-muted animate-spin motion-reduce:animate-none" aria-hidden="true" />,
    dotClass: 'bg-rafiqi-primary ring-2 ring-rafiqi-primary/20',
    textClass: 'text-rafiqi-primary-dark dark:text-rafiqi-primary-muted font-semibold',
    containerClass: 'bg-rafiqi-primary-light dark:bg-rafiqi-surface-elevated border-rafiqi-primary/30 dark:border-rafiqi-border-dark',
  },
  warning: {
    icon: <AlertTriangle className="w-3.5 h-3.5 text-[#C9A227] dark:text-[#E4C766]" aria-hidden="true" />,
    dotClass: 'bg-[#C9A227] ring-2 ring-[#C9A227]/40',
    textClass: 'text-[#C9A227] dark:text-[#E4C766] font-semibold',
    containerClass: 'bg-[#C9A227]/10 dark:bg-[#141419] border-[#C9A227]/40 dark:border-[#232327]',
  },
  error: {
    icon: <AlertCircle className="w-3.5 h-3.5 text-[#E58F99] dark:text-[#E58F99]" aria-hidden="true" />,
    dotClass: 'bg-[#C43D4D] ring-2 border-[#C43D4D]',
    textClass: 'text-[#E58F99] dark:text-[#E58F99] font-semibold',
    containerClass: 'bg-[#C43D4D] dark:bg-[#C43D4D] border-[#C43D4D] dark:border-[#C43D4D]',
  },
  idle: {
    icon: <Disc className="w-3.5 h-3.5 text-[#6E6E75] dark:text-[#A7A7AD]" aria-hidden="true" />,
    dotClass: 'bg-[#A7A7AD] ring-2 ring-[#C9A227]/40',
    textClass: 'text-[#3A3A40] dark:text-[#D6D3CB] font-medium',
    containerClass: 'bg-[#F4F1EA] dark:bg-[#141419] border-[#232327] dark:border-[#232327]',
  },
};

/**
 * StatusIndicator enforces accessibility rule:
 * NEVER communicate important information through color alone.
 * Always renders both a distinct semantic icon and accessible label.
 */
export const StatusIndicator: React.FC<StatusIndicatorProps> = ({
  status,
  label,
  showIcon = true,
  size = 'md',
  className,
  ...props
}) => {
  const config = statusConfig[status];

  return (
    <div
      role="status"
      className={cn(
        'inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-xs font-sans select-none',
        config.containerClass,
        size === 'sm' && 'text-xs px-2 py-0.5',
        className
      )}
      {...props}
    >
      {showIcon ? (
        config.icon
      ) : (
        <span className={cn('w-2 h-2 rounded-full shrink-0', config.dotClass)} aria-hidden="true" />
      )}
      <span className={config.textClass}>{label}</span>
    </div>
  );
};

export default StatusIndicator;
