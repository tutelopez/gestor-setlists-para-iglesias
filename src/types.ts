export type UserRole = 'superadmin' | 'admin' | 'musician';
export type UserStatus = 'approved' | 'pending' | 'rejected';
export type SongTempo = 'lenta' | 'rapida';
export type ProposalStatus = 'pending' | 'approved' | 'rejected';

export const MAX_GROUPS_PER_ADMIN = 3;

/** Whoever has it can also direct the lyrics live (see firestore.rules). */
export const MULTIMEDIA_ROLE = 'Sonidista / Multimedia';

export const CREW_ROLES = [
  'Piano',
  'Bajo',
  'Guitarra eléctrica',
  'Guitarra acústica',
  'Batería',
  'Voz principal',
  'Voz de apoyo',
  'Segunda voz de apoyo',
  MULTIMEDIA_ROLE,
] as const;

export const MUSICAL_KEYS = [
  'C', 'C#', 'Db', 'D', 'D#', 'Eb', 'E', 'F', 'F#', 'Gb', 'G', 'G#', 'Ab', 'A', 'A#', 'Bb', 'B',
  'Cm', 'C#m', 'Dm', 'D#m', 'Ebm', 'Em', 'Fm', 'F#m', 'Gm', 'G#m', 'Am', 'A#m', 'Bbm', 'Bm',
] as const;

export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  photoURL?: string;
  role: UserRole;
  status: UserStatus;
  instrument?: string;
  groupIds: string[];
  requestedGroupId?: string;
  createdAt: string;
}

/** Someone a leader added by email, who enters without waiting for approval. */
export interface MemberInvite {
  /** In lower case; it is also the document's id. */
  email: string;
  displayName: string;
  role: 'admin' | 'musician';
  instrument?: string;
  groupId: string;
  invitedByUid: string;
  createdAt: string;
}

export interface WorshipGroup {
  id: string;
  name: string;
  description?: string;
  churchName: string;
  adminId: string;
  memberIds: string[];
  createdAt: string;
}

export interface SongVocalist {
  name: string;
  key: string;
}

export interface Song {
  id: string;
  groupId?: string;
  title: string;
  artist: string;
  originalKey: string;
  preferredKey?: string;
  tempo: SongTempo;
  bpm?: number;
  youtubeUrl?: string;
  rehearsalNotes?: string;
  vocalists?: SongVocalist[]; // Who sings it and in which key; the first one is the usual lead
  tags?: string[]; // Themes, e.g. "Agradecimiento"
  lyricsChords: string;
  sheetPages?: string[]; // The original paper: ids of `songSheets`, in order
  timesPlayed: number;
  lastPlayedAt?: string;
  createdBy: string;
  updatedAt: string;
}

export type CrewConfirmationStatus = 'confirmed' | 'declined' | 'pending';

export interface ServiceSongItem {
  songId: string;
  key: string;
  leadVocal?: string; // Who sings it in this service
  final?: boolean; // Chosen at the moment, after the sermon
  skipped?: boolean; // The service ended without playing it
  order?: string[]; // Parts as they are played in this service, e.g. ["Verso 1", "Coro", "Coro"]
  notes?: string;
}

/** A note that only the person who wrote it can read. */
export interface PersonalNote {
  id: string;
  text: string;
  fixed: boolean; // Its letters are not chords, so they stay the same in every key
  key: string; // Key in which its chords are written
  line: number; // Line of the lyrics it is above
  anchor: string; // Words of that line, to find it again if the lyrics change
}

/** The stretch of a stroke that is on one line of the song. */
export interface StrokeRun {
  line: number; // Line of the lyrics
  anchor: string; // Words of that line, to find it again if the lyrics change
  at: number; // Place along the line that it marks, in letter sizes
  points: string; // "x,y x,y", in hundredths of a letter size from the start and middle of the line
  margin?: boolean; // Part of a stroke over several lines: `points` start wherever the row starts
}

