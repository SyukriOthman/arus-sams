export default function PageHeader({
  title,
  subtitle,
  badge,
  eyebrow,
  actions,
  tabs,
  children,
  className = "",
}) {
  const subBarContent = tabs ?? children;

  return (
    <header
      className={`bg-white border border-slate-200 rounded-lg shadow-xs mb-6 overflow-hidden ${className}`}
    >
      <div className="px-5 py-4 sm:px-6 sm:py-5 flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          {eyebrow && (
            <p className="text-xs font-bold uppercase tracking-wider text-teal-700 mb-1">
              {eyebrow}
            </p>
          )}
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="font-display text-xl md:text-2xl font-bold text-slate-900 tracking-tight">
              {title}
            </h1>
            {badge}
          </div>
          {subtitle && (
            <p className="text-sm text-slate-600 mt-1 leading-relaxed">
              {subtitle}
            </p>
          )}
        </div>

        {actions && (
          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            {actions}
          </div>
        )}
      </div>

      {subBarContent && (
        <div className="px-5 py-3 sm:px-6 border-t border-slate-200 bg-slate-50/50">
          {subBarContent}
        </div>
      )}
    </header>
  );
}
