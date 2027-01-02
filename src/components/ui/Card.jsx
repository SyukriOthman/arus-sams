export default function Card({ children, className = "", accentBar = false }) {
  return (
    <div
      className={`bg-white rounded-lg border border-slate-200 shadow-xs overflow-hidden ${className}`}
    >
      {accentBar && <div className="glass-accent-bar w-full" />}
      {children}
    </div>
  );
}