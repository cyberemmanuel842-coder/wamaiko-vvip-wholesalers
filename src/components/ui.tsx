'use client';

import clsx from 'clsx';
import type { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode } from 'react';
import { kes } from '@/lib/format';

type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'mpesa' | 'danger';

export function Button({
  variant = 'primary',
  loading,
  className,
  children,
  disabled,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: ButtonVariant; loading?: boolean }) {
  return (
    <button
      disabled={disabled || loading}
      className={clsx(
        'inline-flex items-center justify-center gap-2 rounded-xl px-4 py-3 text-sm font-semibold transition active:scale-[.98] disabled:cursor-not-allowed disabled:opacity-50',
        variant === 'primary' && 'bg-brand-900 text-white hover:bg-brand-800',
        variant === 'secondary' && 'border border-brand-200 bg-white text-brand-900 hover:border-brand-400',
        variant === 'ghost' && 'text-brand-700 hover:bg-brand-50',
        variant === 'mpesa' && 'bg-mpesa-500 text-white hover:bg-mpesa-600',
        variant === 'danger' && 'bg-red-600 text-white hover:bg-red-700',
        className,
      )}
      {...rest}
    >
      {loading && <Spinner className="h-4 w-4" />}
      {children}
    </button>
  );
}

export function Spinner({ className }: { className?: string }) {
  return (
    <svg className={clsx('animate-spin', className ?? 'h-5 w-5')} viewBox="0 0 24 24" fill="none" aria-hidden>
      <circle cx="12" cy="12" r="10" stroke="currentColor" strokeOpacity=".25" strokeWidth="3" />
      <path d="M22 12a10 10 0 0 0-10-10" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
}

export function Field({
  label,
  hint,
  error,
  className,
  ...rest
}: InputHTMLAttributes<HTMLInputElement> & { label: string; hint?: string; error?: string | null }) {
  return (
    <label className={clsx('block', className)}>
      <span className="mb-1 block text-sm font-medium text-brand-800">{label}</span>
      <input
        className={clsx(
          'w-full rounded-xl border bg-white px-3 py-2.5 text-[15px] outline-none transition focus:border-brand-500 focus:ring-2 focus:ring-brand-100',
          error ? 'border-red-400' : 'border-brand-200',
        )}
        {...rest}
      />
      {error ? (
        <span className="mt-1 block text-xs text-red-600">{error}</span>
      ) : hint ? (
        <span className="mt-1 block text-xs text-brand-500">{hint}</span>
      ) : null}
    </label>
  );
}

export function Price({ value, compareAt, className }: { value: number; compareAt?: number | null; className?: string }) {
  return (
    <span className={clsx('inline-flex items-baseline gap-2', className)}>
      <span className="font-semibold text-brand-900">{kes(value)}</span>
      {compareAt && compareAt > value ? <span className="text-xs text-brand-400 line-through">{kes(compareAt)}</span> : null}
    </span>
  );
}

export function EmptyState({ icon, title, body, action }: { icon?: ReactNode; title: string; body?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center px-6 py-16 text-center">
      {icon && <div className="mb-4 rounded-full bg-brand-50 p-4 text-brand-500">{icon}</div>}
      <h2 className="text-lg font-semibold text-brand-900">{title}</h2>
      {body && <p className="mt-1 max-w-sm text-sm text-brand-500">{body}</p>}
      {action && <div className="mt-6">{action}</div>}
    </div>
  );
}

export function PageLoader() {
  return (
    <div className="flex justify-center py-24 text-brand-400">
      <Spinner className="h-7 w-7" />
    </div>
  );
}

export function Sheet({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: ReactNode }) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 md:items-center" onClick={onClose} role="dialog" aria-modal aria-label={title}>
      <div
        className="max-h-[88vh] w-full animate-fade-in overflow-y-auto rounded-t-3xl bg-white p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] md:max-w-lg md:rounded-3xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mx-auto mb-4 h-1 w-10 rounded-full bg-brand-200 md:hidden" />
        <h2 className="mb-4 text-lg font-semibold">{title}</h2>
        {children}
      </div>
    </div>
  );
}
