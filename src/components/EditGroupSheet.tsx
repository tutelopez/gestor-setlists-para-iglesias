import { Trash2 } from 'lucide-react';
import { useState } from 'react';
import type { WorshipGroup } from '../types';
import { DeleteGroupSheet } from './DeleteGroupSheet';
import { Sheet } from './Sheet';
import { BusyButton } from './Busy';

/** Sheet to change the name and description of a group, or to delete it. */
export function EditGroupSheet({
  group,
  onSave,
  canDelete,
  onClose,
}: {
  group: WorshipGroup;
  onSave: (name: string, description: string) => Promise<boolean>;
  /** The only group there is can't be deleted. */
  canDelete: boolean;
  onClose: () => void;
}) {
  const [name, setName] = useState(group.name);
  const [description, setDescription] = useState(group.description || '');
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);

  if (deleting) return <DeleteGroupSheet group={group} onClose={onClose} />;

  return (
    <Sheet title="Editar grupo" onClose={onClose} isForm>
      <form
        className="stack-sm"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!name.trim()) return;
          setSaving(true);
          const saved = await onSave(name, description);
          setSaving(false);
          if (saved) onClose();
        }}
      >
        <div className="field">
          <label htmlFor="edit-grp-name">Nombre del grupo</label>
          <input
            id="edit-grp-name"
            type="text"
            required
            maxLength={100}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </div>
        <div className="field">
          <label htmlFor="edit-grp-desc">Descripción</label>
          <input
            id="edit-grp-desc"
            type="text"
            maxLength={200}
            placeholder="Ej. Reuniones de sábados"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
        </div>
        <BusyButton
          type="submit"
          className="btn btn-primary btn-block"
          disabled={!name.trim()}
          busy={saving}
          busyLabel="Guardando..."
        >
          Guardar
        </BusyButton>
      </form>
      {canDelete && (
        <button
          type="button"
          className="btn btn-danger btn-block"
          disabled={saving}
          onClick={() => setDeleting(true)}
        >
          <Trash2 size={16} /> Eliminar grupo...
        </button>
      )}
    </Sheet>
  );
}