/** Something drawn over the lyrics, that only the person who drew it can see. */
export interface Stroke {
  id: string;
  color: 'red' | 'blue' | 'green' | 'violet';
  width: 'thin' | 'thick' | 'marker';
  runs: StrokeRun[];
}

/** One person's notes and drawings on one song. */
export interface PersonalSongNotes {
  id: string; // `${uid}_${songId}`
  uid: string;
  songId: string;
  notes: PersonalNote[];
  strokes?: Stroke[];
  updatedAt: string;
}

export type ServiceType = 'sunday' | 'event';

export interface ServicePlan {
  id: string;
  groupId: string;
  type?: ServiceType;
  date: string; // YYYY-MM-DD (start date)
  endDate?: string; // Optional YYYY-MM-DD for multi-day special events
  time?: string; // HH:mm e.g. "10:00" or "19:30"
  eventName?: string; // e.g. "Día de Pentecostés", "Semana Santa"
  title: string;
  notes?: string;
  items: ServiceSongItem[];
  crew: Record<string, string>;
  crewConfirmations?: Record<string, CrewConfirmationStatus>;
  autoNotifyEnabled?: boolean;
  reminderSentAt?: string;
  leaderSummarySentAt?: string;
  pendingNudgeSentAt?: string;
  vocalWarmupSentAt?: string;
  finishedAt?: string; // When it was closed, by a leader or by the scheduler
  reopenedAt?: string;
  countedSongIds?: string[]; // Songs whose timesPlayed already includes this service
  updatedAt: string;
}

export interface SongProposal {
  id: string;
  groupId: string;
  targetServiceDate: string; // Next Sunday YYYY-MM-DD
  songId?: string;
  title: string;
  artist: string;
  suggestedKey: string;
  tempo: SongTempo;
  youtubeUrl?: string;
  note?: string;
  proposedByUid: string;
  proposedByName: string;
  status: ProposalStatus;
  votes?: string[];
  reviewedByUid?: string;
  reviewedAt?: string;
  createdAt: string;
}

export interface ChurchSettings {
  churchName: string;
  subtitle: string;
  logoUrl?: string;
  accentColor?: string;
  updatedAt: string;
}

export interface SongAnalysis {
  chords: string[];
  chordCount: number;
  estimatedKey: string | null;
  sections: string[];
  chordLines: number;
  lyricLines: number;
  estimatedMinutes: number;
  hasChords: boolean;
}

/** Who can direct the team live, each on their own. */
export type LiveGuide = 'leader' | 'media';

export interface LiveSession {
  groupId: string;
  active: boolean;
  /** Whoever directs: a leader, or someone from multimedia in their own session. */
  leaderUid: string;
  leaderName: string;
  /** The device that directs, because the same person can have the app open in another one. */
  device?: string;
  serviceId?: string;
  songId: string;
  songKey: string;
  songIndex: number;
  /** Place of the lyrics: a line of the song as it is saved, or -1 for the top. */
  line?: number;
  /** Which time that line appears, when the order of the service repeats its part. */
  nth?: number;
  /** A part someone tapped, or the sheet sliding by hand or with the voice. */
  via?: 'section' | 'scroll' | 'voice';
  updatedAt: string;
}

export type NotificationAudience = 'all' | 'leaders' | 'uids';

export type NotificationCategory =
  | 'manual'
  | 'service_1h'
  | 'rehearsal_2h'
  | 'leader_decline'
  | 'leader_access_request'
  | 'leader_new_proposal'
  | 'leader_summary'
  | 'musician_assigned'
  | 'musician_proposal_feedback'
  | 'musician_pending_nudge'
  | 'musician_vocal_warmup'
  | 'all_setlist_published'
  | 'all_rehearsal_override'
  | 'all_new_study_song'
  | 'all_live_stage'
  | 'all_weekly_song_updated';

export interface LeaderNotification {
  id: string;
  groupId: string; // groupId or 'all'
  title: string;
  body: string;
  senderUid: string;
  senderName: string;
  targetAudience?: NotificationAudience;
  targetUids?: string[];
  category?: NotificationCategory;
  /** The service it is about: tapping the notice opens it. */
  serviceId?: string;
  createdAt: string;
}

