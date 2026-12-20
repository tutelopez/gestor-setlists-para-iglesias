import React, { useState } from 'react';
import { Check, ExternalLink, Lightbulb, Plus, ThumbsUp, Trash2, X } from 'lucide-react';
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
  };

  return (
    <div className="stack">
      <div className="row-between">
        <h2>Propuestas de Canciones</h2>
        <span className="pill pill-accent" style={{ textTransform: 'capitalize' }}>
          Próximo servicio: {formatSpanishDate(nextSundayISO)}
        </span>
      </div>

      {/* Proposal Form — available to ALL musicians & admins */}
      <section className="card stack">
        <div>
          <h3>
            <Lightbulb size={18} style={{ verticalAlign: 'middle', marginRight: 6 }} />
            Proponer una canción para el próximo domingo
          </h3>
          <p className="muted" style={{ margin: '4px 0 0', fontSize: '0.88rem' }}>
            Todos los integrantes del grupo verán tu propuesta. Solo el administrador puede aceptarla para sumarla automáticamente a la setlist del domingo.
          </p>
        </div>

        <div className="row-wrap">
          <button
            type="button"
            className={`btn btn-sm ${sourceMode === 'existing' ? 'btn-primary' : ''}`}
            onClick={() => setSourceMode('existing')}
          >
            Elegir del repertorio
          </button>
          <button
            type="button"
            className={`btn btn-sm ${sourceMode === 'new' ? 'btn-primary' : ''}`}
            onClick={() => setSourceMode('new')}
          >
            Proponer canción nueva
          </button>
        </div>

        <form onSubmit={handleSubmit} className="stack">
          {sourceMode === 'existing' ? (
            <div className="grid-2">
              <div className="field">
                <label htmlFor="prop-song">Canción del repertorio</label>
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
                      {s.title} — {s.artist} ({s.originalKey})
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label htmlFor="prop-key-ex">Tonalidad sugerida</label>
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
                  <label htmlFor="prop-title">Título de la canción *</label>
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
                  <label htmlFor="prop-artist">Artista / Ministerio</label>
                  <input
                    id="prop-artist"
                    type="text"
                    placeholder="Ej. Bethel / En Espíritu y En Verdad"
                    value={artist}
                    onChange={(e) => setArtist(e.target.value)}
                  />
                </div>
              </div>
              <div className="grid-3">
                <div className="field">
                  <label htmlFor="prop-key">Tonalidad sugerida</label>
                  <select id="prop-key" value={suggestedKey} onChange={(e) => setSuggestedKey(e.target.value)}>
                    {MUSICAL_KEYS.map((k) => (
                      <option key={k} value={k}>
                        {k}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="field">
                  <label htmlFor="prop-tempo">Ritmo</label>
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
                  <label htmlFor="prop-yt">Link de YouTube (opcional)</label>
                  <input
                    id="prop-yt"
                    type="url"
                    placeholder="https://youtube.com/..."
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
              placeholder="Ej. Ideal para el momento de adoración o cierre"
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
          </div>

          <button type="submit" className="btn btn-primary" style={{ alignSelf: 'flex-start' }}>
            <Plus size={16} /> Enviar propuesta
          </button>
        </form>
      </section>

      {/* Shared List of Proposals (Visible to ALL musicians) */}
      <section className="stack" style={{ gap: 10 }}>
        <h3>Todas las propuestas del grupo ({groupProposals.length})</h3>

        {groupProposals.length === 0 ? (
          <div className="card" style={{ textAlign: 'center', padding: 24 }}>
            <p className="muted" style={{ margin: 0 }}>
              Aún no hay propuestas para el próximo servicio. ¡Sé el primero en proponer una!
            </p>
          </div>
        ) : (
          groupProposals.map((p) => (
            <div key={p.id} className="card stack" style={{ gap: 10 }}>
              <div className="row-between">
                <div>
                  <strong style={{ fontSize: '1.05rem' }}>{p.title}</strong>{' '}
                  <span className="muted">· {p.artist}</span>
                  <div className="muted" style={{ fontSize: '0.84rem', marginTop: 2 }}>
                    Propuesta por <strong>{p.proposedByName}</strong> · Para el{' '}
                    <span style={{ textTransform: 'capitalize' }}>{formatSpanishDate(p.targetServiceDate)}</span>
                  </div>
                </div>
                <div className="row-wrap">
                  <span className="pill pill-accent">Tono {p.suggestedKey}</span>
                  <span className="pill">{p.tempo === 'rapida' ? 'Rápida' : 'Lenta'}</span>
                  <span
                    className={`pill ${
                      p.status === 'approved'
                        ? 'pill-ok'
                        : p.status === 'rejected'
                          ? 'pill-danger'
                          : 'pill-warn'
                    }`}
                  >
                    {p.status === 'approved'
                      ? 'Aceptada · En Setlist'
                      : p.status === 'rejected'
                        ? 'Rechazada'
                        : 'Pendiente'}
                  </span>
                </div>
              </div>

              {p.note && <p style={{ margin: 0, fontSize: '0.92rem' }}>“{p.note}”</p>}

              <div className="row-between">
                <div className="row-wrap">
                  {p.status === 'pending' && (
                    <button
                      type="button"
                      className={`btn btn-sm ${
                        p.votes?.includes(currentUser?.uid || '') ? 'btn-primary' : 'btn-soft'
                      }`}
                      onClick={() => toggleProposalVote(p.id)}
                    >
                      <ThumbsUp size={14} /> Apoyar ({p.votes?.length || 0})
                    </button>
                  )}
                  {p.youtubeUrl && (
                    <a href={p.youtubeUrl} target="_blank" rel="noreferrer" className="btn btn-sm">
                      <ExternalLink size={14} /> Escuchar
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
                        <Check size={15} /> Aceptar y agregar al domingo
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm btn-danger"
                        onClick={() => rejectProposal(p.id)}
                      >
                        <X size={15} /> Rechazar
                      </button>
                    </>
                  )}
                  {(isAdmin || (p.proposedByUid === currentUser?.uid && p.status === 'pending')) && (
                    <button
                      type="button"
                      className="btn btn-sm btn-icon"
                      title="Eliminar propuesta"
                      onClick={() => deleteProposal(p.id)}
                    >
                      <Trash2 size={14} />
                    </button>
                  )}
                </div>
              </div>
            </div>
          ))
        )}
      </section>
    </div>
  );
}
