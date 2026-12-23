/**
 * Beyond Financials - 6-Digit Numeric Passcode Input Component
 *
 * Accessible, masked 6-box passcode entry with auto-advance, backspace navigation,
 * paste support, optional show/hide visibility toggle, and light/dark parity.
 */

import React, { useEffect, useId, useRef, useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';

interface PasscodeInputProps {
  value: string;
  onChange: (value: string) => void;
  onComplete?: (value: string) => void;
  disabled?: boolean;
  autoFocus?: boolean;
  label?: string;
  helperText?: string;
  error?: string | null;
  showVisibilityToggle?: boolean;
  idPrefix?: string;
  centered?: boolean;
}

const PASSCODE_LENGTH = 6;

export const PasscodeInput: React.FC<PasscodeInputProps> = ({
  value,
  onChange,
  onComplete,
  disabled = false,
  autoFocus = false,
  label,
  helperText,
  error,
  showVisibilityToggle = true,
  idPrefix,
  centered = false,
}) => {
  const generatedId = useId();
  const baseId = idPrefix || generatedId;
  const inputRefs = useRef<Array<HTMLInputElement | null>>([]);
  const [showDigits, setShowDigits] = useState(false);
  const lastCompletedRef = useRef<string>('');

  const digits = Array.from({ length: PASSCODE_LENGTH }, (_, idx) => value[idx] || '');

  useEffect(() => {
    if (autoFocus && !disabled) {
      const targetIndex = Math.min(value.length, PASSCODE_LENGTH - 1);
      inputRefs.current[targetIndex]?.focus();
    }
  }, [autoFocus, disabled]);

  useEffect(() => {
    if (value.length < PASSCODE_LENGTH) {
      lastCompletedRef.current = '';
    } else if (
      value.length === PASSCODE_LENGTH &&
      /^\d{6}$/.test(value) &&
      onComplete &&
      lastCompletedRef.current !== value
    ) {
      lastCompletedRef.current = value;
      onComplete(value);
    }
  }, [value, onComplete]);

  const updateValue = (nextDigits: string[], focusIndex?: number) => {
    const joined = nextDigits.join('').replace(/\D/g, '').slice(0, PASSCODE_LENGTH);
    onChange(joined);
    if (focusIndex !== undefined && focusIndex >= 0 && focusIndex < PASSCODE_LENGTH) {
      inputRefs.current[focusIndex]?.focus();
    }
  };

  const handleChange = (index: number, raw: string) => {
    if (disabled) return;
    const numericOnly = raw.replace(/\D/g, '');

    if (!numericOnly) {
      const next = [...digits];
      next[index] = '';
      updateValue(next);
      return;
    }

    // Handle multi-digit paste or fast autofill into a single cell
    if (numericOnly.length > 1) {
      const next = [...digits];
      let cursor = index;
      for (const ch of numericOnly) {
        if (cursor >= PASSCODE_LENGTH) break;
        next[cursor] = ch;
        cursor += 1;
      }
      updateValue(next, Math.min(cursor, PASSCODE_LENGTH - 1));
      return;
    }

    const next = [...digits];
    next[index] = numericOnly[0];
    const nextFocus = index < PASSCODE_LENGTH - 1 ? index + 1 : index;
    updateValue(next, nextFocus);
  };

  const handleKeyDown = (index: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (disabled) return;

    if (e.key === 'Backspace') {
      if (digits[index]) {
        e.preventDefault();
        const next = [...digits];
        next[index] = '';
        updateValue(next, index);
      } else if (index > 0) {
        e.preventDefault();
        const next = [...digits];
        next[index - 1] = '';
        updateValue(next, index - 1);
      }
      return;
    }

    if (e.key === 'ArrowLeft' && index > 0) {
      e.preventDefault();
      inputRefs.current[index - 1]?.focus();
      return;
    }

    if (e.key === 'ArrowRight' && index < PASSCODE_LENGTH - 1) {
      e.preventDefault();
      inputRefs.current[index + 1]?.focus();
    }
  };

  const handlePaste = (index: number, e: React.ClipboardEvent<HTMLInputElement>) => {
    if (disabled) return;
    const pasted = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, PASSCODE_LENGTH);
    if (!pasted) return;
    e.preventDefault();
    const startIdx = pasted.length >= PASSCODE_LENGTH ? 0 : index;
    const next = [...digits];
    let cursor = startIdx;
    for (const ch of pasted) {
      if (cursor >= PASSCODE_LENGTH) break;
      next[cursor] = ch;
      cursor += 1;
    }
    updateValue(next, Math.min(cursor, PASSCODE_LENGTH - 1));
  };

  return (
    <div className="space-y-1.5">
      {(label || showVisibilityToggle) && (
        <div className={`flex items-center ${centered ? 'justify-center gap-3' : 'justify-between'}`}>
          {label && (
            <label
              htmlFor={`${baseId}-digit-0`}
              className="block text-sm font-medium text-slate-700 dark:text-slate-300"
            >
              {label}
            </label>
          )}
          {showVisibilityToggle && (
            <button
              type="button"
              onClick={() => setShowDigits((prev) => !prev)}
              disabled={disabled}
              className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-[#2486DB] dark:text-slate-400 dark:hover:text-[#5EA8E8] transition-colors disabled:opacity-50"
              aria-label={showDigits ? 'Hide passcode digits' : 'Show passcode digits'}
            >
              {showDigits ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
              <span>{showDigits ? 'Hide' : 'Show'}</span>
            </button>
          )}
        </div>
      )}

      <div
        className={`flex items-center gap-2 sm:gap-2.5 ${centered ? 'justify-center' : ''}`}
        role="group"
        aria-label={label || '6-digit passcode'}
      >
        {digits.map((digit, idx) => (
          <input
            key={idx}
            id={`${baseId}-digit-${idx}`}
            ref={(el) => {
              inputRefs.current[idx] = el;
            }}
            type={showDigits ? 'text' : 'password'}
            inputMode="numeric"
            pattern="[0-9]*"
            autoComplete={idx === 0 ? 'one-time-code' : 'off'}
            maxLength={PASSCODE_LENGTH}
            value={digit}
            disabled={disabled}
            onChange={(e) => handleChange(idx, e.target.value)}
            onKeyDown={(e) => handleKeyDown(idx, e)}
            onPaste={(e) => handlePaste(idx, e)}
            onFocus={(e) => e.currentTarget.select()}
            aria-label={`Passcode digit ${idx + 1} of ${PASSCODE_LENGTH}`}
            aria-invalid={Boolean(error)}
            className={`w-10 h-12 sm:w-11 sm:h-12 text-center text-lg font-bold tracking-wider rounded-xl border transition-all outline-none
              ${
                error
                  ? 'border-rose-400 dark:border-rose-500/80 bg-rose-50/40 dark:bg-rose-950/20 text-rose-700 dark:text-rose-200 focus:ring-2 focus:ring-rose-500/25'
                  : digit
                    ? 'border-[#2486DB] dark:border-[#3A95E6] bg-white dark:bg-[#0D1E35] text-slate-900 dark:text-white focus:ring-2 focus:ring-[#2486DB]/25'
                    : 'border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-[#091526] text-slate-900 dark:text-white focus:border-[#2486DB] focus:bg-white dark:focus:bg-[#0D1E35] focus:ring-2 focus:ring-[#2486DB]/25'
              }
              disabled:opacity-50 disabled:cursor-not-allowed`}
          />
        ))}
      </div>

      {error ? (
        <p className={`text-xs text-rose-600 dark:text-rose-400 font-medium ${centered ? 'text-center' : ''}`}>
          {error}
        </p>
      ) : helperText ? (
        <p className={`text-xs text-slate-500 dark:text-slate-400 ${centered ? 'text-center' : ''}`}>
          {helperText}
        </p>
      ) : null}
    </div>
  );
};