export interface GroupNotificationPrefs {
  groupId: string;
  quietHoursEnabled: boolean;
  quietStart: string; // HH:mm e.g. "23:00"
  quietEnd: string; // HH:mm e.g. "08:00"
  leaderDeclineAlerts: boolean;
  leaderAccessRequests: boolean;
  leaderNewProposals: boolean;
  leaderPreSummary: boolean;
  musicianAssignment: boolean;
  musicianProposalFeedback: boolean;
  musicianPendingNudge: boolean;
  musicianVocalWarmup: boolean;
  allSetlistPublished: boolean;
  allRehearsalOverride: boolean;
  allNewStudySong: boolean;
  allLiveStage: boolean;
  allWeeklySongUpdated: boolean;
  updatedAt: string;
}

export interface PushTokenRecord {
  id: string;
  uid: string;
  token: string;
  groupId?: string;
  platform?: string;
  /** "Silenciar recordatorios" is on in this device. */
  muteReminders?: boolean;
  updatedAt: string;
}

export const WEEKDAY_NAMES = [
  'Domingo',
  'Lunes',
  'Martes',
  'Miércoles',
  'Jueves',
  'Viernes',
  'Sábado',
] as const;

export type RehearsalAttendanceStatus = 'going' | 'late' | 'cant';

export interface RehearsalAttendee {
  name: string;
  instrument?: string;
  status: RehearsalAttendanceStatus;
  updatedAt: string;
}

export interface RehearsalConfig {
  groupId: string;
  weekday: number; // 0 = Domingo .. 6 = Sábado (default 6 = Sábado)
  time: string; // HH:mm e.g. "18:30"
  notes?: string;
  overrideOriginalDate?: string; // YYYY-MM-DD of regular day being moved once
  overrideNewDate?: string; // YYYY-MM-DD of one-time replacement rehearsal
  overrideNewTime?: string; // Optional HH:mm for the one-time override
  overrideReason?: string;
  autoNotifyEnabled: boolean; // 2 hours before rehearsal
  lastReminderForDate?: string;
  lastLeaderSummaryForDate?: string;
  attendanceDate?: string; // YYYY-MM-DD of the rehearsal these RSVPs belong to
  attendance?: Record<string, RehearsalAttendee>;
  updatedAt: string;
}

export type RehearsalSongKind = 'new_song' | 'repertoire_practice';
/** 'proposed' until the leader accepts it ('studying') or not ('rejected'). */
export type RehearsalSongStatus =
  | 'proposed'
  | 'studying'
  | 'promoted'
  | 'practiced'
  | 'rejected';

export interface RehearsalSong {
  id: string;
  groupId: string;
  kind: RehearsalSongKind;
  songId?: string;
  title: string;
  artist: string;
  suggestedKey: string;
  tempo: SongTempo;
  bpm?: number;
  youtubeUrl?: string;
  rehearsalNotes?: string;
  lyricsChords: string;
  note?: string;
  rehearsalDate: string; // YYYY-MM-DD
  postponedCount: number;
  status: RehearsalSongStatus;
  votes?: string[];
  studiedByUids?: string[];
  proposedByUid: string;
  proposedByName: string;
  createdAt: string;
  updatedAt: string;
}

export type SongEditStatus = 'pending' | 'accepted' | 'rejected';

export interface SongEditProposal {
  id: string;
  groupId: string;
  songId: string;
  songTitle: string;
  proposedByUid: string;
  proposedByName: string;
  originalKey: string;
  proposedKey: string;
  originalRehearsalNotes?: string;
  proposedRehearsalNotes?: string;
  originalLyricsChords: string;
  proposedLyricsChords: string;
  summaryNote: string;
  status: SongEditStatus;
  reviewedByUid?: string;
  reviewedAt?: string;
  createdAt: string;
}

/** Dates when a member can't serve. Only that member and the leaders can read it. */
export interface Unavailability {
  id: string;
  uid: string;
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD, same as startDate for a single day
  reason?: string;
  createdAt: string;
}
