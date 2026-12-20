import React, { useRef, useState } from 'react';
import { Check, ChevronUp, ExternalLink, Plus, Trash2, X } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { formatSpanishDate } from '../lib/dates';
import { MUSICAL_KEYS, type SongTempo } from '../types';

export function ProposalsView() {
  const {
    currentUser,
    activeGroupId,
    nextSundayISO,
    songs,
    proposals,
    createProposal,
    toggleProposalVote,
    approveProposal,
    rejectProposal,
    deleteProposal,
  } = useApp();

  const isAdmin = currentUser?.role === 'admin' || currentUser?.role === 'superadmin';
  const sheetRef = useRef<HTMLDialogElement>(null);

  const [sourceMode, setSourceMode] = useState<'existing' | 'new'>('existing');
  const [selectedSongId, setSelectedSongId] = useState<string>(songs[0]?.id || '');
  const [title, setTitle] = useState('');
  const [artist, setArtist] = useState('');
  const [suggestedKey, setSuggestedKey] = useState('G');
  const [tempo, setTempo] = useState<SongTempo>('lenta');
  const [youtubeUrl, setYoutubeUrl] = useState('');
  const [note, setNote] = useState('');

  const groupProposals = proposals
    .filter((p) => !activeGroupId || p.groupId === activeGroupId)
    .sort((a, b) => {
      if (a.status === 'pending' && b.status !== 'pending') return -1;
      if (a.status !== 'pending' && b.status === 'pending') return 1;
      return (b.votes?.length || 0) - (a.votes?.length || 0);
    });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (sourceMode === 'existing') {
      const s = songs.find((item) => item.id === selectedSongId);
      if (!s) return;
      await createProposal({
        songId: s.id,
        title: s.title,
        artist: s.artist,
        suggestedKey: suggestedKey || s.originalKey,
        tempo: s.tempo,
        youtubeUrl: s.youtubeUrl,
        note,
        targetServiceDate: nextSundayISO,
      });
    } else {
      if (!title.trim()) return;
      await createProposal({
        title,
        artist: artist || 'Desconocido',
        suggestedKey,
        tempo,
        youtubeUrl,
        note,
        targetServiceDate: nextSundayISO,
      });
    }
    setTitle('');
    setArtist('');
    setYoutubeUrl('');
    setNote('');
    sheetRef.current?.close();
  };

  return (
    <div className="stack">
      <div className="stack-sm" style={{ gap: 4 }}>
        <h1>Propuestas</h1>
        <p className="muted" style={{ margin: 0, fontSize: '0.88rem' }}>
          Para el <span style={{ textTransform: 'capitalize' }}>{formatSpanishDate(nextSundayISO)}</span> ·
          Ordenadas por apoyo del equipo
        </p>
      </div>

      {groupProposals.length === 0 ? (
        <div className="surface-panel stack-sm" style={{ textAlign: 'center', padding: 28 }}>
          <p className="muted" style={{ margin: 0 }}>
            Aún no hay propuestas para el próximo domingo.
          </p>
          <button
            type="button"
            className="btn btn-primary"
            style={{ alignSelf: 'center' }}
            onClick={() => sheetRef.current?.showModal()}
          >
            <Plus size={16} /> Proponer canción
          </button>
        </div>
      ) : (
        <div className="stack-sm">
          {groupProposals.map((p) => {
            const voted = Boolean(p.votes?.includes(currentUser?.uid || ''));
            const voteCount = p.votes?.length || 0;
            return (
              <article key={p.id} className="surface-panel stack-sm">
                <div className="row-between" style={{ alignItems: 'flex-start', flexWrap: 'nowrap' }}>
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div className="row-wrap" style={{ gap: 6 }}>
                      <strong style={{ fontSize: '1rem' }}>{p.title}</strong>
                      <span className="key-badge">{p.suggestedKey}</span>
                    </div>
                    <div className="muted" style={{ fontSize: '0.82rem', marginTop: 2 }}>
                      {p.artist} · {p.tempo === 'rapida' ? 'Rápida' : 'Lenta'} · por{' '}
                      <strong>{p.proposedByName}</strong>
                    </div>
                  </div>

                  {p.status === 'pending' ? (
                    <button
                      type="button"
                      className={`btn btn-sm ${voted ? 'btn-primary' : 'btn-tinted'}`}
                      onClick={() => toggleProposalVote(p.id)}
                      aria-label="Apoyar propuesta"
                    >
                      <ChevronUp size={15} strokeWidth={2.4} />
                      <span>{voteCount}</span>
                    </button>
                  ) : (
                    <span
                      className={`pill ${
                        p.status === 'approved' ? 'pill-ok' : 'pill-danger'
                      }`}
                    >
                      {p.status === 'approved' ? 'En setlist' : 'Descartada'}
                    </span>
                  )}
                </div>

                {p.note && (
                  <p className="muted" style={{ margin: 0, fontSize: '0.88rem' }}>
                    “{p.note}”
                  </p>
                )}

                <div className="row-between">
                  <div className="row-wrap">
                    {p.youtubeUrl && (
                      <a
                        href={p.youtubeUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="btn btn-sm btn-tinted"
                      >
                        <ExternalLink size={13} /> Escuchar
                      </a>
                    )}
                  </div>

                  <div className="row-wrap">
                    {isAdmin && p.status === 'pending' && (
                      <>
                        <button
                          type="button"
                          className="btn btn-sm btn-ok"
                          onClick={() => approveProposal(p.id)}
                        >
                          <Check size={14} /> Aceptar al domingo
                        </button>
                        <button
                          type="button"
                          className="btn btn-sm btn-tinted"
                          onClick={() => rejectProposal(p.id)}
                        >
                          <X size={14} /> Descartar
                        </button>
                      </>
                    )}
                    {(isAdmin ||
                      (p.proposedByUid === currentUser?.uid && p.status === 'pending')) && (
                      <button
                        type="button"
                        className="btn btn-sm btn-icon btn-danger"
                        title="Eliminar propuesta"
                        aria-label="Eliminar propuesta"
                        onClick={() => deleteProposal(p.id)}
                      >
                        <Trash2 size={14} />
                      </button>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Contextual FAB for both Musicians and Leaders */}
      <button
        type="button"
        className="fab no-print"
        onClick={() => sheetRef.current?.showModal()}
        aria-label="Proponer canción"
      >
        <Plus size={18} strokeWidth={2.2} />
        <span>Proponer</span>
      </button>

      {/* Bottom Sheet: Proponer Canción */}
      <dialog ref={sheetRef} aria-labelledby="prop-sheet-title">
        <div className="sheet-handle" />
        <form onSubmit={handleSubmit} className="stack">
          <div className="row-between">
            <h2 id="prop-sheet-title">Proponer canción</h2>
            <button
              type="button"
              className="btn btn-sm btn-icon btn-tinted"
              aria-label="Cerrar"
              onClick={() => sheetRef.current?.close()}
            >
              <X size={16} />
            </button>
          </div>

          <div className="segmented">
            <button
              type="button"
              className={`segmented-btn ${sourceMode === 'existing' ? 'active' : ''}`}
              onClick={() => setSourceMode('existing')}
            >
              Del repertorio
            </button>
            <button
              type="button"
              className={`segmented-btn ${sourceMode === 'new' ? 'active' : ''}`}
              onClick={() => setSourceMode('new')}
            >
              Canción nueva
            </button>
          </div>

          {sourceMode === 'existing' && songs.length > 0 ? (
            <div className="grid-2">
              <div className="field">
                <label htmlFor="prop-song">Canción</label>
                <select
                  id="prop-song"
                  value={selectedSongId}
                  onChange={(e) => {
                    setSelectedSongId(e.target.value);
                    const found = songs.find((s) => s.id === e.target.value);
                    if (found) setSuggestedKey(found.originalKey);
                  }}
                >
                  {songs.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.title} — {s.artist}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label htmlFor="prop-key-ex">Tono sugerido</label>
                <select
                  id="prop-key-ex"
                  value={suggestedKey}
                  onChange={(e) => setSuggestedKey(e.target.value)}
                >
                  {MUSICAL_KEYS.map((k) => (
                    <option key={k} value={k}>
                      {k}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          ) : (
            <>
              <div className="grid-2">
                <div className="field">
                  <label htmlFor="prop-title">Título</label>
                  <input
                    id="prop-title"
                    type="text"
                    required
                    placeholder="Ej. La Bondad de Dios"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                  />
                </div>
                <div className="field">
                  <label htmlFor="prop-artist">Artista</label>
                  <input
                    id="prop-artist"
                    type="text"
                    placeholder="Ej. Bethel Music"
                    value={artist}
                    onChange={(e) => setArtist(e.target.value)}
                  />
                </div>
              </div>
              <div className="grid-3">
                <div className="field">
                  <label htmlFor="prop-key">Tono</label>
                  <select
                    id="prop-key"
                    value={suggestedKey}
                    onChange={(e) => setSuggestedKey(e.target.value)}
                  >
                    {MUSICAL_KEYS.map((k) => (
                      <option key={k} value={k}>
                        {k}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="field">
                  <label htmlFor="prop-tempo">Sección</label>
                  <select
                    id="prop-tempo"
                    value={tempo}
                    onChange={(e) => setTempo(e.target.value as SongTempo)}
                  >
                    <option value="lenta">Lenta</option>
                    <option value="rapida">Rápida</option>
                  </select>
                </div>
                <div className="field">
                  <label htmlFor="prop-yt">YouTube</label>
                  <input
                    id="prop-yt"
                    type="url"
                    placeholder="https://..."
                    value={youtubeUrl}
                    onChange={(e) => setYoutubeUrl(e.target.value)}
                  />
                </div>
              </div>
            </>
          )}

          <div className="field">
            <label htmlFor="prop-note">Nota para el equipo (opcional)</label>
            <input
              id="prop-note"
              type="text"
              placeholder="Ej. Ideal para cierre de adoración"
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
          </div>

          <button type="submit" className="btn btn-primary btn-block">
            Enviar propuesta
          </button>
        </form>
      </dialog>
    </div>
  );
}
