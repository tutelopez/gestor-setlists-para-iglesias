import React, { useState } from 'react';
import { Download, FileUp, Upload } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { analyzeSong } from '../lib/chords';
import type { SongTempo } from '../types';

export function ToolsView() {
  const { importSongsBatch, exportBackupJSON, importBackupJSON, showToast } = useApp();
  const [bulkText, setBulkText] = useState('');
  const [defaultTempo, setDefaultTempo] = useState<SongTempo>('lenta');

  const handleBulkImport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bulkText.trim()) return;

    // Split multiple songs by `---` separator
    const blocks = bulkText
      .split(/\n---+\n/)
      .map((b) => b.trim())
      .filter(Boolean);

    const parsed = blocks.map((block) => {
      const lines = block.split('\n');
      const header = lines[0] || 'Sin título';
      const [rawTitle, rawArtist] = header.split(' - ');
      const body = lines.slice(1).join('\n').trim();
      const analysis = analyzeSong(body);
      return {
        title: (rawTitle || 'Sin título').trim(),
        artist: (rawArtist || 'Desconocido').trim(),
        originalKey: analysis.estimatedKey || 'C',
        tempo: defaultTempo,
        lyricsChords: body,
      };
    });

    await importSongsBatch(parsed);
    setBulkText('');
  };

  const handleDownloadBackup = () => {
    const json = exportBackupJSON();
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `respaldo-ipc-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Respaldo JSON descargado');
  };

  const handleRestoreFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      await importBackupJSON(text);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Error al importar respaldo', 'err');
    } finally {
      e.target.value = '';
    }
  };

  return (
    <div className="stack">
      <h2>Importar Letras y Respaldo</h2>

      <section className="card stack">
        <div>
          <h3>
            <Upload size={18} style={{ verticalAlign: 'middle', marginRight: 6 }} />
            Importar canciones en bloque
          </h3>
          <p className="muted" style={{ margin: '4px 0 0', fontSize: '0.88rem' }}>
            Pega una o varias canciones separadas por <code>---</code>. La primera línea debe ser{' '}
            <code>Título - Artista</code>; el analizador detectará la tonalidad automáticamente.
          </p>
        </div>

        <form onSubmit={handleBulkImport} className="stack">
          <div className="field" style={{ maxWidth: 260 }}>
            <label htmlFor="imp-tempo">Ritmo por defecto</label>
            <select
              id="imp-tempo"
              value={defaultTempo}
              onChange={(e) => setDefaultTempo(e.target.value as SongTempo)}
            >
              <option value="lenta">Lenta</option>
              <option value="rapida">Rápida</option>
            </select>
          </div>

          <div className="field">
            <label htmlFor="imp-text">Texto de canciones</label>
            <textarea
              id="imp-text"
              className="mono-input"
              rows={10}
              placeholder={`Tu Fidelidad - Marcos Witt\nD             Bm\nTu fidelidad es grande...\n---\nReckless Love - Cory Asbury\nG        D          Em    C\nAntes de hablar cantabas sobre mí...`}
              value={bulkText}
              onChange={(e) => setBulkText(e.target.value)}
            />
          </div>

          <button type="submit" className="btn btn-primary" style={{ alignSelf: 'flex-start' }}>
            <Upload size={16} /> Importar y analizar canciones
          </button>
        </form>
      </section>

      <section className="card stack">
        <div>
          <h3>Respaldo del repertorio (JSON)</h3>
          <p className="muted" style={{ margin: '4px 0 0', fontSize: '0.88rem' }}>
            Descarga una copia completa de tus canciones, grupos, cronogramas y propuestas, o restaura un respaldo anterior.
          </p>
        </div>

        <div className="row-wrap">
          <button type="button" className="btn btn-primary" onClick={handleDownloadBackup}>
            <Download size={16} /> Descargar respaldo JSON
          </button>

          <label className="btn" style={{ cursor: 'pointer' }}>
            <FileUp size={16} /> Restaurar desde JSON
            <input
              type="file"
              accept="application/json"
              onChange={handleRestoreFile}
              style={{ display: 'none' }}
            />
          </label>
        </div>
      </section>
    </div>
  );
}
