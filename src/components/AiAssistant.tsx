import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  Check,
  ExternalLink,
  Globe,
  ListPlus,
  Mic,
  MicOff,
  Plus,
  RotateCcw,
  Send,
  Sparkles,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import {
  askAiAssistant,
  type AiChatCard,
  type AiChatMessage,
  type GuideTarget,
} from '../lib/aiChat';
import { searchLyrics } from '../lib/songSearch';
import type { OpenSong } from './SongRow';

const QUICK_PROMPTS = [
  '¿Cómo agrego una canción para el ensayo?',
  'Recomiéndame 5 canciones del repertorio',
  'Arma una lista equilibrada para el ensayo',
  'Últimas canciones de Miel San Marcos',
];

interface SpeechRecEvent {
  resultIndex: number;
  results: ArrayLike<{
    isFinal: boolean;
    0: { transcript: string };
  }>;
}

interface SpeechRecInstance {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((ev: SpeechRecEvent) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

type SpeechRecCtor = new () => SpeechRecInstance;

const FAB_POS_KEY = 'ipc_ai_fab_pos_v1';

function getSpeechRecCtor(): SpeechRecCtor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: SpeechRecCtor;
    webkitSpeechRecognition?: SpeechRecCtor;
  };
  return w.SpeechRecognition || w.webkitSpeechRecognition || null;
}

function clampFabPos(x: number, y: number): { x: number; y: number } {
  if (typeof window === 'undefined') return { x, y };
  const maxX = Math.max(12, window.innerWidth - 78);
  const maxY = Math.max(12, window.innerHeight - 64);
  return {
    x: Math.min(Math.max(12, x), maxX),
    y: Math.min(Math.max(12, y), maxY),
  };
}

interface AiAssistantProps {
  onOpenSong: OpenSong;
  onNavigate: (target: GuideTarget) => void;
}

