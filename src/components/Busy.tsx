import { useState, type ButtonHTMLAttributes, type ReactNode } from 'react';

/** Turns while something loads. Its style is in index.html, so the opening screen has it too. */
export function Spinner({ size = 18 }: { size?: number }) {
  return <span className="spinner" style={{ width: size, height: size }} aria-hidden="true" />;
}

/** Takes the place of a screen whose data has not arrived yet. */
export function LoadingPanel({ children }: { children: ReactNode }) {
  return (
    <div className="loading-panel" role="status">
      <Spinner size={36} />
      <span className="muted">{children}</span>
    </div>
  );
}

/** `run` waits for an action; meanwhile `busy` is true. */
export function useBusy(): [boolean, <T>(action: () => Promise<T>) => Promise<T>] {
  const [busy, setBusy] = useState(false);
  const run = async <T,>(action: () => Promise<T>): Promise<T> => {
    setBusy(true);
    try {
      return await action();
    } finally {
      setBusy(false);
    }
  };
  return [busy, run];
}

interface BusyButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'onClick'> {
  /** The spinner takes its place. */
  icon?: ReactNode;
  /** For a form, which waits on its own; a click that returns a promise needs nothing. */
  busy?: boolean;
  busyLabel?: string;
  onClick?: () => unknown;
}

/** A button that shows a spinner, and can't be pressed again, until its action ends. */
export function BusyButton({
  icon,
  busy = false,
  busyLabel,
  onClick,
  disabled,
  children,
  type = 'button',
  ...rest
}: BusyButtonProps) {
  const [clicked, run] = useBusy();
  const waiting = busy || clicked;
  return (
    <button
      {...rest}
      type={type}
      disabled={disabled || waiting}
      aria-busy={waiting}
      onClick={
        onClick &&
        (() => {
          const result = onClick();
          if (result instanceof Promise) void run(() => result);
        })
      }
    >
      {waiting ? <Spinner /> : icon}
      {waiting && busyLabel ? busyLabel : children}
    </button>
  );
}
