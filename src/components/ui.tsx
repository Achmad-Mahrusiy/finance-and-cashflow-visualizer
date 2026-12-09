import type { ReactNode } from "react";

const base =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-lg px-4 text-sm font-semibold transition disabled:opacity-50";

export const btn = {
  primary: `${base} bg-brand text-on-brand hover:brightness-110 active:brightness-90`,
  secondary: `${base} border border-line bg-surface text-fg hover:bg-sunken active:bg-line`,
  ghost: `${base} text-muted hover:bg-sunken hover:text-fg active:bg-line`,
  danger: `${base} text-danger hover:bg-danger-soft active:brightness-95`,
};

export const inputClass =
  "min-h-11 w-full rounded-lg border border-line bg-surface px-3 text-sm text-fg placeholder:text-muted disabled:opacity-60";

export const labelClass = "mb-1.5 block text-sm font-medium text-fg";

export function Card({
  id,
  title,
  description,
  action,
  children,
  className = "",
}: {
  id?: string;
  title: ReactNode;
  description?: ReactNode;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  const headingId = id ? `${id}-judul` : undefined;
  return (
    <section
      id={id}
      aria-labelledby={headingId}
      className={`scroll-mt-6 rounded-xl border border-line bg-surface p-4 sm:p-5 ${className}`}
    >
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 id={headingId} className="text-base font-semibold text-fg">
            {title}
          </h2>
          {description && <p className="mt-0.5 text-sm text-muted">{description}</p>}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

const tones = {
  info: "bg-brand-soft text-brand-ink",
  error: "bg-danger-soft text-danger",
  success: "bg-success-soft text-success",
  warn: "bg-warn-soft text-warn",
};

export function Notice({ tone, children }: { tone: keyof typeof tones; children: ReactNode }) {
  return (
    <div role={tone === "error" ? "alert" : "status"} className={`rounded-lg px-3 py-2.5 text-sm ${tones[tone]}`}>
      {children}
    </div>
  );
}
