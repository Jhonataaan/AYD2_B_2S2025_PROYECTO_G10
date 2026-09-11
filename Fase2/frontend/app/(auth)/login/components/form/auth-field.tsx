import type { InputHTMLAttributes, ReactNode } from 'react';

type AuthFieldProps = InputHTMLAttributes<HTMLInputElement> & {
  label: string;
  icon?: ReactNode;
};

export function AuthField({ id, label, icon, className = '', ...inputProps }: AuthFieldProps) {
  return (
    <div>
      <label htmlFor={id} className="block text-xs font-semibold text-slate-700">
        {label}
      </label>
      <div className="relative mt-1.5">
        {icon && (
          <span
            className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3.5 text-slate-400"
            aria-hidden="true"
          >
            {icon}
          </span>
        )}
        <input
          id={id}
          className={`w-full rounded-xl border border-slate-200 bg-white py-2.5 text-sm text-slate-800 placeholder:text-slate-400 focus:border-slate-500 focus:outline-none focus:ring-2 focus:ring-slate-500/10 ${icon ? 'pl-10 pr-4' : 'px-3.5'} ${className}`}
          {...inputProps}
        />
      </div>
    </div>
  );
}