export function AiAssistant({ onOpenSong, onNavigate }: AiAssistantProps) {
  const {
    mode,
    offline,
    currentUser,
    churchSettings,
    activeGroupId,
    songs,
    rehearsalSongs,
    proposeRehearsalSong,
    saveSong,
    showToast,
  } = useApp();

  const isAdmin = currentUser?.role === 'admin' || currentUser?.role === 'superadmin';
  const dialogRef = useRef<HTMLDialogElement>(null);
  const logRef = useRef<HTMLDivElement>(null);
  const recRef = useRef<SpeechRecInstance | null>(null);

  const [messages, setMessages] = useState<AiChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [remainingToday, setRemainingToday] = useState<number | null>(null);
  const [doneActions, setDoneActions] = useState<Record<string, boolean>>({});
  const [busyAction, setBusyAction] = useState<string | null>(null);

  // Voice input & speech synthesis
  const speechSupported = Boolean(getSpeechRecCtor());
  const ttsSupported = typeof window !== 'undefined' && 'speechSynthesis' in window;
  const [listening, setListening] = useState(false);
  const [speakingId, setSpeakingId] = useState<string | null>(null);

  // Draggable floating button position (persisted in localStorage)
  const [fabPos, setFabPos] = useState<{ x: number; y: number } | null>(() => {
    try {
      const raw = localStorage.getItem(FAB_POS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as { x?: number; y?: number };
        if (typeof parsed.x === 'number' && typeof parsed.y === 'number') {
          return clampFabPos(parsed.x, parsed.y);
        }
      }
    } catch {
      // ignore
    }
    return null;
  });
  const [dragging, setDragging] = useState(false);
  const dragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
    moved: boolean;
  } | null>(null);

  useEffect(() => {
    const onResize = () => {
      setFabPos((prev) => (prev ? clampFabPos(prev.x, prev.y) : null));
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  useEffect(() => {
    return () => {
      recRef.current?.stop();
      if (ttsSupported) window.speechSynthesis.cancel();
    };
  }, [ttsSupported]);

  useEffect(() => {
    const el = logRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages, sending]);

  const stopVoice = () => {
    recRef.current?.stop();
    recRef.current = null;
    setListening(false);
  };

  const stopSpeaking = () => {
    if (ttsSupported) window.speechSynthesis.cancel();
    setSpeakingId(null);
  };

  const openChat = () => {
    dialogRef.current?.showModal();
  };

  const closeChat = () => {
    stopVoice();
    stopSpeaking();
    dialogRef.current?.close();
  };

  const toggleSpeak = (msgId: string, text: string) => {
    if (!ttsSupported) return;
    if (speakingId === msgId) {
      stopSpeaking();
      return;
    }
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = 'es-AR';
    const voices = window.speechSynthesis.getVoices();
    const esVoice = voices.find((v) => v.lang.toLowerCase().startsWith('es'));
    if (esVoice) utter.voice = esVoice;
    utter.onend = () => setSpeakingId(null);
    utter.onerror = () => setSpeakingId(null);
    setSpeakingId(msgId);
    window.speechSynthesis.speak(utter);
  };

  const toggleListening = () => {
    if (listening) {
      stopVoice();
      return;
    }
    const Ctor = getSpeechRecCtor();
    if (!Ctor) {
      showToast('Tu navegador no soporta dictado por voz.', 'info');
      return;
    }
    stopSpeaking();
    try {
      const rec = new Ctor();
      rec.lang = 'es-AR';
      rec.interimResults = true;
      rec.continuous = false;
      let latestTranscript = '';

      rec.onresult = (ev) => {
        let combined = '';
        let finalText = '';
        for (let i = 0; i < ev.results.length; i++) {
          const chunk = ev.results[i][0]?.transcript || '';
          combined += chunk;
          if (ev.results[i].isFinal) finalText += chunk;
        }
        latestTranscript = (finalText || combined).trim();
        setInput(latestTranscript);
      };

      rec.onerror = () => {
        setListening(false);
        recRef.current = null;
        showToast('No pude escuchar el micrófono. Revisa el permiso de voz.', 'err');
      };

      rec.onend = () => {
        setListening(false);
        recRef.current = null;
        if (latestTranscript) {
          void sendMessage(latestTranscript);
        }
      };

      recRef.current = rec;
      setListening(true);
      rec.start();
    } catch {
      setListening(false);
      showToast('No se pudo iniciar el micrófono.', 'err');
    }
  };

  const handleFabPointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      origX: rect.left,
      origY: rect.top,
      moved: false,
    };
  };

  const handleFabPointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    const d = dragRef.current;
    if (!d || d.pointerId !== e.pointerId) return;
    const dx = e.clientX - d.startX;
    const dy = e.clientY - d.startY;
    if (!d.moved && Math.hypot(dx, dy) < 6) return;
    d.moved = true;
    setDragging(true);
    setFabPos(clampFabPos(d.origX + dx, d.origY + dy));
  };

  const handleFabPointerUp = (e: React.PointerEvent<HTMLButtonElement>) => {
    const d = dragRef.current;
    if (!d || d.pointerId !== e.pointerId) return;
    const wasDrag = d.moved;
    dragRef.current = null;
    setDragging(false);
    if (wasDrag) {
      const finalPos = clampFabPos(d.origX + (e.clientX - d.startX), d.origY + (e.clientY - d.startY));
      setFabPos(finalPos);
      try {
        localStorage.setItem(FAB_POS_KEY, JSON.stringify(finalPos));
      } catch {
        // ignore
      }
    } else {
      openChat();
    }
  };

  const sendMessage = async (rawText: string) => {
    const text = rawText.trim();
    if (!text || sending) return;
    if (offline && mode === 'firebase') {
      showToast('El asistente necesita conexión a internet.', 'info');
      return;
    }

    const userMsg: AiChatMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      text,
    };
    const nextHistory = [
      ...messages.filter((m) => !m.error).map((m) => ({ role: m.role, text: m.text })),
    ];

    setMessages((prev) => [...prev, userMsg]);
    setInput('');
    setSending(true);

    try {
      const res = await askAiAssistant({
        mode,
        message: text,
        history: nextHistory,
        churchName: churchSettings.churchName,
        songs,
        rehearsalSongs: rehearsalSongs.filter(
          (r) => !activeGroupId || r.groupId === activeGroupId
        ),
      });
      if (typeof res.remainingToday === 'number') {
        setRemainingToday(res.remainingToday);
      }
      setMessages((prev) => [
        ...prev,
        {
          id: `m-${Date.now()}`,
          role: 'model',
          text: res.reply,
          cards: res.cards,
          webUsed: res.webUsed,
        },
      ]);
    } catch (err) {
      const errText = err instanceof Error ? err.message : 'Error al consultar al asistente.';
      setMessages((prev) => [
        ...prev,
        {
          id: `e-${Date.now()}`,
          role: 'model',
          text: errText,
          error: true,
        },
      ]);
    } finally {
      setSending(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void sendMessage(input);
  };

  const markDone = (key: string) => setDoneActions((prev) => ({ ...prev, [key]: true }));

  const handleAddRepoToRehearsal = async (
    actionKey: string,
    card: Extract<AiChatCard, { type: 'repertoire_song' }>
  ) => {
    const s = songs.find((item) => item.id === card.songId);
    if (!s) return;
    setBusyAction(actionKey);
    try {
      await proposeRehearsalSong({
        kind: 'repertoire_practice',
        songId: s.id,
        title: s.title,
        artist: s.artist,
        suggestedKey: card.key || s.originalKey,
        tempo: s.tempo,
        bpm: s.bpm,
        youtubeUrl: s.youtubeUrl,
        lyricsChords: s.lyricsChords,
        note: card.reason,
      });
      markDone(actionKey);
    } finally {
      setBusyAction(null);
    }
  };

  const handleAddNewSongToRehearsal = async (
    actionKey: string,
    card: Extract<AiChatCard, { type: 'new_song' }>
  ) => {
    setBusyAction(actionKey);
    try {
      let lyrics = '';
      try {
        const found = await searchLyrics(`${card.title} ${card.artist}`);
        lyrics = found[0]?.plainLyrics || '';
      } catch {
        // optional lyrics lookup
      }
      await proposeRehearsalSong({
        kind: 'new_song',
        title: card.title,
        artist: card.artist,
        suggestedKey: card.suggestedKey || 'G',
        tempo: card.tempo,
        youtubeUrl: card.youtubeUrl,
        lyricsChords: lyrics,
        note: card.reason,
      });
      markDone(actionKey);
    } finally {
      setBusyAction(null);
    }
  };

  const handleSaveNewSongToRepo = async (
    actionKey: string,
    card: Extract<AiChatCard, { type: 'new_song' }>
  ) => {
    if (!isAdmin) return;
    setBusyAction(actionKey);
    try {
      let lyrics = '';
      try {
        const found = await searchLyrics(`${card.title} ${card.artist}`);
        lyrics = found[0]?.plainLyrics || '';
      } catch {
        // optional lyrics lookup
      }
      await saveSong({
        groupId: activeGroupId || undefined,
        title: card.title,
        artist: card.artist,
        originalKey: card.suggestedKey || 'G',
        tempo: card.tempo,
        youtubeUrl: card.youtubeUrl,
        lyricsChords:
          lyrics || `[Intro]\n${card.suggestedKey || 'G'}\n\n[Verso 1]\n(Pega aquí la letra y acordes)`,
      });
      markDone(actionKey);
    } finally {
      setBusyAction(null);
    }
  };

  const handleAddRehearsalList = async (
    actionKey: string,
    card: Extract<AiChatCard, { type: 'rehearsal_list' }>
  ) => {
    setBusyAction(actionKey);
    try {
      for (const entry of card.songs) {
        const existing = entry.songId ? songs.find((s) => s.id === entry.songId) : undefined;
        if (existing) {
          await proposeRehearsalSong({
            kind: 'repertoire_practice',
            songId: existing.id,
            title: existing.title,
            artist: existing.artist,
            suggestedKey: entry.key || existing.originalKey,
            tempo: existing.tempo,
            bpm: existing.bpm,
            youtubeUrl: existing.youtubeUrl,
            lyricsChords: existing.lyricsChords,
          });
        } else {
          await proposeRehearsalSong({
            kind: 'new_song',
            title: entry.title,
            artist: entry.artist,
            suggestedKey: entry.key || 'G',
            tempo: entry.tempo,
            lyricsChords: '',
          });
        }
      }
      markDone(actionKey);
      showToast(
        isAdmin
          ? `${card.songs.length} canciones agregadas al ensayo`
          : `${card.songs.length} canciones propuestas para el ensayo`
      );
    } finally {
      setBusyAction(null);
    }
  };

  const renderCard = (msgId: string, card: AiChatCard, idx: number) => {
    const keyBase = `${msgId}-${idx}`;

    if (card.type === 'repertoire_song') {
      const repoSong = songs.find((s) => s.id === card.songId);
      const rehKey = `${keyBase}-reh`;
      return (
        <div key={keyBase} className="list-group">
          <div className="list-row" style={{ flexWrap: 'wrap', gap: 8 }}>
            <div className="list-row-main" style={{ minWidth: 160 }}>
              <div className="list-row-title">{card.title}</div>
              <div className="list-row-sub">
                {card.artist} · {card.tempo === 'rapida' ? 'Rápida' : 'Lenta'}
                {card.reason ? ` · ${card.reason}` : ''}
              </div>
            </div>
            <span className="key-badge">{card.key}</span>
            <div className="row-wrap" style={{ width: '100%', gap: 6 }}>
              {repoSong && (
                <button
                  type="button"
                  className="btn btn-sm btn-tinted"
                  onClick={() => {
                    closeChat();
                    onOpenSong(repoSong, card.key, null, true);
                  }}
                >
                  <BookOpen size={14} /> Abrir Atril
                </button>
              )}
              <button
                type="button"
                className={`btn btn-sm ${doneActions[rehKey] ? 'btn-ok' : 'btn-soft'}`}
                disabled={Boolean(doneActions[rehKey]) || busyAction === rehKey}
                onClick={() => void handleAddRepoToRehearsal(rehKey, card)}
              >
                {doneActions[rehKey] ? (
                  <>
                    <Check size={14} /> {isAdmin ? 'En ensayo' : 'Propuesta'}
                  </>
                ) : (
                  <>
                    <Plus size={14} /> {isAdmin ? 'Al ensayo' : 'Proponer ensayo'}
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      );
    }

    if (card.type === 'new_song') {
      const rehKey = `${keyBase}-new-reh`;
      const repoKey = `${keyBase}-new-repo`;
      return (
        <div key={keyBase} className="list-group">
          <div className="list-row" style={{ flexWrap: 'wrap', gap: 8 }}>
            <div className="list-row-main" style={{ minWidth: 160 }}>
              <div className="list-row-title">{card.title}</div>
              <div className="list-row-sub">
                {card.artist} · {card.tempo === 'rapida' ? 'Rápida' : 'Lenta'}
                {card.reason ? ` · ${card.reason}` : ''}
              </div>
            </div>
            <span className="key-badge">{card.suggestedKey}</span>
            <div className="row-wrap" style={{ width: '100%', gap: 6 }}>
              <button
                type="button"
                className={`btn btn-sm ${doneActions[rehKey] ? 'btn-ok' : 'btn-primary'}`}
                disabled={Boolean(doneActions[rehKey]) || busyAction === rehKey}
                onClick={() => void handleAddNewSongToRehearsal(rehKey, card)}
              >
                {doneActions[rehKey] ? (
                  <>
                    <Check size={14} /> {isAdmin ? 'Agregada' : 'Propuesta'}
                  </>
                ) : busyAction === rehKey ? (
                  'Buscando letra…'
                ) : (
                  <>
                    <Plus size={14} /> {isAdmin ? 'Agregar al ensayo' : 'Proponer al ensayo'}
                  </>
                )}
              </button>
              {isAdmin && (
                <button
                  type="button"
                  className={`btn btn-sm ${doneActions[repoKey] ? 'btn-ok' : 'btn-tinted'}`}
                  disabled={Boolean(doneActions[repoKey]) || busyAction === repoKey}
                  onClick={() => void handleSaveNewSongToRepo(repoKey, card)}
                >
                  {doneActions[repoKey] ? (
                    <>
                      <Check size={14} /> En repertorio
                    </>
                  ) : (
                    'Guardar en repertorio'
                  )}
                </button>
              )}
              {card.youtubeUrl && (
                <a
                  href={card.youtubeUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="btn btn-sm btn-tinted"
                >
                  <ExternalLink size={13} /> Escuchar
                </a>
              )}
            </div>
          </div>
        </div>
      );
    }

    if (card.type === 'rehearsal_list') {
      const batchKey = `${keyBase}-batch`;
      return (
        <div key={keyBase} className="list-group">
          <div className="list-row" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 8 }}>
            <div className="row-between">
              <strong style={{ fontSize: '0.9rem' }}>{card.heading}</strong>
              <span className="pill">{card.songs.length} canciones</span>
            </div>
            <div className="stack-sm" style={{ gap: 4 }}>
              {card.songs.map((s, i) => (
                <div
                  key={`${keyBase}-s-${i}`}
                  className="row-between"
                  style={{ fontSize: '0.84rem', gap: 8 }}
                >
                  <span>
                    <strong>{i + 1}.</strong> {s.title}{' '}
                    <span className="muted">· {s.artist}</span>
                  </span>
                  <span className="key-badge">{s.key}</span>
                </div>
              ))}
            </div>
            <button
              type="button"
              className={`btn btn-sm ${doneActions[batchKey] ? 'btn-ok' : 'btn-primary'}`}
              disabled={Boolean(doneActions[batchKey]) || busyAction === batchKey}
              onClick={() => void handleAddRehearsalList(batchKey, card)}
            >
              {doneActions[batchKey] ? (
                <>
                  <Check size={14} /> {isAdmin ? 'Lista cargada al ensayo' : 'Lista propuesta'}
                </>
              ) : busyAction === batchKey ? (
                'Cargando lista…'
              ) : (
                <>
                  <ListPlus size={14} />{' '}
                  {isAdmin ? 'Cargar lista al ensayo' : 'Proponer lista al ensayo'}
                </>
              )}
            </button>
          </div>
        </div>
      );
    }

    if (card.type === 'guide_step') {
      return (
        <div key={keyBase} className="list-group">
          <button
            type="button"
            className="list-row"
            onClick={() => {
              closeChat();
              onNavigate(card.target);
            }}
          >
            <div className="list-row-main">
              <div className="list-row-title">{card.title}</div>
              {card.summary && <div className="list-row-sub">{card.summary}</div>}
            </div>
            <div className="list-row-end">
              <span className="pill pill-accent">
                Ir ahora <ArrowRight size={12} />
              </span>
            </div>
          </button>
        </div>
      );
    }

    return null;
  };

  return (
    <>
      <button
        type="button"
        className={`ai-fab no-print${dragging ? ' dragging' : ''}`}
        style={
          fabPos
            ? { left: fabPos.x, top: fabPos.y, bottom: 'auto', right: 'auto' }
            : undefined
        }
        aria-label="Abrir asistente de IA (puedes arrastrarlo por la pantalla)"
        title="Asistente de IA · Toca para abrir o arrastra para mover"
        onPointerDown={handleFabPointerDown}
        onPointerMove={handleFabPointerMove}
        onPointerUp={handleFabPointerUp}
        onPointerCancel={() => {
          dragRef.current = null;
          setDragging(false);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            openChat();
          }
        }}
      >
        <Sparkles size={18} strokeWidth={2.2} className="ai-fab-icon" />
        <span>IA</span>
      </button>

      <dialog ref={dialogRef} className="ai-sheet" aria-labelledby="ai-chat-title">
        <div className="sheet-handle" />
        <div className="ai-sheet-body">
          <div className="row-between" style={{ paddingBottom: 8 }}>
            <div className="row-wrap" style={{ gap: 8 }}>
              <Sparkles size={18} color="var(--accent-text)" />
              <h2 id="ai-chat-title" style={{ fontSize: '1.15rem' }}>
                Asistente de Alabanza
              </h2>
            </div>
            <div className="row-wrap" style={{ gap: 6 }}>
              {messages.length > 0 && (
                <button
                  type="button"
                  className="btn btn-sm btn-icon btn-tinted"
                  title="Nueva conversación"
                  aria-label="Nueva conversación"
                  onClick={() => {
                    setMessages([]);
                    setDoneActions({});
                  }}
                >
                  <RotateCcw size={15} />
                </button>
              )}
              <button
                type="button"
                className="btn btn-sm btn-icon btn-tinted"
                aria-label="Cerrar asistente"
                onClick={closeChat}
              >
                <X size={16} />
              </button>
            </div>
          </div>

          <div ref={logRef} className="ai-chat-log">
            {messages.length === 0 ? (
              <div className="stack-sm" style={{ padding: '6px 0' }}>
                <p className="muted" style={{ margin: 0, fontSize: '0.88rem' }}>
                  Pregúntame sobre el repertorio ({songs.length} canciones), pídeme buscar lanzamientos en internet, armar listas para ensayo o guías paso a paso de la app.
                </p>
                <div className="stack-sm" style={{ gap: 6, marginTop: 4 }}>
                  {QUICK_PROMPTS.map((q) => (
                    <button
                      key={q}
                      type="button"
                      className="btn btn-sm btn-tinted"
                      style={{ justifyContent: 'flex-start', textAlign: 'left', height: 'auto', padding: '9px 12px' }}
                      onClick={() => void sendMessage(q)}
                    >
                      <Sparkles size={14} color="var(--accent-text)" style={{ flexShrink: 0 }} />
                      <span>{q}</span>
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              messages.map((m) => (
                <div
                  key={m.id}
                  className={m.role === 'user' ? 'ai-msg ai-msg-user' : 'ai-msg ai-msg-model'}
                >
                  <div
                    className={
                      m.role === 'user'
                        ? 'ai-bubble ai-bubble-user'
                        : `ai-bubble ai-bubble-model${m.error ? ' ai-bubble-err' : ''}`
                    }
                  >
                    <div style={{ whiteSpace: 'pre-wrap' }}>{m.text}</div>
                    {m.role === 'model' && !m.error && (m.webUsed || ttsSupported) && (
                      <div
                        className="row-between"
                        style={{ gap: 8, marginTop: 6 }}
                      >
                        {m.webUsed ? (
                          <span className="row-wrap muted" style={{ gap: 4, fontSize: '0.74rem' }}>
                            <Globe size={12} /> Consultado con internet
                          </span>
                        ) : (
                          <span />
                        )}
                        {ttsSupported && (
                          <button
                            type="button"
                            className="btn btn-sm btn-tinted"
                            style={{ minHeight: 28, padding: '2px 8px', fontSize: '0.74rem' }}
                            aria-label={speakingId === m.id ? 'Detener lectura' : 'Escuchar respuesta'}
                            onClick={() => toggleSpeak(m.id, m.text)}
                          >
                            {speakingId === m.id ? (
                              <>
                                <VolumeX size={13} /> Detener
                              </>
                            ) : (
                              <>
                                <Volume2 size={13} /> Escuchar
                              </>
                            )}
                          </button>
                        )}
                      </div>
                    )}
                  </div>

                  {m.cards && m.cards.length > 0 && (
                    <div className="stack-sm" style={{ marginTop: 6, width: '100%' }}>
                      {m.cards.map((c, idx) => renderCard(m.id, c, idx))}
                    </div>
                  )}
                </div>
              ))
            )}

            {sending && (
              <div className="ai-msg ai-msg-model">
                <div className="ai-bubble ai-bubble-model muted">Pensando…</div>
              </div>
            )}
          </div>

          <form onSubmit={handleSubmit} className="ai-input-bar">
            {speechSupported && (
              <button
                type="button"
                className={`btn btn-icon ${listening ? 'btn-danger ai-mic-live' : 'btn-tinted'}`}
                aria-label={listening ? 'Detener dictado por voz' : 'Hablar con la IA'}
                title={listening ? 'Escuchando… toca para detener' : 'Hablar con la IA'}
                disabled={sending}
                onClick={toggleListening}
                style={{ minWidth: 44, minHeight: 44 }}
              >
                {listening ? <MicOff size={18} /> : <Mic size={18} />}
              </button>
            )}
            <input
              type="text"
              placeholder={
                listening
                  ? 'Escuchando tu voz…'
                  : 'Escribe o habla tu consulta…'
              }
              value={input}
              onChange={(e) => setInput(e.target.value)}
              disabled={sending}
              style={{ flex: 1, minHeight: 44 }}
            />
            <button
              type="submit"
              className="btn btn-primary btn-icon"
              aria-label="Enviar mensaje"
              disabled={sending || !input.trim()}
              style={{ minWidth: 44, minHeight: 44 }}
            >
              <Send size={17} />
            </button>
          </form>

          {remainingToday !== null && (
            <div className="muted" style={{ fontSize: '0.72rem', textAlign: 'right', marginTop: 4 }}>
              Te quedan {remainingToday} consultas hoy
            </div>
          )}
        </div>
      </dialog>
    </>
  );
}
