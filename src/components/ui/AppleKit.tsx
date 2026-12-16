import React, { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertCircle, CheckCircle2, Info, AlertTriangle, X, ChevronLeft, ChevronRight } from 'lucide-react';
import type { ToastItem } from '../../types/domain.ts';

export class ErrorBoundary extends Component<
  { children: ReactNode },
  { hasError: boolean; message: string }
> {
  constructor(props: { children: ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error) {
    return { hasError: true, message: error.message || 'An unexpected error occurred.' };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Application ErrorBoundary caught error:', error, info);
  }

  render() {
    if (this.state.hasError) {
      let friendlyMessage = this.state.message;
      try {
        const parsed = JSON.parse(this.state.message) as { error?: string; operationType?: string; path?: string };
        if (parsed.error) {
          friendlyMessage = `${parsed.operationType?.toUpperCase() || 'Operation'} failed on ${parsed.path || 'workspace'}: ${parsed.error}`;
        }
      } catch {
        // plain error string
      }

      return (
        <div className="min-h-screen bg-[#F5F6F8] dark:bg-[#0B0D14] flex items-center justify-center p-6">
          <div className="max-w-lg w-full bg-white dark:bg-[#131620] border border-[#E8EAF0] dark:border-[#232838] squircle-lg p-7">
            <div className="flex items-start gap-3">
              <AlertCircle className="w-5 h-5 text-[#DC5B61] shrink-0 mt-0.5" />
              <div>
                <h2 className="font-display text-lg font-semibold text-[#171923] dark:text-[#F1F3F9]">
                  Unable to complete request
                </h2>
                <p className="mt-2 text-sm text-[#737784] dark:text-[#949BAE] leading-relaxed">
                  {friendlyMessage}
                </p>
                <button
                  type="button"
                  onClick={() => this.setState({ hasError: false, message: '' })}
                  className="mt-5 px-4 py-2 text-sm font-medium bg-[#303F85] text-white squircle-sm hover:bg-[#26336E] transition-colors"
                >
                  Return to Workspace
                </button>
              </div>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

export function SquircleCard({
  children,
  className = '',
  padding = 'p-6',
}: {
  children: ReactNode;
  className?: string;
  padding?: string;
}) {
  return (
    <div
      className={`bg-white dark:bg-[#131620] border border-[#E8EAF0] dark:border-[#232838] squircle-lg ${padding} ${className}`}
    >
      {children}
    </div>
  );
}

export function AppleButton({
  children,
  variant = 'primary',
  size = 'md',
  type = 'button',
  disabled = false,
  onClick,
  className = '',
  title,
}: {
  children: ReactNode;
  variant?: 'primary' | 'secondary' | 'danger' | 'ghost';
  size?: 'sm' | 'md';
  type?: 'button' | 'submit';
  disabled?: boolean;
  onClick?: (e: React.MouseEvent<HTMLButtonElement>) => void;
  className?: string;
  title?: string;
}) {
  const base =
    'inline-flex items-center justify-center gap-2 font-medium whitespace-nowrap shrink-0 squircle-sm transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#303F85]/40 active:scale-[0.985] disabled:opacity-45 disabled:pointer-events-none';
  const sizeCls = size === 'sm' ? 'px-3 py-1.5 text-xs min-h-[34px]' : 'px-4 py-2 text-sm min-h-[40px]';
  const variantCls = {
    primary:
      'bg-[#303F85] text-white hover:bg-[#26336E] dark:bg-[#4E61C2] dark:hover:bg-[#3F51B0]',
    secondary:
      'bg-white dark:bg-[#191D2B] text-[#171923] dark:text-[#F1F3F9] border border-[#E8EAF0] dark:border-[#2A3042] hover:bg-[#F5F6F8] dark:hover:bg-[#202638]',
    danger:
      'bg-[#DC5B61]/10 text-[#B4232A] dark:text-[#F28B90] border border-[#DC5B61]/25 hover:bg-[#DC5B61]/15',
    ghost:
      'text-[#737784] dark:text-[#949BAE] hover:text-[#171923] dark:hover:text-[#F1F3F9] hover:bg-[#F5F6F8] dark:hover:bg-[#191D2B]',
  }[variant];

  return (
    <button
      type={type}
      disabled={disabled}
      onClick={onClick}
      title={title}
      className={`${base} ${sizeCls} ${variantCls} ${className}`}
    >
      {children}
    </button>
  );
}

export function AppleInput({
  label,
  hint,
  error,
  className = '',
  ...props
}: React.InputHTMLAttributes<HTMLInputElement> & {
  label?: string;
  hint?: string;
  error?: string;
}) {
  return (
    <label className={`block ${className}`}>
      {label && (
        <div className="flex items-center justify-between mb-1.5 gap-2">
          <span className="text-xs font-medium text-[#171923] dark:text-[#E2E6F0]">{label}</span>
          {hint && <span className="text-[11px] text-[#737784] dark:text-[#949BAE]">{hint}</span>}
        </div>
      )}
      <input
        {...props}
        className="w-full min-h-[40px] px-3.5 py-2 text-sm bg-[#F9FAFC] dark:bg-[#191D2B] text-[#171923] dark:text-[#F1F3F9] placeholder-[#9AA0AE] border border-[#E8EAF0] dark:border-[#2A3042] squircle-sm focus:outline-none focus:bg-white dark:focus:bg-[#131620] focus:border-[#303F85] dark:focus:border-[#6475B9] transition-colors"
      />
      {error && <p className="mt-1 text-xs text-[#DC5B61]">{error}</p>}
    </label>
  );
}

export function AppleSelect({
  label,
  options,
  className = '',
  ...props
}: React.SelectHTMLAttributes<HTMLSelectElement> & {
  label?: string;
  options: { value: string; label: string }[];
}) {
  return (
    <label className={`block ${className}`}>
      {label && (
        <span className="block mb-1.5 text-xs font-medium text-[#171923] dark:text-[#E2E6F0]">
          {label}
        </span>
      )}
      <select
        {...props}
        className="w-full min-h-[40px] px-3 py-2 text-sm bg-[#F9FAFC] dark:bg-[#191D2B] text-[#171923] dark:text-[#F1F3F9] border border-[#E8EAF0] dark:border-[#2A3042] squircle-sm focus:outline-none focus:border-[#303F85] dark:focus:border-[#6475B9] transition-colors"
      >
        {options.map((opt) => (
          <option key={opt.value} value={opt.value}>
            {opt.label}
          </option>
        ))}
      </select>
    </label>
  );
}

export function AppleSwitch({
  checked,
  onChange,
  label,
  description,
  disabled = false,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
  description?: string;
  disabled?: boolean;
}) {
  return (
    <div className="flex items-center justify-between gap-4 py-2">
      <div>
        <div className="text-sm font-medium text-[#171923] dark:text-[#F1F3F9]">{label}</div>
        {description && (
          <div className="text-xs text-[#737784] dark:text-[#949BAE] mt-0.5">{description}</div>
        )}
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#303F85]/40 disabled:opacity-50 ${
          checked ? 'bg-[#22A06B]' : 'bg-[#D6D9E2] dark:bg-[#2E3448]'
        }`}
      >
        <span
          className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white transition-transform duration-150 ${
            checked ? 'translate-x-5' : 'translate-x-0'
          }`}
        />
      </button>
    </div>
  );
}

export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
}: {
  options: { value: T; label: string; count?: number }[];
  value: T;
  onChange: (next: T) => void;
}) {
  return (
    <div className="inline-flex items-center gap-1 p-1 bg-[#EFF1F5] dark:bg-[#191D2B] border border-[#E8EAF0] dark:border-[#232838] squircle-sm overflow-x-auto max-w-full">
      {options.map((opt) => {
        const active = opt.value === value;
        return (
          <button
            key={opt.value}
            type="button"
            onClick={() => onChange(opt.value)}
            className={`px-3 py-1.5 text-xs font-medium rounded-lg whitespace-nowrap shrink-0 transition-all duration-150 ${
              active
                ? 'bg-white dark:bg-[#272D40] text-[#171923] dark:text-[#F1F3F9] border border-[#E8EAF0] dark:border-[#343C54]'
                : 'text-[#737784] dark:text-[#949BAE] hover:text-[#171923] dark:hover:text-[#F1F3F9]'
            }`}
          >
            <span>{opt.label}</span>
            {typeof opt.count === 'number' && (
              <span className="ml-1.5 font-mono-tabular text-[11px] opacity-70">{opt.count}</span>
            )}
          </button>
        );
      })}
    </div>
  );
}

export function StatusText({
  tone,
  label,
}: {
  tone: 'success' | 'warning' | 'danger' | 'info' | 'neutral';
  label: string;
}) {
  const color = {
    success: 'text-[#18794E] dark:text-[#4ADE80]',
    warning: 'text-[#B26A00] dark:text-[#FBBF24]',
    danger: 'text-[#B4232A] dark:text-[#F87171]',
    info: 'text-[#303F85] dark:text-[#7E8FE0]',
    neutral: 'text-[#737784] dark:text-[#949BAE]',
  }[tone];

  return (
    <span className={`inline-flex items-center text-xs font-medium whitespace-nowrap ${color}`}>
      {label}
    </span>
  );
}

export function KpiCard({
  label,
  value,
  subtext,
  tone = 'neutral',
}: {
  label: string;
  value: string;
  subtext: string;
  tone?: 'success' | 'warning' | 'danger' | 'info' | 'neutral';
}) {
  const accent = {
    success: 'text-[#18794E] dark:text-[#4ADE80]',
    warning: 'text-[#B26A00] dark:text-[#FBBF24]',
    danger: 'text-[#B4232A] dark:text-[#F87171]',
    info: 'text-[#303F85] dark:text-[#7E8FE0]',
    neutral: 'text-[#737784] dark:text-[#949BAE]',
  }[tone];

  return (
    <SquircleCard padding="p-5">
      <div className="text-xs font-medium text-[#737784] dark:text-[#949BAE]">{label}</div>
      <div className="mt-2 font-display text-2xl font-semibold tracking-tight text-[#171923] dark:text-[#F1F3F9] tabular-nums">
        {value}
      </div>
      <div className={`mt-1.5 text-xs font-medium ${accent}`}>{subtext}</div>
    </SquircleCard>
  );
}

export interface TableColumn<T> {
  key: string;
  header: string;
  align?: 'left' | 'right';
  render: (row: T) => ReactNode;
}

export function DataTable<T>({
  columns,
  rows,
  keyExtractor,
  emptyTitle,
  emptyDescription,
  emptyAction,
  loading = false,
  pageSize = 10,
}: {
  columns: TableColumn<T>[];
  rows: T[];
  keyExtractor: (row: T) => string;
  emptyTitle: string;
  emptyDescription: string;
  emptyAction?: ReactNode;
  loading?: boolean;
  pageSize?: number;
}) {
  const [page, setPage] = React.useState(1);
  const totalPages = Math.max(1, Math.ceil(rows.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pagedRows = rows.slice((safePage - 1) * pageSize, safePage * pageSize);

  React.useEffect(() => {
    setPage(1);
  }, [rows.length]);

  if (loading) {
    return (
      <div className="space-y-2 py-2">
        {Array.from({ length: 5 }).map((_, i) => (
          <div
            key={i}
            className="h-10 w-full rounded-lg bg-[#F1F3F7] dark:bg-[#191D2B] animate-pulse"
          />
        ))}
      </div>
    );
  }

  if (rows.length === 0) {
    return (
      <div className="py-12 px-4 text-center">
        <div className="text-sm font-medium text-[#171923] dark:text-[#F1F3F9]">{emptyTitle}</div>
        <p className="mt-1 text-xs text-[#737784] dark:text-[#949BAE] max-w-md mx-auto">
          {emptyDescription}
        </p>
        {emptyAction && <div className="mt-4 flex justify-center">{emptyAction}</div>}
      </div>
    );
  }

  return (
    <div>
      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-left">
          <thead>
            <tr className="border-b border-[#E8EAF0] dark:border-[#232838]">
              {columns.map((col) => (
                <th
                  key={col.key}
                  className={`py-2.5 px-3 text-xs font-medium text-[#737784] dark:text-[#949BAE] whitespace-nowrap ${
                    col.align === 'right' ? 'text-right' : 'text-left'
                  }`}
                >
                  {col.header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-[#F0F2F6] dark:divide-[#1D2232]">
            {pagedRows.map((row) => (
              <tr
                key={keyExtractor(row)}
                className="hover:bg-[#F9FAFC] dark:hover:bg-[#181C29] transition-colors"
              >
                {columns.map((col) => (
                  <td
                    key={col.key}
                    className={`py-2.5 px-3 text-sm text-[#171923] dark:text-[#E9ECF4] ${
                      col.align === 'right' ? 'text-right tabular-nums' : 'text-left'
                    }`}
                  >
                    {col.render(row)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {totalPages > 1 && (
        <div className="flex items-center justify-between pt-4 mt-2 border-t border-[#E8EAF0] dark:border-[#232838] text-xs text-[#737784] dark:text-[#949BAE]">
          <span className="tabular-nums">
            Showing {(safePage - 1) * pageSize + 1}–{Math.min(safePage * pageSize, rows.length)} of{' '}
            {rows.length}
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={safePage <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="p-1.5 rounded-lg border border-[#E8EAF0] dark:border-[#2A3042] disabled:opacity-40 hover:bg-[#F5F6F8] dark:hover:bg-[#191D2B]"
              aria-label="Previous page"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>
            <span className="px-2 tabular-nums">
              {safePage} / {totalPages}
            </span>
            <button
              type="button"
              disabled={safePage >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="p-1.5 rounded-lg border border-[#E8EAF0] dark:border-[#2A3042] disabled:opacity-40 hover:bg-[#F5F6F8] dark:hover:bg-[#191D2B]"
              aria-label="Next page"
            >
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export function AppleModal({
  open,
  onClose,
  title,
  subtitle,
  children,
  maxWidth = 'max-w-xl',
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  children: ReactNode;
  maxWidth?: string;
}) {
  React.useEffect(() => {
    if (!open) return;
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#171923]/35 dark:bg-black/60 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
    >
      <div
        className={`w-full ${maxWidth} bg-white dark:bg-[#131620] border border-[#E8EAF0] dark:border-[#232838] squircle-lg overflow-hidden max-h-[90vh] flex flex-col`}
      >
        <div className="flex items-start justify-between gap-4 px-6 py-4 border-b border-[#E8EAF0] dark:border-[#232838]">
          <div>
            <h3 className="font-display text-base font-semibold text-[#171923] dark:text-[#F1F3F9]">
              {title}
            </h3>
            {subtitle && (
              <p className="text-xs text-[#737784] dark:text-[#949BAE] mt-0.5">{subtitle}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-[#737784] hover:text-[#171923] dark:hover:text-[#F1F3F9] hover:bg-[#F5F6F8] dark:hover:bg-[#191D2B]"
            aria-label="Close modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-6 overflow-y-auto">{children}</div>
      </div>
    </div>
  );
}

export function ToastBannerHost({
  toasts,
  onDismiss,
}: {
  toasts: ToastItem[];
  onDismiss: (id: string) => void;
}) {
  if (toasts.length === 0) return null;

  return (
    <div className="fixed bottom-5 right-5 z-50 flex flex-col gap-2.5 max-w-sm w-full pointer-events-none">
      {toasts.map((t) => {
        const icon = {
          success: <CheckCircle2 className="w-4 h-4 text-[#22A06B] shrink-0" />,
          warning: <AlertTriangle className="w-4 h-4 text-[#E6A23C] shrink-0" />,
          danger: <AlertCircle className="w-4 h-4 text-[#DC5B61] shrink-0" />,
          info: <Info className="w-4 h-4 text-[#5085D8] shrink-0" />,
        }[t.variant];

        return (
          <div
            key={t.id}
            className="pointer-events-auto flex items-start gap-3 bg-white dark:bg-[#131620] border border-[#E8EAF0] dark:border-[#2A3042] squircle-md px-4 py-3"
          >
            <div className="mt-0.5">{icon}</div>
            <div className="flex-1 min-w-0">
              <div className="text-xs font-semibold text-[#171923] dark:text-[#F1F3F9]">
                {t.title}
              </div>
              <div className="text-xs text-[#737784] dark:text-[#949BAE] mt-0.5">{t.message}</div>
            </div>
            <button
              type="button"
              onClick={() => onDismiss(t.id)}
              className="text-[#737784] hover:text-[#171923] dark:hover:text-[#F1F3F9] p-0.5"
              aria-label="Dismiss notification"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
