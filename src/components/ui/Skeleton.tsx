import React from 'react';
import { cn } from '../../lib/utils';

export interface SkeletonProps extends React.HTMLAttributes<HTMLDivElement> {
  variant?: 'text' | 'circular' | 'rectangular' | 'card';
  width?: string | number;
  height?: string | number;
}

export const Skeleton: React.FC<SkeletonProps> = ({
  variant = 'text',
  width,
  height,
  className,
  style,
  ...props
}) => {
  const customStyle: React.CSSProperties = {
    width,
    height,
    ...style,
  };

  return (
    <div
      aria-hidden="true"
      style={customStyle}
      className={cn(
        'animate-pulse motion-reduce:animate-none',
        'bg-[#E6E1D6] dark:bg-[#141419]',
        variant === 'text' && 'h-4 w-full rounded-[12px]',
        variant === 'circular' && 'rounded-full w-10 h-10',
        variant === 'rectangular' && 'rounded-[12px] w-full h-24',
        variant === 'card' && 'rounded-[16px] w-full h-48 border border-[#232327] dark:border-[#232327]',
        className
      )}
      {...props}
    />
  );
};

export default Skeleton;
