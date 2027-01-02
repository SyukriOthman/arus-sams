import { useId } from "react";

export default function Textarea({
  id,
  label,
  hint,
  error,
  className = "",
  ...props
}) {
  const generatedId = useId();
  const controlId = id || generatedId;

  return (
    <div className="w-full">
      {label && (
        <label
          htmlFor={controlId}
          className="text-xs font-bold text-slate-600 uppercase tracking-wider block mb-1.5"
        >
          {label}
        </label>
      )}
      <textarea
        id={controlId}
        className={`w-full px-4 py-2.5 bg-white border ${error ? "border-red-500" : "border-slate-300"} rounded-md text-slate-900 text-sm sm:text-[15px] placeholder:text-slate-400 focus-visible:ring-2 focus-visible:ring-teal-600/30 focus-visible:border-teal-600 outline-none transition-colors disabled:bg-slate-100 disabled:text-slate-500 disabled:cursor-not-allowed ${className}`}
        aria-invalid={Boolean(error)}
        {...props}
      />
      {(error || hint) && (
        <p
          className={`mt-1.5 text-xs ${error ? "font-semibold text-red-600" : "text-slate-500"}`}
        >
          {error || hint}
        </p>
      )}
    </div>
  );
}