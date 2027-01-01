import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Columns2,
  Edit3,
  Ellipsis,
  ExternalLink,
  FileImage,
  Flag,
  GitPullRequest,
  Guitar,
  Headphones,
  ListMusic,
  ListOrdered,
  Maximize2,
  Mic,
  Minus,
  Music,
  Pause,
  PenLine,
  Play,
  Plus,
  Radio,
  RotateCcw,
  Save,
  SlidersHorizontal,
  Sparkles,
  StickyNote,
  Tag,
  Timer,
  Trash2,
  UserRound,
  Volume2,
  VolumeX,
  Wand2,
  X,
} from 'lucide-react';
import { OfflineBar } from './OfflineBar';
import { useApp } from '../context/AppContext';
import { BusyButton, Spinner } from './Busy';
import {
  analyzeSong,
  chordsOf,
  cleanPastedChordSheet,
  getSemitoneDiff,
  insertNote,
  parseAndTransposeLyrics,
  prefersFlats,
  replaceNote,
  transposeKey,
  transposeNoteText,
  type ParsedLine,
  type SongNote,
} from '../lib/chords';
import { isUnderway } from '../lib/service';
import { audioLabel, hasVersion, parseReferenceAudio } from '../lib/audio';
import { BAR_BEATS, barBeatsOf, saveBarBeats } from '../lib/countIn';
import { giveTone, playClick, soundReady } from '../lib/sound';
import { useCountIn } from '../lib/useCountIn';
import { useBackLayer } from '../lib/useBackLayer';
import { useScreenOn } from '../lib/useScreenOn';
import { useLiveLyrics } from '../lib/useLiveLyrics';
import { useSheetSize } from '../lib/useSheetSize';
import { useDrawing } from '../lib/useDrawing';
import { useVoiceFollow } from '../lib/useVoiceFollow';
import { guidesOf, isDirecting, LIVE_GUIDES } from '../lib/live';
import { keepSharedClock, msToNextBeat, sharedNow } from '../lib/sharedClock';
import { anchorOf, END_OF_SONG, withPersonalNotes } from '../lib/personalNotes';
import { applySongOrder, describeOrder } from '../lib/songOrder';
import type { StageQueueContext } from '../lib/stageQueue';
import {
  MUSICAL_KEYS,
  type LiveGuide,
  type LiveSession,
  type PersonalNote,
  type Song,
} from '../types';
import { ChordHelpSheet } from './ChordHelpSheet';
import { ChordSheet, renderChordToken } from './ChordSheet';
import { DrawingBar, FIRST_PEN, SheetDrawing, type Pen } from './SheetDrawing';
import { FollowSheet, GUIDE_NAMES, LiveSections, type LyricsMode } from './LiveControls';
import { LiveSetlistSheet } from './LiveSetlistSheet';
import { FinalSongSheet, FinishServiceSheet } from './ServiceClosing';
import { InsertNoteButton, NoteSheet } from './SongNotes';
import { ActionSheet, type SheetAction } from './Sheet';
import type { OpenSong } from './SongRow';
import { VoiceBar, VoiceUnclear } from './VoiceBar';
import { VoiceDownloadSheet } from './VoiceDownloadSheet';
import { SongLabelsSheet } from './SongLabels';
import { LeadPill } from './SongRow';
import { SongAudioSheet } from './SongAudioSheet';
import { SongSheetViewer } from './SongSheet';
import { SongOrderSheet } from './SongOrderSheet';

interface SongDetailProps {
  song: Song;
  initialKey?: string;
  queue?: StageQueueContext | null;
  /** Who this device is following live, if anyone. */
  following: LiveGuide | null;
  onFollow: (guide: LiveGuide | null) => void;
  onNavigateQueue?: (nextIndex: number) => void;
  onOpenSong: OpenSong;
  onBack: () => void;
  onEdit?: (song: Song) => void;
}

/** Same width at which the side rail appears (see index.css). */
const isTablet = () => window.innerWidth >= 744;

/** Someone who follows the songs live but prefers to move the lyrics themselves. */
const BY_HAND_KEY = 'ipc_live_by_hand_v1';

function savedMoveByHand(): boolean {
  try {
    return localStorage.getItem(BY_HAND_KEY) === '1';
  } catch {
    return false;
  }
}

function saveMoveByHand(byHand: boolean) {
  try {
    localStorage.setItem(BY_HAND_KEY, byHand ? '1' : '0');
  } catch {
    // It lasts until the atril closes
  }
}

