import React, { useId, useRef, useState } from 'react';
import { Copy, MessageCircle, X } from 'lucide-react';
import { useApp } from '../context/AppContext';
import {
  buildWhatsAppConfirmMessage,
  buildWhatsAppPendingMessage,
  buildWhatsAppRehearsalMessage,
  buildWhatsAppSetlistMessage,
  copyTextToClipboard,
  openWhatsAppWithMessage,
  pendingCrew,
} from '../lib/whatsapp';
import { isForNextRehearsal } from '../lib/rehearsal';
import type { ServicePlan } from '../types';

interface WhatsAppShareProps {
  service?: ServicePlan; // Without it, only the rehearsal reminder is offered
  label?: string;
  className?: string;
  children?: React.ReactNode; // Replaces the icon and text, e.g. icon only; label stays as its name
}

interface ShareOption {
  id: 'setlist' | 'pending' | 'rehearsal' | 'confirm';
  label: string;
  build: () => string;
}

/** Button that prepares a message for the team's WhatsApp group; the person reviews and sends it. */
export function WhatsAppShare({
  service,
  label = 'WhatsApp',
  className = 'btn btn-sm btn-ok',
  children,
}: WhatsAppShareProps) {
  const {
    currentUser,
    activeGroup,
    activeGroupId,
    songs,
    rehearsalConfig,
    nextRehearsal,
    rehearsalSongs,
    showToast,
  } = useApp();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [selected, setSelected] = useState<ShareOption['id'] | null>(null);
  const [text, setText] = useState('');

  const isAdmin = currentUser?.role === 'admin' || currentUser?.role === 'superadmin';
  const groupName = activeGroup?.name;

  const options: ShareOption[] = [];
  if (service && service.items.length > 0) {
    options.push({
      id: 'setlist',
      label: 'Setlist',
      build: () => buildWhatsAppSetlistMessage(service, songs, groupName),
    });
  }
  // A service without updatedAt is a suggested date nobody saved yet: there is nothing to confirm
  if (service?.updatedAt) {
    const pendingCount = pendingCrew(service).length;
    if (isAdmin && pendingCount > 0) {
      options.push({
        id: 'pending',
        label: `Faltan confirmar (${pendingCount})`,
        build: () => buildWhatsAppPendingMessage(service, groupName),
      });
    }
    options.push({
      id: 'confirm',
      label: 'Pedir confirmación',
      build: () => buildWhatsAppConfirmMessage(service, groupName),
    });
  }
  options.push({
    id: 'rehearsal',
    label: 'Ensayo',
    build: () =>
      buildWhatsAppRehearsalMessage(
        nextRehearsal.date,
        nextRehearsal.time,
        rehearsalSongs.filter(
          (s) =>
            (!activeGroupId || s.groupId === activeGroupId) && isForNextRehearsal(s, nextRehearsal)
        ),
        groupName,
        rehearsalConfig.notes
      ),
  });

  const choose = (option: ShareOption) => {
    setSelected(option.id);
    setText(option.build());
  };

  return (
    <>
      <button
        type="button"
        className={className}
        aria-label={children ? label : undefined}
        onClick={() => {
          choose(options[0]);
          dialogRef.current?.showModal();
        }}
      >
        {children || (
          <>
            <MessageCircle size={15} /> {label}
          </>
        )}
      </button>

      <dialog ref={dialogRef} aria-labelledby={titleId} className="no-print">
        <div className="sheet-handle" />
        <div className="stack">
          <div className="row-between" style={{ flexWrap: 'nowrap' }}>
            <h2 id={titleId}>Mensaje para el grupo</h2>
            <button
              type="button"
              className="btn btn-icon btn-tinted"
              aria-label="Cerrar"
              onClick={() => dialogRef.current?.close()}
            >
              <X size={18} />
            </button>
          </div>

          {options.length > 1 && (
            <div
              role="group"
              aria-label="Tipo de mensaje"
              style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}
            >
              {options.map((option) => (
                <button
                  key={option.id}
                  type="button"
                  aria-pressed={selected === option.id}
                  className={`btn ${selected === option.id ? 'btn-primary' : 'btn-tinted'}`}
                  onClick={() => choose(option)}
                >
                  {option.label}
                </button>
              ))}
            </div>
          )}

          <textarea
            aria-label="Mensaje, puedes editarlo antes de enviarlo"
            value={text}
            onChange={(e) => setText(e.target.value)}
            style={{ height: '30dvh', fontSize: '1rem', lineHeight: 1.5 }}
          />

          <div className="row-wrap" style={{ flexWrap: 'nowrap' }}>
            <button
              type="button"
              className="btn btn-primary"
              style={{ flex: 1 }}
              disabled={!text.trim()}
              onClick={() => {
                openWhatsAppWithMessage(text);
                dialogRef.current?.close();
              }}
            >
              <MessageCircle size={18} /> Enviar al grupo
            </button>
            <button
              type="button"
              className="btn btn-tinted"
              disabled={!text.trim()}
              onClick={async () => {
                const ok = await copyTextToClipboard(text);
                showToast(ok ? 'Mensaje copiado' : 'No se pudo copiar', ok ? 'ok' : 'err');
                if (ok) dialogRef.current?.close();
              }}
            >
              <Copy size={16} /> Copiar
            </button>
          </div>
        </div>
      </dialog>
    </>
  );
}
