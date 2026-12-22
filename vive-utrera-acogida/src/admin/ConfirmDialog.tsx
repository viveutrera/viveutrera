import { useEffect, useId, useRef, type ReactNode } from 'react';

interface Props {
  title: string;
  children: ReactNode;
  confirmLabel: string;
  pending: boolean;
  error?: string;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmDialog({ title, children, confirmLabel, pending, error, onConfirm, onCancel }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  const titleId = useId();
  const descriptionId = useId();

  useEffect(() => {
    const element = dialog.current!;
    const opener = document.activeElement;
    if (typeof element.showModal === 'function') element.showModal();
    else element.setAttribute('open', '');
    cancel.current?.focus();
    return () => {
      if (element.open && typeof element.close === 'function') element.close();
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus();
    };
  }, []);

  return (
    <dialog className="admin-dialog" ref={dialog} aria-modal="true" aria-labelledby={titleId}
      aria-describedby={descriptionId} onCancel={(event) => {
        event.preventDefault();
        if (!pending) onCancel();
      }}>
      <h2 id={titleId}>{title}</h2>
      <p id={descriptionId}>{children}</p>
      {error && <p role="alert">{error}</p>}
      <div className="admin-actions">
        <button ref={cancel} className="button" type="button" disabled={pending} onClick={onCancel}>Cancelar</button>
        <button className="button admin-danger" type="button" disabled={pending} onClick={onConfirm}>
          {pending ? 'Eliminando…' : confirmLabel}
        </button>
      </div>
    </dialog>
  );
}
