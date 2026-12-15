import React, { useId } from 'react';
import { cn } from '../../lib/utils';
import { AlertCircle } from 'lucide-react';

export interface TextareaProps extends React.TextareaHTMLAttributes<HTMLTextAreaElement> {
  label?: string;
  helperText?: string;
  errorMessage?: string;
  showCount?: boolean;
}

export const Textarea = React.forwardRef<HTMLTextAreaElement, TextareaProps>(
  (
    {
      className,
      label,
      helperText,
      errorMessage,
      showCount = false,
      maxLength,
      value,
      defaultValue,
      id: customId,
      disabled,
      required,
      rows = 4,
      ...props
    },
    ref
  ) => {
    const autoId = useId();
    const id = customId || autoId;
    const helperId = `${id}-helper`;
    const errorId = `${id}-error`;
    const isInvalid = Boolean(errorMessage);

    const currentLength = typeof value === 'string'
      ? value.length
      : typeof defaultValue === 'string'
      ? defaultValue.length
      : 0;

    return (
      <div className="w-full space-y-1.5 font-sans text-start">
        {label && (
          <div className="flex items-center justify-between">
            <label
              htmlFor={id}
              className="block text-xs sm:text-sm font-semibold text-rafiqi-text-primary dark:text-rafiqi-text-dark-primary"
            >
              {label}
              {required && (
                <span className="text-rafiqi-error-text-light dark:text-rafiqi-error-text-dark ms-1" aria-hidden="true">
                  *
                </span>
              )}
            </label>
            {showCount && maxLength && (
              <span className="text-xs text-rafiqi-text-muted dark:text-rafiqi-text-dark-secondary">
                {currentLength}/{maxLength}
              </span>
            )}
          </div>
        )}

        <textarea
          ref={ref}
          id={id}
          rows={rows}
          maxLength={maxLength}
          value={value}
          defaultValue={defaultValue}
          disabled={disabled}
          required={required}
          aria-invalid={isInvalid}
          aria-describedby={
            isInvalid ? errorId : helperText ? helperId : undefined
          }
          className={cn(
            'w-full px-4 py-3 text-sm rounded-[16px] transition-all duration-150',
            'bg-rafiqi-surface-light dark:bg-rafiqi-surface-dark',
            'text-rafiqi-text-primary dark:text-rafiqi-text-dark-primary',
            'placeholder:text-rafiqi-text-muted dark:placeholder:text-rafiqi-text-dark-secondary/60',
            'border resize-y min-h-[96px]',
            isInvalid
              ? 'border-rafiqi-error-text-light dark:border-rafiqi-error-text-dark focus:ring-rafiqi-error-text-light dark:focus:ring-rafiqi-error-text-dark'
              : 'border-rafiqi-border-light dark:border-rafiqi-border-dark hover:border-rafiqi-primary/50 dark:hover:border-rafiqi-primary/50 focus:border-rafiqi-primary dark:focus:border-rafiqi-primary',
            'outline-none focus-visible:ring-2 focus-visible:ring-[#C9A227] focus:ring-2 focus:ring-rafiqi-focus focus:ring-offset-2 focus:ring-offset-rafiqi-surface-light dark:focus:ring-offset-rafiqi-bg-dark',
            'disabled:opacity-50 disabled:cursor-not-allowed disabled:bg-[#F4F1EA] dark:disabled:bg-[#0C0C0F]',
            className
          )}
          {...props}
        />

        {isInvalid && (
          <div id={errorId} className="flex items-center gap-1.5 text-xs text-rafiqi-error-text-light dark:text-rafiqi-error-text-dark font-medium" role="alert">
            <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>{errorMessage}</span>
          </div>
        )}

        {!isInvalid && helperText && (
          <p id={helperId} className="text-xs text-rafiqi-text-secondary dark:text-rafiqi-text-dark-secondary">
            {helperText}
          </p>
        )}
      </div>
    );
  }
);

Textarea.displayName = 'Textarea';
export default Textarea;
