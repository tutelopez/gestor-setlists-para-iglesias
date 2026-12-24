import { useState } from 'react';
import type { WorshipGroup } from '../types';
import { BusyButton } from './Busy';
import { Sheet } from './Sheet';

/** Someone who is already in the app opened a group's invitation link. */
export function InviteSheet({
  group,
  onJoin,
  onClose,
}: {
  group: WorshipGroup;
  onJoin: () => Promise<boolean>;
  onClose: () => void;
}) {
  const [saving, setSaving] = useState(false);
  return (
    <Sheet title={`Te invitaron a ${group.name}`} onClose={onClose}>
      <p className="muted" style={{ margin: 0 }}>
        Si te sumas, recibirás los avisos de este grupo y su líder te verá en el equipo. Sigues en
        los grupos que ya tienes.
      </p>
      <BusyButton
        className="btn btn-primary btn-block"
        busy={saving}
        busyLabel="Sumándote..."
        onClick={async () => {
          setSaving(true);
          const saved = await onJoin();
          setSaving(false);
          if (saved) onClose();
        }}
      >
        Sumarme al grupo
      </BusyButton>
      <button type="button" className="btn btn-tinted btn-block" disabled={saving} onClick={onClose}>
        Ahora no
      </button>
    </Sheet>
  );
}
