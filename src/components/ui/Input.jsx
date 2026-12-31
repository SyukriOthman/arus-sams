import { useId } from "react";

export default function Input({
  id,
  label,
  icon: Icon,
  rightElement,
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
      <div className="relative">
        {Icon && (
          <Icon className="w-5 h-5 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
        )}
        <input
          id={controlId}
          className={`w-full ${Icon ? "pl-11" : "px-4"} ${
            rightElement ? "pr-11" : "pr-4"
          } py-2.5 bg-white border ${error ? "border-red-500" : "border-slate-300"} rounded-md text-slate-900 text-sm sm:text-[15px] placeholder:text-slate-400 focus-visible:ring-2 focus-visible:ring-teal-600/30 focus-visible:border-teal-600 outline-none transition-colors disabled:bg-slate-100 disabled:text-slate-500 disabled:cursor-not-allowed ${className}`}
          aria-invalid={Boolean(error)}
          {...props}
        />
        {rightElement && (
          <div className="absolute right-3 top-1/2 -translate-y-1/2 flex items-center">
            {rightElement}
          </div>
        )}
      </div>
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