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
    icon: <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />,
    dotClass: 'bg-emerald-500 ring-2 ring-emerald-500/20',
    textClass: 'text-emerald-800 dark:text-emerald-300 font-semibold',
    containerClass: 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800/60',
  },
  processing: {
    icon: <Clock className="w-3.5 h-3.5 text-rafiqi-primary dark:text-rafiqi-primary-muted animate-spin motion-reduce:animate-none" aria-hidden="true" />,
    dotClass: 'bg-rafiqi-primary ring-2 ring-rafiqi-primary/20',
    textClass: 'text-rafiqi-primary-dark dark:text-rafiqi-primary-muted font-semibold',
    containerClass: 'bg-rafiqi-primary-light dark:bg-rafiqi-surface-elevated border-rafiqi-primary/30 dark:border-rafiqi-border-dark',
  },
  warning: {
    icon: <AlertTriangle className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" aria-hidden="true" />,
    dotClass: 'bg-sky-500 ring-2 ring-sky-500/20',
    textClass: 'text-sky-800 dark:text-sky-300 font-semibold',
    containerClass: 'bg-sky-50 dark:bg-sky-950/40 border-sky-200 dark:border-sky-800/60',
  },
  error: {
    icon: <AlertCircle className="w-3.5 h-3.5 text-red-600 dark:text-red-400" aria-hidden="true" />,
    dotClass: 'bg-red-500 ring-2 ring-red-500/20',
    textClass: 'text-red-800 dark:text-red-300 font-semibold',
    containerClass: 'bg-red-50 dark:bg-red-950/40 border-red-200 dark:border-red-800/60',
  },
  idle: {
    icon: <Disc className="w-3.5 h-3.5 text-stone-500 dark:text-stone-400" aria-hidden="true" />,
    dotClass: 'bg-stone-400 ring-2 ring-stone-400/20',
    textClass: 'text-stone-700 dark:text-stone-300 font-medium',
    containerClass: 'bg-stone-100 dark:bg-stone-800 border-stone-200 dark:border-stone-700',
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
