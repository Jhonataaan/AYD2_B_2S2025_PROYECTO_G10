import type { ReactNode } from 'react';

type SubmitButtonProps = {
  children: ReactNode;
  disabled: boolean;
  icon: ReactNode;
};

export function SubmitButton({ children, disabled, icon }: SubmitButtonProps) {
  return (
    <button
      type="submit"
      disabled={disabled}
      className="mt-2 flex w-full items-center justify-center gap-2 rounded-xl bg-slate-600 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-slate-700 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-60"
    >
      {children}
      <span aria-hidden="true">{icon}</span>
    </button>
  );
}