export function SongDetail({
  song,
  initialKey,
  queue,
  following,
  onFollow,
  onNavigateQueue,
  onOpenSong,
  onBack,
  onEdit,
}: SongDetailProps) {
  const {
    currentUser,
    offline,
    songs,
    services,
    updateSongKey,
    updateSongLyrics,
    saveSongAudio,
    saveSongOrder,
    personalNotes,
    savePersonalNotes,
    saveStrokes,
    deleteSong,
    liveSessions,
    broadcastLiveStage,
    stopLiveStage,
    proposeSongEdit,
    showToast,
  } = useApp();
  const isAdmin = currentUser?.role === 'admin' || currentUser?.role === 'superadmin';
  const isRepertoireSong = useMemo(() => songs.some((s) => s.id === song.id), [songs, song.id]);

  // Propose Arrangement / Key / Chord / Lyric Edit Bottom Sheet
  const proposeEditSheetRef = useRef<HTMLDialogElement>(null);
  const [editProposedKey, setEditProposedKey] = useState<string>(song.originalKey);
  const [editRehearsalNotes, setEditRehearsalNotes] = useState<string>(song.rehearsalNotes || '');
  const [editLyricsChords, setEditLyricsChords] = useState<string>(song.lyricsChords);
  const [editSummaryNote, setEditSummaryNote] = useState<string>('');
  const [submittingEdit, setSubmittingEdit] = useState(false);

  const initialSemitones = initialKey ? getSemitoneDiff(song.originalKey, initialKey) : 0;
  const [semitones, setSemitones] = useState<number>(initialSemitones);
  // Reset the key in the same render as the song changes: an effect would show (and broadcast to
  // the followers) the new song in the previous song's key for a moment.
  const songKeySignature = `${song.id}|${song.originalKey}|${initialKey || ''}`;
  const [appliedSignature, setAppliedSignature] = useState<string>(songKeySignature);
  if (appliedSignature !== songKeySignature) {
    setAppliedSignature(songKeySignature);
    setSemitones(initialSemitones);
  }
  const [capo, setCapo] = useState<number>(0);
  const [autoScroll, setAutoScroll] = useState(false);
  const [showAnalysis, setShowAnalysis] = useState(false);
  const [twoColumns, setTwoColumns] = useState(() => window.innerWidth >= 1000);
  useScreenOn();
  const [showSettings, setShowSettings] = useState(false);
  useBackLayer(showSettings, () => setShowSettings(false));
  const [showMenu, setShowMenu] = useState(false);
  const [showSetlist, setShowSetlist] = useState(false);
  // Notes in the lyrics, for the team or for oneself: first pick a line, then write. `note` (or
  // `personal`) is the one to change
  const [pickingNote, setPickingNote] = useState<'team' | 'personal' | null>(null);
  const [noteDraft, setNoteDraft] = useState<{
    line: number;
    note?: SongNote;
    personal?: PersonalNote;
  } | null>(null);
  // Set while drawing over the lyrics, and then the sheet only moves by hand
  const [pen, setPen] = useState<Pen | null>(null);
  const lastPen = useRef(FIRST_PEN);
  const changePen = (next: Pen) => {
    lastPen.current = { ...next, tool: 'draw' };
    setPen(next);
  };
  useBackLayer(pen !== null, () => setPen(null));
  const [showOrderSheet, setShowOrderSheet] = useState(false);
  const [showAudioSheet, setShowAudioSheet] = useState(false);
  const [showLabelsSheet, setShowLabelsSheet] = useState(false);
  const [showOriginal, setShowOriginal] = useState(false);
  const [closing, setClosing] = useState<'final' | 'finish' | null>(null);
  const [showWholeSong, setShowWholeSong] = useState(false);
  const [helpChord, setHelpChord] = useState<string | null>(null);
  const [barBeats, setBarBeats] = useState(() => barBeatsOf(song.id));
  const [noteSongId, setNoteSongId] = useState(song.id);
  if (noteSongId !== song.id) {
    setNoteSongId(song.id);
    setPickingNote(null);
    setNoteDraft(null);
    setPen(null);
    setShowOrderSheet(false);
    setShowAudioSheet(false);
    setShowLabelsSheet(false);
    setShowOriginal(false);
    setShowWholeSong(false);
    setHelpChord(null);
    setBarBeats(barBeatsOf(song.id));
  }

  // Visual Metronome + Tap Tempo
  const [metroBpm, setMetroBpm] = useState<number>(
    song.bpm || (song.tempo === 'rapida' ? 124 : 72)
  );
  // Live, it beats by itself, but only at a tempo someone wrote: a guessed one would mislead the band
  const [metroChoice, setMetroChoice] = useState<boolean | null>(null);
  const isLiveNow = LIVE_GUIDES.some((guide) => liveSessions[guide]?.active);
  const metroOn = metroChoice ?? (isLiveNow && Boolean(song.bpm));
  const [metroSound, setMetroSound] = useState(false);
  const shellRef = useRef<HTMLDivElement>(null);
  const tapTimesRef = useRef<number[]>([]);
  const scrollContainerRef = useRef<HTMLDivElement>(null);

  const { beat: countBeat, start: startCount, cancel: stopCount, isCounting } = useCountIn({
    songId: song.id,
    bpm: Math.max(40, Math.min(220, metroBpm)),
    onError: () => showToast('Este dispositivo no pudo reproducir el sonido', 'err'),
  });
  // What the metronome was doing, to leave it the same if the count is cancelled
  const beforeCountRef = useRef<boolean | null>(null);

  // Touch swipe gesture tracking for prev/next setlist song
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    setMetroBpm(song.bpm || (song.tempo === 'rapida' ? 124 : 72));
    scrollContainerRef.current?.scrollTo({ top: 0, behavior: 'auto' });
  }, [song.id, song.originalKey, song.bpm, song.tempo, initialKey]);

  const guides = guidesOf(currentUser);
  const myGuide =
    LIVE_GUIDES.find((guide) => isDirecting(liveSessions[guide], currentUser?.uid)) || null;
  const isDirector = myGuide !== null;
  const [showFollowSheet, setShowFollowSheet] = useState(false);
  const [choosingGuide, setChoosingGuide] = useState(false);
  const [moveByHand, setMoveByHand] = useState(savedMoveByHand);

  const concertKey = useMemo(
    () => transposeKey(song.originalKey, semitones),
    [song.originalKey, semitones]
  );

  const liveSong = {
    songId: song.id,
    songKey: concertKey,
    songIndex: queue?.index ?? 0,
    serviceId: queue?.serviceId,
  };

  const displayedSemitones = semitones - capo;
  const displayedKey = useMemo(
    () => transposeKey(song.originalKey, displayedSemitones),
    [song.originalKey, displayedSemitones]
  );

  const parsedLines = useMemo(
    () => parseAndTransposeLyrics(song.lyricsChords, displayedSemitones, displayedKey),
    [song.lyricsChords, displayedSemitones, displayedKey]
  );

  // The saved service, and not the queue, so that a change of the leader is seen at once
  const queuedItem = queue?.items[queue.index];
  const service = queue?.serviceId ? services.find((s) => s.id === queue.serviceId) : undefined;
  const savedItem = queue ? service?.items[queue.index] : undefined;
  const serviceItem = savedItem?.songId === song.id ? savedItem : queuedItem;
  const order = serviceItem?.songId === song.id ? serviceItem.order : undefined;
  const usesOrder = Boolean(order?.length) && !showWholeSong;

  const myMarks = useMemo(() => {
    const entry = personalNotes.find((e) => e.songId === song.id);
    return { notes: entry?.notes || [], strokes: entry?.strokes || [] };
  }, [personalNotes, song.id]);
  const myNotes = myMarks.notes;
  const drawing = useDrawing({
    songId: song.id,
    saved: myMarks.strokes,
    drawing: pen !== null,
    save: saveStrokes,
    onError: (message) => showToast(message, 'err'),
  });

  const sheetLines = useMemo(() => {
    const lines =
      pickingNote === 'team'
        ? parsedLines
        : withPersonalNotes(parsedLines, myNotes, displayedKey);
    return usesOrder ? applySongOrder(lines, order) : lines;
  }, [parsedLines, myNotes, displayedKey, pickingNote, usesOrder, order]);

  const sheetSize = useSheetSize({
    scrollRef: scrollContainerRef,
    lines: sheetLines,
    defaultSize: () => (isTablet() ? 19 : 16),
    paused: Boolean(pickingNote),
    noPinch: pen !== null,
  });

  const voice = useVoiceFollow({
    lines: sheetLines,
    scrollRef: scrollContainerRef,
    onError: (message) => showToast(message, 'err'),
  });

  const toggleVoice = () => {
    setAutoScroll(false);
    voice.toggle();
  };

  const followed = following && liveSessions[following];
  const inLiveSong = (session: LiveSession | null) =>
    session?.active && session.songId === song.id ? session : null;
  const mySession = myGuide && liveSessions[myGuide];
  const live = useLiveLyrics({
    songId: song.id,
    opening: songKeySignature,
    lines: sheetLines,
    scrollRef: scrollContainerRef,
    followed: pen || (moveByHand && !isDirector) ? null : inLiveSong(followed),
    voiceOn: voice.state !== 'off',
    voiceLine: voice.currentLine,
    onVoiceMove: voice.moveTo,
    sliding: autoScroll,
    send:
      myGuide && !pen && isRepertoireSong && inLiveSong(mySession)
        ? (place, via) => void broadcastLiveStage(myGuide, { ...liveSong, place, via })
        : undefined,
  });

  const lyricsMode: LyricsMode =
    voice.state !== 'off' ? 'voice' : moveByHand ? 'manual' : 'guide';
  const chooseLyricsMode = (mode: LyricsMode) => {
    setMoveByHand(mode === 'manual');
    saveMoveByHand(mode === 'manual');
    if (mode === 'voice') {
      setShowFollowSheet(false);
      if (voice.state === 'off') toggleVoice();
    } else voice.stop();
    if (mode === 'guide') setAutoScroll(false);
  };

  const audio = parseReferenceAudio(song.youtubeUrl);

  const analysis = useMemo(() => analyzeSong(song.lyricsChords), [song.lyricsChords]);

  // Real-time Leader Broadcast sync on song or key change
  useEffect(() => {
    // Followers can only open songs that are in the repertoire
    if (!myGuide || !isRepertoireSong) return;
    void broadcastLiveStage(myGuide, { ...liveSong, place: live.currentPlace() });
  }, [myGuide, isRepertoireSong, song.id, concertKey, queue?.index, queue?.serviceId, offline]);

  useEffect(() => (isLiveNow ? keepSharedClock() : undefined), [isLiveNow]);

  // Metronome loop: each beat is timed by the clock that the devices share
  useEffect(() => {
    if (!metroOn) return;
    // Straight to the page: as state, every beat would render the whole song twice
    const flash = (on: boolean) => shellRef.current?.toggleAttribute('data-beat', on);
    const intervalMs = 60000 / Math.max(40, Math.min(220, metroBpm));
    let flashTimeout: number | undefined;
    let nextTimeout: number | undefined;
    const schedule = (justBeat: boolean) => {
      nextTimeout = window.setTimeout(tick, msToNextBeat(sharedNow(), intervalMs, justBeat));
    };
    const tick = () => {
      schedule(true);
      flash(true);
      flashTimeout = window.setTimeout(() => flash(false), 100);
      // The count already sounds
      if (metroSound && !isCounting()) {
        void soundReady().then(playClick, () => {
          // Without sound the lamp goes on
        });
      }
    };
    schedule(false);
    return () => {
      window.clearTimeout(nextTimeout);
      if (flashTimeout) window.clearTimeout(flashTimeout);
      flash(false);
    };
  }, [metroOn, metroBpm, metroSound, isCounting]);

  // Auto-scroll inside atril scroll container
  useEffect(() => {
    if (!autoScroll) return;
    const id = window.setInterval(() => {
      scrollContainerRef.current?.scrollBy({ top: 1, behavior: 'auto' });
    }, 55);
    return () => window.clearInterval(id);
  }, [autoScroll]);

  const handleTapTempo = () => {
    const now = performance.now();
    const recent = tapTimesRef.current.filter((t) => now - t < 2500);
    recent.push(now);
    tapTimesRef.current = recent.slice(-6);
    if (recent.length >= 2) {
      let sum = 0;
      for (let i = 1; i < recent.length; i++) sum += recent[i] - recent[i - 1];
      const computed = Math.round(60000 / (sum / (recent.length - 1)));
      if (computed >= 40 && computed <= 220) setMetroBpm(computed);
    }
  };

  const handleGiveTone = () => {
    giveTone(concertKey).catch(() =>
      showToast('Este dispositivo no pudo reproducir el sonido', 'err')
    );
  };

  const handleCountIn = () => {
    beforeCountRef.current = metroChoice;
    setMetroChoice(true);
    // On a phone the settings cover the first lines of the song
    setShowSettings(false);
    void startCount(barBeats);
  };

  const cancelCountIn = () => {
    stopCount();
    setMetroChoice(beforeCountRef.current);
  };

  const startDirecting = async (guide: LiveGuide) => {
    // Whoever directs from multimedia sets the pace: only a leader can direct and follow at once
    if (guide === 'media' || following === guide) onFollow(null);
    await broadcastLiveStage(guide, { ...liveSong, place: live.currentPlace() });
    showToast('Dirigiendo en vivo: los músicos conectados verán tus cambios');
  };

  const handleToggleBroadcast = async () => {
    if (myGuide) {
      await stopLiveStage(myGuide);
      return;
    }
    if (offline) {
      showToast('Sin conexión no se puede dirigir en vivo', 'err');
      return;
    }
    if (guides.length > 1) setChoosingGuide(true);
    else await startDirecting(guides[0]);
  };

  const handleSaveKey = async () => {
    await updateSongKey(song.id, concertKey);
    setSemitones(0);
  };

  const saveNote = async (note: SongNote | null) => {
    if (!noteDraft) return;
    // It is written in the key on screen, and the song is saved in its original key
    const saved = note && {
      ...note,
      text: note.fixed
        ? note.text
        : transposeNoteText(note.text, -displayedSemitones, prefersFlats(song.originalKey)),
    };
    try {
      await updateSongLyrics(song.id, (lyrics) =>
        noteDraft.note
          ? replaceNote(lyrics, noteDraft.line, saved)
          : saved
            ? insertNote(lyrics, noteDraft.line, saved)
            : lyrics
      );
      setNoteDraft(null);
      setPickingNote(null);
      showToast(note ? 'Nota guardada en la canción' : 'Nota borrada');
    } catch {
      showToast('No se pudo guardar la nota', 'err');
    }
  };

  const savePersonalNote = async (note: SongNote | null) => {
    if (!noteDraft) return;
    const { line, personal } = noteDraft;
    const others = myNotes.filter((n) => n.id !== personal?.id);
    const saved: PersonalNote | null = note && {
      line,
      anchor: line >= END_OF_SONG ? '' : anchorOf(parsedLines, line),
      ...personal,
      id: personal?.id || `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`,
      text: note.text.replace(/\s+/g, ' ').trim(),
      fixed: note.fixed,
      key: displayedKey,
    };
    try {
      await savePersonalNotes(song.id, saved ? [...others, saved] : others);
      setNoteDraft(null);
      setPickingNote(null);
      showToast(note ? 'Nota guardada. Solo la ves tú' : 'Nota borrada');
    } catch {
      showToast('No se pudo guardar la nota', 'err');
    }
  };

  const pickNoteLine = (line: ParsedLine) => {
    if (pickingNote === 'team') setNoteDraft({ line: line.source, note: line.note });
    else setNoteDraft({ line: line.source, personal: line.personal, note: line.personal && line.note });
  };

  const handleSaveOrder = async (nextOrder?: string[]) => {
    if (!queue?.serviceId) return;
    try {
      await saveSongOrder(queue.serviceId, queue.index, nextOrder);
      setShowOrderSheet(false);
      setShowWholeSong(false);
      showToast(nextOrder ? 'Orden guardado para este servicio' : 'Se toca como está escrita');
    } catch {
      showToast('No se pudo guardar el orden', 'err');
    }
  };

  const handleSaveAudio = async (link: string) => {
    try {
      await saveSongAudio(song.id, link);
      setShowAudioSheet(false);
      showToast(link ? 'Audio de referencia guardado' : 'Audio de referencia quitado');
    } catch {
      showToast('No se pudo guardar el audio', 'err');
    }
  };

  const handleDelete = async () => {
    if (!window.confirm(`¿Eliminar "${song.title}" del repertorio?`)) return;
    await deleteSong(song.id);
    onBack();
  };

  const buildTransposedSheetText = (targetKey: string, sourceText: string, sourceKey: string) => {
    const diff = getSemitoneDiff(sourceKey, targetKey);
    if (diff === 0) return sourceText;
    return parseAndTransposeLyrics(sourceText, diff, targetKey)
      .map((line) => line.text)
      .join('\n');
  };

  const openProposeEditSheet = () => {
    setEditProposedKey(concertKey);
    setEditRehearsalNotes(song.rehearsalNotes || '');
    setEditLyricsChords(
      semitones !== 0
        ? buildTransposedSheetText(concertKey, song.lyricsChords, song.originalKey)
        : song.lyricsChords
    );
    setEditSummaryNote(
      semitones !== 0 ? `Cambiar tonalidad de ${song.originalKey} a ${concertKey}` : ''
    );
    proposeEditSheetRef.current?.showModal();
  };

  const handleSubmitSongEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editSummaryNote.trim()) return;
    setSubmittingEdit(true);
    try {
      await proposeSongEdit({
        songId: song.id,
        proposedKey: editProposedKey,
        proposedRehearsalNotes: editRehearsalNotes,
        proposedLyricsChords: editLyricsChords,
        summaryNote: editSummaryNote,
      });
      proposeEditSheetRef.current?.close();
    } finally {
      setSubmittingEdit(false);
    }
  };

  const songChords = useMemo(() => chordsOf(parsedLines), [parsedLines]);
  const songMap = useMemo(() => new Map(songs.map((s) => [s.id, s])), [songs]);
  const leadVocal = queue?.items[queue.index]?.leadVocal;
  const hasPrev = Boolean(queue && queue.index > 0);
  const hasNext = Boolean(queue && queue.index < queue.items.length - 1);
  const prevSongTitle =
    hasPrev && queue ? songMap.get(queue.items[queue.index - 1].songId)?.title : '';
  const nextSongTitle =
    hasNext && queue ? songMap.get(queue.items[queue.index + 1].songId)?.title : '';

  // Whom this device could follow, and what to say about them
  const others = LIVE_GUIDES.filter(
    (guide) => liveSessions[guide]?.active && !isDirecting(liveSessions[guide], currentUser?.uid)
  );
  const liveTitle = (session: LiveSession | null) =>
    session ? songMap.get(session.songId)?.title : undefined;
  const liveMessage = () => {
    if (followed) {
      const who = `Siguiendo a ${followed.leaderName}${following === 'media' ? ' (multimedia)' : ''}`;
      if (isDirector) return `${who}. El equipo ve lo mismo que tú`;
      return `${who}, en ${concertKey}${lyricsMode === 'manual' ? '. Tu letra la mueves tú' : ''}`;
    }
    if (isDirector) return 'El equipo ve la canción, el tono y la parte que elijas';
    if (others.length > 1) return 'El líder y multimedia están en vivo. Elige a quién seguir';
    const session = liveSessions[others[0]];
    const title = liveTitle(session);
    return `No estás siguiendo a ${session?.leaderName}${title ? `, que está en ${title}` : ''}`;
  };

  // Opening another song from the setlist has the same effects as the arrows
  const setlistHint =
    [
      isDirector && 'también cambia para el equipo',
      followed && `dejas de seguir a ${followed.leaderName}`,
    ]
      .filter(Boolean)
      .join(' y ') || undefined;

  const canClose = isAdmin && service && isUnderway(service, new Date(), liveSessions);
  const menu: SheetAction[] = [];
  if (canClose) {
    menu.push(
      {
        icon: Music,
        title: 'Canción final',
        detail: 'Elegirla ahora y abrírsela al equipo',
        run: () => setClosing('final'),
      },
      {
        icon: Flag,
        title: 'Finalizar servicio',
        detail: 'Pasa al historial y apaga el atril en vivo',
        run: () => setClosing('finish'),
      }
    );
  }
  if (audio) {
    menu.push({ icon: ExternalLink, title: audioLabel(audio), href: audio.href });
  }
  const hasOriginal = Boolean(song.sheetPages?.length);
  if (isRepertoireSong && (hasOriginal || isAdmin)) {
    menu.push({
      icon: FileImage,
      title: hasOriginal ? 'Hoja original' : 'Agregar la hoja original',
      detail: hasOriginal ? 'La foto o el PDF de donde salió' : 'Foto o PDF, para verla en la canción',
      run: () => setShowOriginal(true),
    });
  }
  if (isRepertoireSong && song.lyricsChords?.trim()) {
    menu.push({
      icon: UserRound,
      title: 'Mis notas',
      detail: 'Agregar, editar o borrar notas que solo ves tú',
      run: () => {
        setAutoScroll(false);
        voice.stop();
        setPickingNote('personal');
      },
    });
  }
  if (isRepertoireSong && song.lyricsChords?.trim()) {
    menu.push({
      icon: PenLine,
      title: 'Dibujar sobre la letra',
      detail: 'Marcar entradas y cortes con el dedo. Solo lo ves tú',
      run: () => {
        setAutoScroll(false);
        voice.stop();
        setPickingNote(null);
        setPen(lastPen.current);
      },
    });
  }
  if (isAdmin && savedItem?.songId === song.id) {
    menu.push({
      icon: ListOrdered,
      title: 'Orden de las partes',
      detail: 'Solo para este servicio, la canción no cambia',
      run: () => setShowOrderSheet(true),
    });
  }
  if (isAdmin && isRepertoireSong && song.lyricsChords?.trim()) {
    menu.push({
      icon: StickyNote,
      title: 'Notas en la letra',
      detail: 'Agregar, editar o borrar notas para el equipo',
      run: () => {
        setAutoScroll(false);
        voice.stop();
        setPickingNote('team');
      },
    });
  }
  if (isRepertoireSong) {
    menu.push({
      icon: GitPullRequest,
      title: 'Proponer un arreglo',
      detail: 'Cambio de tono, acordes o letra para el líder',
      run: openProposeEditSheet,
    });
  }
  if (songChords.length > 0) {
    menu.push({
      icon: Guitar,
      title: 'Cómo se toca cada acorde',
      detail: 'En guitarra y piano. También tocando un acorde en la letra',
      run: () => setHelpChord(songChords[0]),
    });
  }
  menu.push({
    icon: Sparkles,
    title: showAnalysis ? 'Ocultar acordes y estructura' : 'Ver acordes y estructura',
    run: () => {
      setShowAnalysis(!showAnalysis);
      scrollContainerRef.current?.scrollTo({ top: 0, behavior: 'auto' });
    },
  });
  if (isAdmin && isRepertoireSong) {
    menu.push({
      icon: Tag,
      title: 'Voz y temáticas',
      detail: 'Quién la canta, en qué tono y sus etiquetas',
      run: () => setShowLabelsSheet(true),
    });
    menu.push({
      icon: Headphones,
      title: hasVersion(audio) ? 'Cambiar el audio de referencia' : 'Poner audio de referencia',
      detail: 'Link a la versión que van a tocar',
      run: () => setShowAudioSheet(true),
    });
    if (onEdit) menu.push({ icon: Edit3, title: 'Editar canción', run: () => onEdit(song) });
    menu.push({ icon: Trash2, title: 'Eliminar canción', danger: true, run: handleDelete });
  }

  return (
    <div className="atril-shell" ref={shellRef}>
      <header className="atril-topbar no-print">
        <button type="button" className="icon-circle-btn" aria-label="Cerrar" onClick={onBack}>
          <X size={24} />
        </button>
        {queue && onNavigateQueue ? (
          <h1 className="atril-title-slot">
            <button
              type="button"
              className="atril-title-btn"
              aria-haspopup="dialog"
              aria-label={`${song.title}. Ver la setlist`}
              onClick={() => setShowSetlist(true)}
            >
              <span className="atril-title">{song.title}</span>
              <ListMusic size={22} aria-hidden="true" />
            </button>
          </h1>
        ) : (
          <h1 className="atril-title">{song.title}</h1>
        )}
        {(isLiveNow || metroOn) && <span className="beat-lamp beat-lamp-top" aria-hidden="true" />}
        {leadVocal && <LeadPill name={leadVocal} large />}
        <button
          type="button"
          className="icon-circle-btn"
          aria-label="Más opciones"
          onClick={() => setShowMenu(true)}
        >
          <Ellipsis size={24} />
        </button>
      </header>

      {/* Main Full-Screen Chord Area (supports horizontal swipe for prev/next song) */}
      <div
        ref={scrollContainerRef}
        className={`atril-scroll ${sheetSize.fitting ? 'whole-song' : ''}`}
        onTouchStart={(e) => {
          // Two fingers change the size of the letters
          if (e.touches.length > 1 || pen) {
            touchStartRef.current = null;
            return;
          }
          const t = e.touches[0];
          touchStartRef.current = { x: t.clientX, y: t.clientY };
        }}
        onTouchEnd={(e) => {
          if (!touchStartRef.current || !queue || !onNavigateQueue) return;
          const t = e.changedTouches[0];
          const dx = t.clientX - touchStartRef.current.x;
          const dy = Math.abs(t.clientY - touchStartRef.current.y);
          touchStartRef.current = null;
          if (Math.abs(dx) > 75 && dy < 45) {
            if (dx < 0 && hasNext) onNavigateQueue(queue.index + 1);
            else if (dx > 0 && hasPrev) onNavigateQueue(queue.index - 1);
          }
        }}
      >
        <div className="atril-inner">
          {pickingNote && (
            <div
              className={`note-bar no-print ${pickingNote === 'personal' ? 'personal' : ''}`}
              role="status"
            >
              <span>
                {pickingNote === 'personal'
                  ? 'Toca la línea donde va tu nota: queda justo arriba y solo la ves tú. Toca una nota tuya para cambiarla.'
                  : 'Toca la línea donde va la nota: queda justo arriba. Toca una nota para cambiarla.'}
              </span>
              <button
                type="button"
                className="btn btn-sm btn-ink"
                onClick={() => setPickingNote(null)}
              >
                Cancelar
              </button>
            </div>
          )}
          <OfflineBar>
            {isDirector
              ? 'El equipo no ve tus cambios.'
              : following
                ? 'Pasa las canciones a mano.'
                : 'Las canciones guardadas siguen disponibles.'}
          </OfflineBar>
          {isLiveNow && !offline && (
            <div className="live-bar no-print">
              <div className="row-wrap" style={{ gap: 8 }}>
                <span className="live-dot" />
                <span style={{ fontSize: '0.9rem', fontWeight: 600 }}>{liveMessage()}</span>
              </div>
              {/* From multimedia nobody follows and directs at once */}
              {others.length > 0 && myGuide !== 'media' && (
                <button
                  type="button"
                  className={`btn btn-sm ${followed ? 'btn-ink' : 'btn-primary'}`}
                  onClick={() => {
                    if (followed || others.length > 1) setShowFollowSheet(true);
                    else onFollow(others[0]);
                  }}
                >
                  {!followed && <Radio size={14} />}
                  {followed ? 'Cambiar' : isDirector ? 'Seguir a multimedia' : 'Seguir'}
                </button>
              )}
            </div>
          )}

          {voice.canFollow && voice.isNew && voice.state === 'off' && !pickingNote && (
            <button type="button" className="btn btn-primary voice-new no-print" onClick={toggleVoice}>
              <Mic size={24} />
              <span>
                Seguir la voz
                <small>Canta y la letra baja sola</small>
              </span>
              <span className="pill">Nuevo</span>
            </button>
          )}
          {voice.state !== 'off' && <VoiceBar voice={voice} />}

          <h1 className="print-only">{song.title}</h1>
          <div className="row-wrap song-facts" style={{ gap: 12 }}>
            <p className="muted" style={{ margin: 0 }}>
              {song.artist}, {song.tempo === 'rapida' ? 'rápida' : 'lenta'}
              {song.bpm ? `, ${song.bpm} BPM` : ''}. Tono original: {song.originalKey}
            </p>

            {hasVersion(audio) && (
              <a
                className="btn btn-sm btn-tinted no-print"
                href={audio.href}
                target="_blank"
                rel="noreferrer"
                aria-label={audioLabel(audio)}
              >
                <Headphones size={18} /> Escuchar
              </a>
            )}

            {/* Each singer's key (tap to switch) */}
            {Boolean(song.vocalists?.length) && (
              <div className="row-wrap no-print">
                {song.vocalists?.map((v) => (
                  <button
                    key={v.name}
                    type="button"
                    className={`chip ${v.key === concertKey ? 'current' : ''}`}
                    aria-pressed={v.key === concertKey}
                    aria-label={`Ver en el tono de ${v.name}: ${v.key}`}
                    onClick={() => setSemitones(getSemitoneDiff(song.originalKey, v.key))}
                  >
                    {v.name} en {v.key}
                  </button>
                ))}
              </div>
            )}

            {song.tags && song.tags.length > 0 && (
              <div className="row-wrap no-print">
                {song.tags.map((tag) => (
                  <span key={tag} className="pill">
                    {tag}
                  </span>
                ))}
              </div>
            )}

            {isAdmin && isRepertoireSong && !queue && (!song.vocalists?.length || !song.tags?.length) && (
              <button
                type="button"
                className="btn btn-sm btn-tinted no-print"
                onClick={() => setShowLabelsSheet(true)}
              >
                <Tag size={18} /> Voz y temáticas
              </button>
            )}
          </div>

          {order && order.length > 0 && (
            <div className="surface-tinted order-strip">
              <span>
                <strong>Orden en este servicio:</strong> {describeOrder(order)}
              </span>
              <button
                type="button"
                className="btn btn-sm btn-soft no-print"
                onClick={() => setShowWholeSong((v) => !v)}
              >
                {showWholeSong ? 'Ver este orden' : 'Ver como está escrita'}
              </button>
            </div>
          )}

          {/* Rehearsal Note Strip */}
          {song.rehearsalNotes?.trim() && (
            <div className="surface-tinted" style={{ fontSize: '0.9rem', padding: '10px 13px' }}>
              <strong>Nota de ensayo:</strong> <span className="muted">{song.rehearsalNotes}</span>
            </div>
          )}

          {/* Collapsible Harmonic Analysis Drawer */}
          {showAnalysis && (
            <div className="surface-tinted stack-sm">
              <div className="row-between" style={{ fontSize: '0.9rem' }}>
                <strong>Acordes y estructura</strong>
                <span className="muted">
                  Unos {analysis.estimatedMinutes} min, {analysis.chordCount} acordes
                  {analysis.estimatedKey ? `, parece en ${analysis.estimatedKey}` : ''}
                </span>
              </div>
              {analysis.sections.length > 0 && (
                <div className="muted" style={{ fontSize: '0.9rem' }}>
                  {analysis.sections.join(', ')}
                </div>
              )}
              {analysis.chords.length > 0 && (
                <div className="row-wrap" style={{ gap: 6 }}>
                  {analysis.chords.map((c) => (
                    <span
                      key={c}
                      className="pill"
                      style={{
                        fontFamily: 'var(--font-mono)',
                        background: 'var(--surface)',
                        color: 'var(--chord)',
                      }}
                    >
                      {renderChordToken(c, `chip-${c}`)}
                    </span>
                  ))}
                </div>
              )}
            </div>
          )}

          {sheetSize.tooLong && (
            <p className="muted no-print" role="status" style={{ margin: 0, fontSize: '0.9rem' }}>
              Es muy larga para entrar entera: desliza para ver el final.
            </p>
          )}

          {/* Full-Bleed Chord Sheet */}
          {song.lyricsChords?.trim() ? (
            <div className="sheet-layer">
              <ChordSheet
                lines={sheetLines}
                fontSize={sheetSize.size}
                twoColumns={twoColumns}
                columns={sheetSize.columns}
                onPickLine={pickingNote ? pickNoteLine : undefined}
                onPickChord={pen ? undefined : setHelpChord}
                currentLine={voice.currentLine ?? live.markedLine}
              />
              <SheetDrawing
                songLines={parsedLines}
                lines={sheetLines}
                fontSize={sheetSize.size}
                strokes={drawing.strokes}
                scrollRef={scrollContainerRef}
                pen={pen}
                onDraw={drawing.add}
                onErase={drawing.erase}
              />
            </div>
          ) : (
            <div className="surface-tinted" style={{ textAlign: 'center', padding: 28 }}>
              <p className="muted" style={{ margin: 0 }}>
                Esta canción aún no tiene letra cargada.
              </p>
              {hasOriginal && (
                <button
                  type="button"
                  className="btn btn-soft"
                  style={{ marginTop: 14 }}
                  onClick={() => setShowOriginal(true)}
                >
                  <FileImage size={18} /> Ver la hoja original
                </button>
              )}
            </div>
          )}
          {pickingNote && !usesOrder && (
            <button
              type="button"
              className="btn btn-tinted btn-block"
              onClick={() =>
                setNoteDraft({
                  line:
                    pickingNote === 'personal'
                      ? END_OF_SONG
                      : song.lyricsChords.split('\n').length,
                })
              }
            >
              <StickyNote size={18} /> Poner la nota al final
            </button>
          )}
        </div>
      </div>

      {/* Within thumb reach: key, live, settings, and the songs before and after */}
      <footer className="atril-dock no-print">
        {pen && (
          <DrawingBar
            pen={pen}
            onPen={changePen}
            canUndo={drawing.canUndo}
            onUndo={drawing.undo}
            onEraseAll={
              drawing.strokes.length ? () => drawing.erase(drawing.strokes) : undefined
            }
            onDone={() => setPen(null)}
          />
        )}
        <div className="atril-dock-inner" hidden={pen !== null}>
          <VoiceUnclear voice={voice} />
          {isDirector && !offline && (
            <LiveSections
              sections={live.sections}
              current={live.currentSection}
              onPick={live.goToSection}
            />
          )}
          <div className="dock-controls-strip">
            <div className="stepper" role="group" aria-label="Tono">
              <button
                type="button"
                aria-label="Bajar medio tono"
                onClick={() => setSemitones((s) => s - 1)}
              >
                <Minus size={20} />
              </button>
              <button
                type="button"
                className="stepper-val tone-btn"
                aria-label={`Tono ${concertKey}. Hacer sonar la nota`}
                onClick={handleGiveTone}
              >
                <span aria-live="polite">{concertKey}</span>
                <Volume2 size={16} aria-hidden="true" />
              </button>
              <button
                type="button"
                aria-label="Subir medio tono"
                onClick={() => setSemitones((s) => s + 1)}
              >
                <Plus size={20} />
              </button>
            </div>

            {semitones !== 0 && (
              <button
                type="button"
                className="btn btn-sm btn-icon btn-tinted"
                aria-label={`Volver al tono original, ${song.originalKey}`}
                onClick={() => setSemitones(0)}
              >
                <RotateCcw size={18} />
              </button>
            )}
            {isAdmin && isRepertoireSong && semitones !== 0 && (
              <BusyButton
                className="btn btn-sm btn-soft"
                icon={<Save size={18} />}
                onClick={handleSaveKey}
              >
                Guardar tono
              </BusyButton>
            )}

            <span className="phone-only" style={{ flex: 1 }} />

            {guides.length > 0 && (isRepertoireSong || isDirector) && (
              <BusyButton
                className={`btn btn-sm live-btn ${isDirector ? 'btn-danger' : 'btn-tinted'}`}
                aria-pressed={isDirector}
                icon={<Radio size={18} />}
                onClick={handleToggleBroadcast}
              >
                {isDirector ? 'Terminar' : 'En vivo'}
              </BusyButton>
            )}
            {/* Always in view, so that the microphone is never on without a way to turn it off */}
            {voice.canFollow && (
              <button
                type="button"
                className={`btn btn-sm voice-btn ${voice.state === 'off' ? 'btn-primary' : 'btn-ink'}`}
                aria-label={voice.state === 'off' ? 'Seguir la voz' : 'Dejar de seguir la voz'}
                onClick={toggleVoice}
              >
                {voice.state === 'starting' ? <Spinner /> : <Mic size={18} />}
                <span className="tablet-only">
                  {voice.state === 'off' ? 'Seguir la voz' : 'Dejar de seguir'}
                </span>
              </button>
            )}
            <button
              type="button"
              className={`btn btn-sm settings-btn ${showSettings ? 'btn-ink' : 'btn-tinted'}`}
              aria-expanded={showSettings}
              aria-label="Ajustes"
              onClick={() => setShowSettings((v) => !v)}
            >
              <SlidersHorizontal size={18} />
              {!isAdmin && <span className="settings-label">Ajustes</span>}
            </button>
          </div>

          {/* These open with "Ajustes", except on a screen with room to keep them in view */}
          <div className={`dock-settings ${showSettings ? 'open' : ''}`}>
            <div className="stepper" role="group" aria-label="Tamaño de letra">
              <button
                type="button"
                aria-label="Reducir letra"
                onClick={() => sheetSize.step(-1)}
              >
                A−
              </button>
              <button
                type="button"
                aria-label="Agrandar letra"
                onClick={() => sheetSize.step(1)}
              >
                A+
              </button>
            </div>
            <button
              type="button"
              className={`btn btn-sm ${sheetSize.fit ? 'btn-ink' : 'btn-tinted'}`}
              aria-pressed={sheetSize.fit}
              onClick={() => {
                sheetSize.setFit(!sheetSize.fit);
                // On a phone the settings take the room that the song needs
                setShowSettings(false);
              }}
            >
              <Maximize2 size={18} /> Ver entera
            </button>
            <button
              type="button"
              className={`btn btn-sm tablet-only ${twoColumns && !sheetSize.fit ? 'btn-ink' : 'btn-tinted'}`}
              aria-pressed={twoColumns && !sheetSize.fit}
              onClick={() => {
                setTwoColumns(sheetSize.fit || !twoColumns);
                sheetSize.setFit(false);
              }}
            >
              <Columns2 size={18} /> 2 columnas
            </button>
            <button
              type="button"
              className={`btn btn-sm ${autoScroll ? 'btn-ink' : 'btn-tinted'}`}
              aria-pressed={autoScroll}
              onClick={() => {
                voice.stop();
                setAutoScroll((v) => !v);
              }}
            >
              {autoScroll ? <Pause size={18} /> : <Play size={18} />} Bajar sola
            </button>
            <select
              aria-label="Capo de la guitarra"
              value={capo}
              onChange={(e) => setCapo(Number(e.target.value))}
              style={{ width: 'auto', minHeight: 44, padding: '6px 10px', fontWeight: 700 }}
            >
              <option value={0}>Sin capo</option>
              {[1, 2, 3, 4, 5, 6, 7].map((c) => (
                <option key={c} value={c}>
                  Capo {c} ({transposeKey(concertKey, -c)})
                </option>
              ))}
            </select>
            <div className="row-wrap" role="group" aria-label="Metrónomo">
              <button
                type="button"
                className={`btn btn-sm ${metroOn ? 'btn-ink' : 'btn-tinted'}`}
                aria-pressed={metroOn}
                aria-label={`Metrónomo, ${metroBpm} BPM`}
                onClick={() => setMetroChoice(!metroOn)}
              >
                <span className="beat-lamp" /> {metroBpm} BPM
              </button>
              <button
                type="button"
                className="btn btn-sm btn-tinted"
                aria-label="Marcar el pulso con toques para medir el tempo"
                onClick={handleTapTempo}
              >
                Marcar
              </button>
              <button
                type="button"
                className="btn btn-sm btn-icon btn-tinted"
                aria-pressed={metroSound}
                aria-label="Sonido del metrónomo"
                onClick={() => setMetroSound((v) => !v)}
              >
                {metroSound ? <Volume2 size={18} /> : <VolumeX size={18} />}
              </button>
            </div>
            <div className="row-wrap" role="group" aria-label="Entrada">
              <button
                type="button"
                className="btn btn-sm btn-tinted"
                aria-label={`Contar la entrada, ${barBeats} tiempos`}
                onClick={countBeat === null ? handleCountIn : cancelCountIn}
              >
                <Timer size={18} /> Contar entrada
              </button>
              <select
                aria-label="Tiempos de la entrada"
                value={barBeats}
                onChange={(e) => {
                  const beats = Number(e.target.value);
                  setBarBeats(beats);
                  saveBarBeats(song.id, beats);
                }}
                style={{ width: 'auto', minHeight: 44, padding: '6px 10px', fontWeight: 700 }}
              >
                {BAR_BEATS.map((beats) => (
                  <option key={beats} value={beats}>
                    {beats} tiempos
                  </option>
                ))}
              </select>
            </div>
          </div>

          {queue && onNavigateQueue && (
            <div className="row-between" style={{ gap: 8, flexWrap: 'nowrap' }}>
              <button
                type="button"
                className="btn btn-tinted queue-btn"
                disabled={!hasPrev}
                aria-label={hasPrev ? `Anterior: ${prevSongTitle}` : 'No hay canción anterior'}
                onClick={() => onNavigateQueue(queue.index - 1)}
              >
                <ChevronLeft size={20} />
                <span className="tablet-only">{prevSongTitle}</span>
              </button>
              <span className="muted" style={{ fontWeight: 700, flexShrink: 0 }}>
                {queue.index + 1} de {queue.items.length}
              </span>
              {!hasNext && canClose ? (
                <button
                  type="button"
                  className="btn btn-ink queue-btn"
                  style={{ flex: 1 }}
                  onClick={() => setClosing(queuedItem?.final ? 'finish' : 'final')}
                >
                  {queuedItem?.final ? <Flag size={18} /> : <Music size={18} />}
                  <span>{queuedItem?.final ? 'Finalizar servicio' : 'Canción final'}</span>
                </button>
              ) : (
                <button
                  type="button"
                  className="btn btn-ink queue-btn"
                  style={{ flex: 1 }}
                  disabled={!hasNext}
                  onClick={() => onNavigateQueue(queue.index + 1)}
                >
                  <span>{hasNext ? nextSongTitle : 'Es la última'}</span>
                  {hasNext && <ChevronRight size={20} />}
                </button>
              )}
            </div>
          )}
        </div>
      </footer>

      {countBeat !== null && (
        <button
          type="button"
          className="count-in no-print"
          aria-label="Cancelar la entrada"
          onClick={cancelCountIn}
        >
          <strong key={countBeat}>{countBeat || '·'}</strong>
          <span>
            {metroBpm} BPM{!song.bpm && '. La canción no tiene uno guardado'}
          </span>
          <small>Toca para cancelar</small>
        </button>
      )}

      {helpChord && (
        <ChordHelpSheet
          chord={helpChord}
          chords={songChords}
          capo={capo}
          concertKey={concertKey}
          onClose={() => setHelpChord(null)}
        />
      )}

      {showMenu && (
        <ActionSheet title={song.title} actions={menu} onClose={() => setShowMenu(false)} />
      )}

      {showSetlist && queue && onNavigateQueue && (
        <LiveSetlistSheet
          title={service?.title || 'Setlist'}
          queue={queue}
          songs={songMap}
          currentKey={concertKey}
          hint={setlistHint && `Si tocas otra canción, ${setlistHint}.`}
          onPick={onNavigateQueue}
          onClose={() => setShowSetlist(false)}
        />
      )}

      {voice.asking && <VoiceDownloadSheet onAnswer={voice.answer} />}

      {showFollowSheet && (
        <FollowSheet
          sessions={liveSessions}
          mine={myGuide}
          following={following}
          onFollow={onFollow}
          lyricsMode={lyricsMode}
          canUseVoice={voice.canFollow}
          onLyricsMode={chooseLyricsMode}
          onClose={() => setShowFollowSheet(false)}
        />
      )}

      {choosingGuide && (
        <ActionSheet
          title="Dirigir en vivo como"
          actions={guides.map((guide) => ({
            icon: Radio,
            title: GUIDE_NAMES[guide],
            detail: liveSessions[guide]?.active
              ? `Reemplazas a ${liveSessions[guide]?.leaderName}`
              : undefined,
            run: () => startDirecting(guide),
          }))}
          onClose={() => setChoosingGuide(false)}
        />
      )}

      {closing === 'final' && service && (
        <FinalSongSheet service={service} onOpenSong={onOpenSong} onClose={() => setClosing(null)} />
      )}
      {closing === 'finish' && service && (
        <FinishServiceSheet service={service} onFinished={onBack} onClose={() => setClosing(null)} />
      )}

      {noteDraft && (
        <NoteSheet
          initial={noteDraft.note}
          personal={pickingNote === 'personal'}
          onSave={pickingNote === 'personal' ? savePersonalNote : saveNote}
          onDelete={
            noteDraft.note
              ? () => (pickingNote === 'personal' ? savePersonalNote(null) : saveNote(null))
              : undefined
          }
          onClose={() => setNoteDraft(null)}
        />
      )}

      {showOrderSheet && (
        <SongOrderSheet
          song={song}
          order={order}
          saveLabel="Guardar orden"
          onSave={handleSaveOrder}
          onClose={() => setShowOrderSheet(false)}
        />
      )}
      {showLabelsSheet && (
        <SongLabelsSheet song={song} onClose={() => setShowLabelsSheet(false)} />
      )}
      {showOriginal && (
        <SongSheetViewer song={song} canEdit={isAdmin} onClose={() => setShowOriginal(false)} />
      )}
      {showAudioSheet && (
        <SongAudioSheet
          link={hasVersion(audio) ? audio.href : ''}
          onSave={handleSaveAudio}
          onClose={() => setShowAudioSheet(false)}
        />
      )}

      {/* Propose Song Arrangement / Chord / Lyric / Key Edit Bottom Sheet */}
      <dialog ref={proposeEditSheetRef} aria-labelledby="propose-edit-title">
        <div className="sheet-handle" />
        <form onSubmit={handleSubmitSongEdit} className="stack">
          <div className="row-between">
            <div>
              <h2 id="propose-edit-title">Proponer arreglo</h2>
              <p className="muted" style={{ margin: '2px 0 0', fontSize: '0.9rem' }}>
                {song.title} · Tono actual en repertorio: <strong>{song.originalKey}</strong>
              </p>
            </div>
            <button
              type="button"
              className="btn btn-sm btn-icon btn-tinted"
              aria-label="Cerrar"
              onClick={() => proposeEditSheetRef.current?.close()}
            >
              <X size={16} />
            </button>
          </div>

          <div className="field">
            <label htmlFor="se-summary">¿Qué cambio propones? *</label>
            <input
              id="se-summary"
              type="text"
              required
              placeholder="Ej. Subir a La (A), corregir acorde del puente o ajustar letra"
              value={editSummaryNote}
              onChange={(e) => setEditSummaryNote(e.target.value)}
            />
          </div>

          <div className="grid-2">
            <div className="field">
              <label htmlFor="se-key">Tonalidad propuesta</label>
              <select
                id="se-key"
                value={editProposedKey}
                onChange={(e) => {
                  const nextKey = e.target.value;
                  setEditProposedKey(nextKey);
                }}
              >
                {MUSICAL_KEYS.map((k) => (
                  <option key={k} value={k}>
                    {k} {k === song.originalKey ? '(actual)' : ''}
                  </option>
                ))}
              </select>
            </div>

            <div className="field">
              <label htmlFor="se-rnotes">Nota de arreglo / ensayo (opcional)</label>
              <input
                id="se-rnotes"
                type="text"
                placeholder="Ej. Bajo entra en C# en el coro"
                value={editRehearsalNotes}
                onChange={(e) => setEditRehearsalNotes(e.target.value)}
              />
            </div>
          </div>

          <div className="field">
            <div className="row-between" style={{ gap: 6, flexWrap: 'wrap' }}>
              <label htmlFor="se-lyrics">Letra y acordes propuestos</label>
              <div className="row-wrap" style={{ gap: 6 }}>
                {editProposedKey !== song.originalKey && (
                  <button
                    type="button"
                    className="btn btn-sm btn-tinted"
                    onClick={() =>
                      setEditLyricsChords(
                        buildTransposedSheetText(
                          editProposedKey,
                          song.lyricsChords,
                          song.originalKey
                        )
                      )
                    }
                  >
                    Transponer acordes a {editProposedKey}
                  </button>
                )}
                <InsertNoteButton textareaId="se-lyrics" onChange={setEditLyricsChords} />
                <button
                  type="button"
                  className="btn btn-sm btn-soft"
                  disabled={!editLyricsChords.trim()}
                  onClick={() => {
                    const { cleaned } = cleanPastedChordSheet(editLyricsChords);
                    setEditLyricsChords(cleaned);
                  }}
                >
                  <Wand2 size={13} /> Limpiar formato
                </button>
              </div>
            </div>
            <textarea
              id="se-lyrics"
              className="mono-input"
              rows={9}
              value={editLyricsChords}
              onChange={(e) => setEditLyricsChords(e.target.value)}
            />
          </div>

          <p className="muted" style={{ margin: 0, fontSize: '0.9rem' }}>
            El líder revisará tu propuesta. Al aceptarla, el cambio se actualizará automáticamente
            en el repertorio y en todos los dispositivos.
          </p>

          <BusyButton
            type="submit"
            className="btn btn-primary btn-block"
            icon={<GitPullRequest size={16} />}
            busy={submittingEdit}
            busyLabel="Enviando propuesta..."
          >
            Enviar arreglo al líder
          </BusyButton>
        </form>
      </dialog>
    </div>
  );
}
