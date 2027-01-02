export default function Button({
  children,
  onClick,
  variant = "primary",
  size = "md",
  className = "",
  type = "button",
  disabled = false,
  ...props
}) {
  const baseStyle =
    "rounded-md font-semibold transition-colors duration-150 disabled:opacity-50 disabled:cursor-not-allowed inline-flex justify-center items-center gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600 focus-visible:ring-offset-1";

  const sizes = {
    sm: "px-3 py-1.5 text-xs",
    md: "px-5 py-2.5 text-sm sm:text-[15px]",
    lg: "px-6 py-3 text-base",
  };

  const variants = {
    primary:
      "bg-teal-700 hover:bg-teal-800 active:bg-teal-900 text-white border border-teal-700 shadow-xs focus-visible:ring-teal-600",
    secondary:
      "bg-white hover:bg-slate-50 active:bg-slate-100 text-slate-700 border border-slate-300 shadow-xs hover:border-slate-400 focus-visible:ring-teal-600",
    danger:
      "bg-red-600 hover:bg-red-700 active:bg-red-800 text-white border border-red-600 shadow-xs focus-visible:ring-red-600",
    ghost:
      "bg-transparent hover:bg-slate-100 text-slate-600 hover:text-slate-900 focus-visible:ring-teal-600",
    cancel:
      "bg-white border border-red-300 text-red-700 hover:bg-red-50 hover:border-red-400 focus-visible:ring-red-600",
  };

  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled}
      className={`${baseStyle} ${sizes[size] || sizes.md} ${variants[variant] || variants.primary} ${className}`}
      {...props}
    >
      {children}
    </button>
  );
}