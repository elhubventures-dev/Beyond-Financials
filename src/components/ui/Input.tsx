import React, { useId } from 'react';

interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  error?: string;
  helperText?: string;
  id?: string;
  required?: boolean;
  leftAdornment?: React.ReactNode;
  rightAdornment?: React.ReactNode;
}

export const Input: React.FC<InputProps> = ({
  label,
  error,
  helperText,
  id,
  required = false,
  leftAdornment,
  rightAdornment,
  className = '',
  ...props
}) => {
  const generatedId = useId();
  const inputId = id || generatedId;

  return (
    <div className="flex flex-col gap-1.5 w-full text-left">
      {label && (
        <label
          htmlFor={inputId}
          className="text-xs sm:text-sm font-semibold text-slate-800 dark:text-slate-200 flex items-center justify-between"
        >
          <span>
            {label}
            {required && <span className="text-amber-600 dark:text-amber-400 ml-1 font-bold">*</span>}
          </span>
        </label>
      )}
      <div className="relative flex items-center">
        {leftAdornment && (
          <span className="absolute left-3.5 text-slate-400 dark:text-slate-500 pointer-events-none flex items-center">
            {leftAdornment}
          </span>
        )}
        <input
          id={inputId}
          required={required}
          aria-invalid={Boolean(error)}
          aria-describedby={error ? `${inputId}-error` : helperText ? `${inputId}-helper` : undefined}
          className={`w-full min-h-[44px] py-2.5 text-sm bg-white dark:bg-[#091224] text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 border rounded-xl transition-colors focus:outline-none focus:ring-2 focus:ring-offset-1 dark:focus:ring-offset-[#0C172B] disabled:opacity-60 disabled:cursor-not-allowed ${
            leftAdornment ? 'pl-10' : 'px-3.5'
          } ${rightAdornment ? 'pr-10' : 'pr-3.5'} ${
            error
              ? 'border-rose-500 focus:border-rose-500 focus:ring-rose-500/40'
              : 'border-slate-300 dark:border-slate-700 focus:border-[#0046AD] dark:focus:border-blue-400 focus:ring-[#0046AD]/30'
          } ${className}`}
          {...props}
        />
        {rightAdornment && (
          <span className="absolute right-3 flex items-center text-slate-400 dark:text-slate-500">
            {rightAdornment}
          </span>
        )}
      </div>
      {error && (
        <p id={`${inputId}-error`} role="alert" className="text-xs text-rose-600 dark:text-rose-400 font-medium">
          {error}
        </p>
      )}
      {!error && helperText && (
        <p id={`${inputId}-helper`} className="text-xs text-slate-500 dark:text-slate-400">
          {helperText}
        </p>
      )}
    </div>
  );
};
