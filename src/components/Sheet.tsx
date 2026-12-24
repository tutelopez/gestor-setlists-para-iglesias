import { X, type LucideIcon } from 'lucide-react';
import { useEffect, useId, useRef, type ReactNode } from 'react';

interface SheetProps {
  title: string;
  onClose: () => void;
  /** A tap outside doesn't close a form, so that nothing typed is lost. */
  isForm?: boolean;
  children: ReactNode;
}

/** Sheet that is open for as long as it is rendered. */
export function Sheet({ title, onClose, isForm = false, children }: SheetProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    // Opening it focuses the close button. `autoFocus` runs earlier, with the sheet still hidden
    dialog?.querySelector<HTMLElement>('[data-autofocus]')?.focus();
    return () => dialog?.close();
  }, []);

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onCancel={(e) => {
        if (e.target !== ref.current) return; // A file picker inside was cancelled
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (!isForm && e.target === ref.current) onClose();
      }}
    >
      <div className="sheet-handle" />
      <div className="stack-sm">
        <div className="row-between" style={{ flexWrap: 'nowrap' }}>
          <h2 id={titleId}>{title}</h2>
          <button type="button" className="icon-circle-btn" aria-label="Cerrar" onClick={onClose}>
            <X size={22} />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}

export interface SheetAction {
  icon: LucideIcon;
  title: string;
  detail?: string;
  danger?: boolean;
  /** An external link instead of an action. */
  href?: string;
  run?: () => unknown;
}

/** Sheet with a list of actions; it closes itself when one is chosen. */
export function ActionSheet({
  title,
  actions,
  onClose,
}: {
  title: string;
  actions: SheetAction[];
  onClose: () => void;
}) {
  return (
    <Sheet title={title} onClose={onClose}>
      <div>
        {actions.map(({ icon: Icon, title: label, detail, danger, href, run }) => {
          const content = (
            <>
              <span className="row-icon">
                <Icon size={20} />
              </span>
              <span className="list-row-main">
                <span className="list-row-title" style={danger ? { color: 'inherit' } : undefined}>
                  {label}
                </span>
                {detail && (
                  <span className="list-row-sub" style={{ display: 'block' }}>
                    {detail}
                  </span>
                )}
              </span>
            </>
          );
          const style = { paddingInline: 0, color: danger ? 'var(--danger)' : undefined };
          return href ? (
            <a
              key={label}
              href={href}
              target="_blank"
              rel="noreferrer"
              className="list-row"
              style={style}
              onClick={onClose}
            >
              {content}
            </a>
          ) : (
            <button
              key={label}
              type="button"
              className="list-row"
              style={style}
              onClick={() => {
                onClose();
                void run?.();
              }}
            >
              {content}
            </button>
          );
        })}
      </div>
    </Sheet>
  );
}
