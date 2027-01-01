import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  type User as FirebaseUser,
} from 'firebase/auth';
import {
  arrayRemove,
  arrayUnion,
  clearIndexedDbPersistence,
  collection,
  deleteField,
  doc,
  FieldPath,
  getDoc,
  getDocFromCache,
  getDocs,
  increment,
  onSnapshot,
  query,
  runTransaction,
  terminate,
  waitForPendingWrites,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  deleteDoc,
  onWriteOverdue,
  setDoc,
  setWritesOffline,
  untilSavedOrOffline,
  updateDoc,
} from '../lib/firestoreWrites';
import { countChange, sessionsOf, withFinalSong, withSkipped } from '../lib/closing';
import { recoveredService, recoveredSong, type BackupCopy } from '../lib/backups';
import { guidesOf, isDirecting, liveSessionId, thisDevice, TOP, type LivePlace, type LiveSessions } from '../lib/live';
import { pagesForComingServices, type NewSheetPage } from '../lib/sheetPages';
import { deletePage, forgetPages, keepPages, savePage } from '../lib/sheetStore';
import { useLiveSession } from '../lib/useLiveSession';
import { auth, db, googleProvider, isFirebaseConfigured } from '../lib/firebase';
import { buildSeedData, SUPERADMIN_EMAIL } from '../lib/seed';
import {
  afterFailure,
  afterSignUp,
  emailWait,
  loadGuard,
  saveGuard,
  signInWait,
  signUpWait,
  waitLabel,
} from '../lib/signInGuard';
import { getSemitoneDiff, parseAndTransposeLyrics } from '../lib/chords';
import {
  cleanVocalists,
  findVocalist,
  leadsToReplace,
  matchUsersByName,
  MAX_TAGS,
  songsByLead,
  splitPeople,
  uniqueNames,
  withLeadVocal,
} from '../lib/vocals';
import {
  deviceRecordId,
  outdatedRecords,
  rememberDeviceId,
  savedDeviceId,
} from '../lib/pushDevices';
import { keepAnswers } from '../lib/unavailability';
import {
  groupsOnApproval,
  hearsGroup,
  isOldInvite,
  receivesLeaderNotices,
  soundsWhenMuted,
} from '../lib/members';
import { withOrder } from '../lib/songOrder';
import {
  fromSundayProposal,
  isForNextRehearsal,
  listNotice,
  missingForSetlist,
  notInRehearsal,
  turnAfter,
  withRehearsed,
  type RehearsalSongInput,
} from '../lib/rehearsal';
import { getNextRehearsalOccurrence, getNextSundayISO, toISODate, type ComputedNextRehearsal } from '../lib/dates';
import {
  CREW_ROLES,
  MAX_GROUPS_PER_ADMIN,
  type ChurchSettings,
  type CrewConfirmationStatus,
  type GroupNotificationPrefs,
  type LeaderNotification,
  type MemberInvite,
  type LiveGuide,
  type LiveSession,
  type NotificationAudience,
  type NotificationCategory,
  type PersonalNote,
  type PersonalSongNotes,
  type Stroke,
  type PushTokenRecord,
  type RehearsalAttendanceStatus,
  type RehearsalAttendee,
  type RehearsalConfig,
  type RehearsalSong,
  type RehearsalSongKind,
  type ServicePlan,
  type ServiceSongItem,
  type ServiceType,
  type Song,
  type SongEditProposal,
  type SongProposal,
  type SongTempo,
  type Unavailability,
  type UserProfile,
  type UserRole,
  type WorshipGroup,
} from '../types';
import {
  getNotificationPermission,
  requestPushSubscription,
  showDeviceNotification,
  subscribeForegroundFcm,
} from '../lib/push';
import { APP_NAME, DEFAULT_LOGO } from '../lib/brand';
import { reconnect, reconnectOnReturn } from '../lib/reconnect';
import { noticeUrl } from '../lib/whatsapp';

const STORAGE_KEY = 'ipc_setlists_state_v1';
const DEMO_USER_KEY = 'ipc_demo_uid_v1';
const SETTINGS_KEY = 'ipc_church_settings_v1';
/** What a new person chose in the sign-up form, kept until they confirm their email. */
const SIGNUP_KEY = 'ipc_signup_v1';

const DEFAULT_CHURCH_SETTINGS: ChurchSettings = {
  churchName: 'Iglesia Puerta del Cielo',
  subtitle: 'Alabanza y Adoración · Gestor de Setlists',
  logoUrl: DEFAULT_LOGO,
  accentColor: '',
  updatedAt: '',
};

interface LocalStore {
  users: UserProfile[];
  groups: WorshipGroup[];
  songs: Song[];
  services: ServicePlan[];
  proposals: SongProposal[];
  rehearsalConfigs?: RehearsalConfig[];
  rehearsalSongs?: RehearsalSong[];
  songEdits?: SongEditProposal[];
  personalNotes?: PersonalSongNotes[];
  notificationPrefs?: GroupNotificationPrefs[];
  unavailability?: Unavailability[];
  invites?: MemberInvite[];
}

export type MemberChanges = Partial<Pick<UserProfile, 'instrument' | 'groupIds' | 'role'>>;

export function buildDefaultNotificationPrefs(groupId: string): GroupNotificationPrefs {
  return {
    groupId,
    quietHoursEnabled: true,
    quietStart: '23:00',
    quietEnd: '08:00',
    leaderDeclineAlerts: true,
    leaderAccessRequests: true,
    leaderNewProposals: true,
    leaderPreSummary: true,
    musicianAssignment: true,
    musicianProposalFeedback: true,
    musicianPendingNudge: true,
    musicianVocalWarmup: true,
    allSetlistPublished: true,
    allRehearsalOverride: true,
    allNewStudySong: true,
    allLiveStage: true,
    allWeeklySongUpdated: true,
    updatedAt: '',
  };
}

const CATEGORY_TO_PREF_KEY: Partial<
  Record<NotificationCategory, keyof Omit<GroupNotificationPrefs, 'groupId' | 'quietStart' | 'quietEnd' | 'updatedAt'>>
> = {
  leader_decline: 'leaderDeclineAlerts',
  leader_access_request: 'leaderAccessRequests',
  leader_new_proposal: 'leaderNewProposals',
  leader_summary: 'leaderPreSummary',
  musician_assigned: 'musicianAssignment',
  musician_proposal_feedback: 'musicianProposalFeedback',
  musician_pending_nudge: 'musicianPendingNudge',
  musician_vocal_warmup: 'musicianVocalWarmup',
  all_setlist_published: 'allSetlistPublished',
  all_rehearsal_override: 'allRehearsalOverride',
  all_new_study_song: 'allNewStudySong',
  all_live_stage: 'allLiveStage',
  all_weekly_song_updated: 'allWeeklySongUpdated',
};

function isLocalQuietHoursNow(prefs: GroupNotificationPrefs): boolean {
  if (!prefs.quietHoursEnabled) return false;
  const parse = (s: string, fb: number) => {
    const [h, m] = (s || '').split(':').map(Number);
    return Number.isNaN(h) || Number.isNaN(m) ? fb : h * 60 + m;
  };
  const start = parse(prefs.quietStart, 23 * 60);
  const end = parse(prefs.quietEnd, 8 * 60);
  const now = new Date();
  const cur = now.getHours() * 60 + now.getMinutes();
  if (start === end) return false;
  return start > end ? cur >= start || cur < end : cur >= start && cur < end;
}

function isNotificationForUser(n: LeaderNotification, user: UserProfile | null): boolean {
  if (!user) return false;
  const audience = n.targetAudience || 'all';
  if (audience === 'leaders') {
    return receivesLeaderNotices(user, n.groupId);
  }
  if (audience === 'uids') {
    return Array.isArray(n.targetUids) && n.targetUids.includes(user.uid);
  }
  return true;
}

/**
 * Whether a notice shows up on this person's device while the app is open. The bell also lists
 * the notices of any other group they choose to look at, but those don't interrupt them.
 */
function alertsUser(n: LeaderNotification, user: UserProfile | null): boolean {
  if (!user || !isNotificationForUser(n, user)) return false;
  return n.targetAudience === 'uids' || hearsGroup(user, n.groupId || 'all');
}

function loadLocalStore(): LocalStore {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as LocalStore;
      if (parsed && Array.isArray(parsed.songs) && Array.isArray(parsed.groups)) {
        return parsed;
      }
    }
  } catch {
    // ignore storage errors
  }
  return buildSeedData();
}

function saveLocalStore(store: LocalStore) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
  } catch {
    // ignore storage errors
  }
}

export interface RegisterPayload {
  email: string;
  password: string;
  displayName: string;
  role: 'admin' | 'musician';
  instrument?: string;
  requestedGroupId?: string;
}

/** Without the server for this long, the app says so. */
const OFFLINE_NOTICE_DELAY_MS = 4000;
const RECONNECT_EVERY_MS = 20000;

/**
 * The server looks every 15 minutes and sends its reminders 60 to 75 (service) and 120 to 135
 * (rehearsal) minutes before. The app waits longer than that, or people would get both.
 */
const LOCAL_SERVICE_REMINDER_MINS = 40;
const LOCAL_REHEARSAL_REMINDER_MINS = 100;

export interface AppContextValue {
  mode: 'firebase' | 'demo';
  loading: boolean;
  /** What the person waits for while the session starts or ends; null the rest of the time. */
  sessionStep: string | null;
  /** The songs, groups and services arrived: until then, an empty list means nothing. */
  dataReady: boolean;
  /** No connection to the server: the app shows what this device saved. */
  offline: boolean;
  currentUser: UserProfile | null;
  users: UserProfile[];
  groups: WorshipGroup[];
  songs: Song[];
  services: ServicePlan[];
  proposals: SongProposal[];
  activeGroupId: string;
  setActiveGroupId: (id: string) => void;
  activeGroup: WorshipGroup | null;
  nextSundayISO: string;
  toast: { message: string; type: 'ok' | 'err' | 'info' } | null;
  showToast: (message: string, type?: 'ok' | 'err' | 'info') => void;

  // Auth
  loginWithGoogle: (intendedRole: 'admin' | 'musician', requestedGroupId?: string) => Promise<void>;
  loginWithEmail: (email: string, password: string) => Promise<void>;
  registerWithEmail: (payload: RegisterPayload) => Promise<void>;
  resetPassword: (email: string) => Promise<void>;
  /** Email of a new account that still has to confirm it; without that it can't ask to join. */
  unverifiedEmail: string | null;
  resendVerification: () => Promise<void>;
  /** Looks again, and lets the person in once the email is confirmed. */
  checkEmailVerified: () => Promise<boolean>;
  loginDemoAs: (role: UserRole) => void;
  logout: () => Promise<void>;

  // Groups (limit 3 per admin)
  createGroup: (name: string, description: string, churchName?: string) => Promise<boolean>;
  updateGroup: (groupId: string, name: string, description: string) => Promise<boolean>;
  /** Its services go to the group `moveServicesTo`; without it, they are deleted too. */
  deleteGroup: (groupId: string, moveServicesTo?: string) => Promise<boolean>;
  /** Adds the person to a group they were invited to with a link. */
  joinGroup: (groupId: string) => Promise<boolean>;
  /** Someone still waiting for approval opened a group's link: that is the one they ask for. */
  requestGroup: (groupId: string) => Promise<boolean>;

  // Users & Access Requests
  /** Lets in someone who asked to join, or someone who had lost their access. */
  approveUser: (uid: string) => Promise<void>;
  rejectUser: (uid: string) => Promise<void>;
  updateMember: (uid: string, changes: MemberChanges) => Promise<boolean>;
  removeMemberAccess: (uid: string) => Promise<boolean>;
  inviteMember: (invite: Omit<MemberInvite, 'invitedByUid' | 'createdAt'>) => Promise<boolean>;
  deleteInvite: (email: string) => Promise<void>;
  /** Removes a profile made by the old way of adding members, which nobody can sign in to. */
  deleteOldInvite: (uid: string) => Promise<void>;

  // Songs
  saveSong: (song: Omit<Song, 'id' | 'createdBy' | 'updatedAt' | 'timesPlayed'> & { id?: string }) => Promise<Song>;
  deleteSong: (songId: string) => Promise<void>;
  updateSongKey: (songId: string, newKey: string) => Promise<void>;
  /** Changes only the lyrics, from the latest saved version of them. */
  updateSongLyrics: (songId: string, change: (lyricsChords: string) => string) => Promise<void>;
  /** Link to the version the team learns; an empty one removes it. */
  saveSongAudio: (songId: string, link: string) => Promise<void>;
  /** The original paper of a song (see lib/sheetStore.ts). */
  addSheetPages: (songId: string, pages: NewSheetPage[]) => Promise<void>;
  /** Without `replacement` it is only removed. */
  removeSheetPage: (songId: string, pageId: string, replacement?: NewSheetPage) => Promise<void>;
  importSongsBatch: (items: Array<{ title: string; artist: string; originalKey: string; tempo: SongTempo; lyricsChords: string }>) => Promise<number>;

  // Services / Setlists & Special Events
  saveServicePlan: (
    plan: ServicePlan,
    options?: { notifySetlist?: boolean }
  ) => Promise<void>;
  replaceLeadVocal: (serviceId: string, itemIndex: number, name: string) => Promise<void>;
  /** Parts of a song as they are played in one service; none means as the song is written. */
  saveSongOrder: (serviceId: string, itemIndex: number, order?: string[]) => Promise<void>;
  nudgeUnconfirmedCrew: (serviceId: string) => Promise<number>;
  deleteServicePlan: (serviceId: string) => Promise<void>;
  createEventPlans: (payload: {
    type: ServiceType;
    title: string;
    eventName?: string;
    startDate: string;
    endDate?: string;
    time: string;
    notes?: string;
    autoNotifyEnabled: boolean;
    splitMultiDay: boolean;
  }) => Promise<number>;
  /** Closes a service: ends its live sessions and counts its songs. False if it wasn't saved. */
  finishService: (serviceId: string, skipped: number[]) => Promise<boolean>;
  reopenService: (serviceId: string) => Promise<void>;
  /** Adds the song chosen for the end; returns the new setlist, or null if it wasn't saved. */
  addFinalSong: (
    serviceId: string,
    item: ServiceSongItem,
    replace: boolean
  ) => Promise<ServiceSongItem[] | null>;
  toggleCrewConfirmation: (
    serviceId: string,
    role: string | string[],
    status: CrewConfirmationStatus
  ) => Promise<void>;

  // Dates when members can't serve: a musician gets only their own, a leader everyone's
  unavailability: Unavailability[];
  invites: MemberInvite[];
  /** False when it could not be saved. */
  addUnavailability: (entry: {
    startDate: string;
    endDate: string;
    reason?: string;
  }) => Promise<boolean>;
  deleteUnavailability: (id: string) => Promise<void>;

  // Live Stage Mode (Follow the Leader)
  liveSessions: LiveSessions;
  broadcastLiveStage: (
    guide: LiveGuide,
    payload: {
      songId: string;
      songKey: string;
      songIndex: number;
      serviceId?: string;
      place?: LivePlace;
      via?: LiveSession['via'];
    }
  ) => Promise<void>;
  stopLiveStage: (guide: LiveGuide) => Promise<void>;

  // Proposals
  /** Songs waiting for the leader's answer, and those not accepted. */
  songProposals: RehearsalSong[];
  acceptSongProposal: (id: string) => Promise<void>;
  rejectSongProposal: (id: string) => Promise<void>;
  toggleSongProposalVote: (id: string) => Promise<void>;
  deleteSongProposal: (id: string) => Promise<void>;

  // Church Branding / SaaS Settings
  churchSettings: ChurchSettings;
  updateChurchSettings: (settings: Omit<ChurchSettings, 'updatedAt'>) => Promise<void>;

  // Mobile Push Notifications & Leader Custom Announcements
  notifications: LeaderNotification[];
  unreadNotificationsCount: number;
  pushPermission: NotificationPermission | 'unsupported';
  registeredTokensCount: number;
  enableMobilePush: () => Promise<void>;
  sendLeaderNotification: (payload: {
    title: string;
    body: string;
    groupId: string;
  }) => Promise<{ dispatched: number; mode: string }>;
  deleteNotification: (id: string) => Promise<void>;
  markNotificationsRead: () => void;
  notificationPrefs: GroupNotificationPrefs;
  saveNotificationPrefs: (
    patch: Omit<GroupNotificationPrefs, 'groupId' | 'updatedAt'>
  ) => Promise<void>;
  deviceMuteAutoAlerts: boolean;
  setDeviceMuteAutoAlerts: (mute: boolean) => void;

  // Weekly Rehearsal & New-Song Study Pipeline
  rehearsalConfig: RehearsalConfig;
  nextRehearsal: ComputedNextRehearsal;
  rehearsalSongs: RehearsalSong[];
  saveRehearsalConfig: (patch: {
    weekday: number;
    time: string;
    notes?: string;
    autoNotifyEnabled: boolean;
    overrideOriginalDate?: string;
    overrideNewDate?: string;
    overrideNewTime?: string;
    overrideReason?: string;
  }) => Promise<void>;
  proposeRehearsalSong: (payload: RehearsalSongInput) => Promise<void>;
  /** Adds several songs with a single notice. False if some could not be saved. */
  proposeRehearsalList: (payloads: RehearsalSongInput[]) => Promise<boolean>;
  updateRehearsalSongDraft: (
    id: string,
    patch: {
      title: string;
      artist: string;
      suggestedKey: string;
      tempo: SongTempo;
      bpm?: number;
      youtubeUrl?: string;
      rehearsalNotes?: string;
      lyricsChords: string;
      note?: string;
    }
  ) => Promise<void>;
  toggleRehearsalSongVote: (id: string) => Promise<void>;
  toggleRehearsalSongStudied: (id: string) => Promise<void>;
  setRehearsalAttendance: (status: RehearsalAttendanceStatus) => Promise<void>;
  promoteRehearsalSongToRepertoire: (id: string) => Promise<void>;
  /** Adds the ready songs to a service and leaves the rest for the next rehearsal. */
  moveRehearsalToService: (
    plan: ServicePlan,
    readyIds: string[],
    laterIds: string[],
    notify: boolean
  ) => Promise<boolean>;
  markRehearsalPracticeDone: (id: string) => Promise<void>;
  postponeRehearsalSong: (id: string) => Promise<void>;
  deleteRehearsalSong: (id: string) => Promise<void>;

  /** The current user's own notes; nobody else can read them. */
  personalNotes: PersonalSongNotes[];
  savePersonalNotes: (songId: string, notes: PersonalNote[]) => Promise<void>;
  /** `change` gets what is saved now, which may have come from another device. */
  saveStrokes: (songId: string, change: (saved: Stroke[]) => Stroke[]) => Promise<void>;

  // Song Arrangement / Chord / Lyric Edits Proposed by Musicians
  songEdits: SongEditProposal[];
  proposeSongEdit: (payload: {
    songId: string;
    proposedKey: string;
    proposedRehearsalNotes?: string;
    proposedLyricsChords: string;
    summaryNote: string;
  }) => Promise<void>;
  acceptSongEdit: (editId: string) => Promise<void>;
  rejectSongEdit: (editId: string) => Promise<void>;
  deleteSongEdit: (editId: string) => Promise<void>;

  // Backup & Seed
  exportBackupJSON: () => string;
  importBackupJSON: (json: string) => Promise<void>;
  /** The automatic copies, newest first, each named by its moment. */
  listAutoBackups: () => Promise<string[]>;
  readAutoBackup: (id: string) => Promise<BackupCopy>;
  /** Saves these songs and services as they were in a copy; the rest stays as it is today. */
  recoverFromBackup: (what: { songs?: Song[]; services?: ServicePlan[] }) => Promise<void>;
  seedInitialChurchData: () => Promise<void>;
}

const AppContext = createContext<AppContextValue | null>(null);

function makeId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

function stripUndefined<T extends object>(obj: T): T {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined) out[k] = v;
  }
  return out as T;
}

const ENTERING = 'Entrando...';

const WRONG_PASSWORD_CODES = [
  'auth/invalid-credential',
  'auth/wrong-password',
  'auth/user-not-found',
];

function authErrorCode(err: unknown): string {
  return (err as { code?: string })?.code || '';
}

function readSignupChoices(email: string): Partial<UserProfile> {
  try {
    const saved = JSON.parse(localStorage.getItem(SIGNUP_KEY) || '{}');
    return saved.email === email.toLowerCase() ? saved.choices : {};
  } catch {
    return {};
  }
}

function formatAuthError(err: unknown): string {
  const code = authErrorCode(err);
  switch (code) {
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Correo o contraseña incorrectos. Si te registraste con Google, usa el botón "Continuar con cuenta de Google".';
    case 'auth/email-already-in-use':
      return 'Ese correo ya está registrado. Cambia a "Ya tengo cuenta" o entra con Google.';
    case 'auth/weak-password':
    case 'auth/password-does-not-meet-requirements':
      return 'Esa contraseña es fácil de adivinar. Usa una más larga.';
    case 'auth/invalid-email':
      return 'Revisa el correo: parece mal escrito.';
    case 'auth/too-many-requests':
      return 'Hubo demasiados intentos. Espera unos minutos y vuelve a probar.';
    case 'auth/user-disabled':
      return 'Esta cuenta está desactivada. Comunícate con el líder de alabanza.';
    case 'auth/network-request-failed':
      return 'No hay conexión. Revisa tu internet e intenta de nuevo.';
    case 'auth/popup-blocked':
      return 'El navegador bloqueó la ventana de Google. Permite las ventanas emergentes e intenta de nuevo.';
    case 'auth/unauthorized-domain':
      return 'Dominio no autorizado en Firebase Auth. Agrégalo en Authentication → Settings → Authorized domains.';
    case 'auth/popup-closed-by-user':
      return 'Se cerró la ventana de Google antes de completar el ingreso.';
    default:
      console.warn('Error al autenticar:', err);
      return 'No se pudo completar el ingreso. Intenta de nuevo.';
  }
}

/** Firestore takes up to 500 writes at a time. */
const SERVICES_PER_BATCH = 400;

/** How far back the bell goes. */
const NOTICE_DAYS = 30;

/** Without these, the first screen can't be drawn. */
const MAIN_COLLECTIONS = ['groups', 'songs', 'services'] as const;
type MainCollection = (typeof MAIN_COLLECTIONS)[number];

interface ProfileResult {
  profile: UserProfile;
  /** The account is new: its profile was just created. */
  created: boolean;
}

/** Null when the account is new and its email is not confirmed yet: it gets no profile. */
async function loadOrCreateProfile(
  fbUser: FirebaseUser,
  signupChoices: Partial<UserProfile>
): Promise<ProfileResult | null> {
  const userRef = doc(db!, 'users', fbUser.uid);
  const snap = await getDoc(userRef);
  if (snap.exists()) return { profile: snap.data() as UserProfile, created: false };

  if (!fbUser.emailVerified) return null;
  // The session may be from before the email was confirmed, and the rules look at that
  await fbUser.getIdToken(true);

  const email = fbUser.email || '';
  const choices = { ...readSignupChoices(email), ...signupChoices };
  const inviteRef = email ? doc(db!, 'invites', email.toLowerCase()) : null;
  const inviteSnap = inviteRef ? await getDoc(inviteRef).catch(() => null) : null;
  const invite = inviteSnap?.exists() ? (inviteSnap.data() as MemberInvite) : null;

  const profile = stripUndefined<UserProfile>({
    uid: fbUser.uid,
    email,
    displayName:
      invite?.displayName ||
      choices.displayName ||
      fbUser.displayName ||
      email.split('@')[0] ||
      'Usuario',
    photoURL: fbUser.photoURL || undefined,
    role: invite?.role || choices.role || 'musician',
    status: invite ? 'approved' : 'pending',
    instrument: invite?.instrument || choices.instrument,
    groupIds: invite ? [invite.groupId] : [],
    requestedGroupId: invite?.groupId || choices.requestedGroupId,
    createdAt: new Date().toISOString(),
  });
  await setDoc(userRef, profile);
  if (invite) await deleteDoc(inviteRef!).catch(() => {}); // Already used
  try {
    localStorage.removeItem(SIGNUP_KEY);
  } catch {
    // ignore
  }
  return { profile, created: true };
}

function emptyCrew(): Record<string, string> {
  const crew: Record<string, string> = {};
  for (const role of CREW_ROLES) crew[role] = '—';
  return crew;
}

export function AppProvider({ children }: { children: React.ReactNode }) {
  const mode = isFirebaseConfigured ? 'firebase' : 'demo';
  const [loading, setLoading] = useState(true);
  const [sessionStep, setSessionStep] = useState<string | null>(null);
  const [arrived, setArrived] = useState<string[]>([]);
  const markArrived = (name: MainCollection) =>
    setArrived((prev) => (prev.includes(name) ? prev : [...prev, name]));
  const dataReady = mode === 'demo' || MAIN_COLLECTIONS.every((name) => arrived.includes(name));
  const [browserOffline, setBrowserOffline] = useState(() => !navigator.onLine);
  const [serverUnreachable, setServerUnreachable] = useState(false);
  const offline = mode === 'firebase' && (browserOffline || serverUnreachable);
  const [store, setStore] = useState<LocalStore>(() =>
    isFirebaseConfigured
      ? { users: [], groups: [], songs: [], services: [], proposals: [] }
      : loadLocalStore()
  );
  const [currentUserUid, setCurrentUserUid] = useState<string | null>(() => {
    if (isFirebaseConfigured) return null;
    try {
      return localStorage.getItem(DEMO_USER_KEY);
    } catch {
      return null;
    }
  });
  const [activeGroupId, setActiveGroupId] = useState<string>('');
  const [notifications, setNotifications] = useState<LeaderNotification[]>([]);
  const [pushTokens, setPushTokens] = useState<PushTokenRecord[]>([]);
  const [pushPermission, setPushPermission] = useState<NotificationPermission | 'unsupported'>(() =>
    getNotificationPermission()
  );
  const [lastReadAt, setLastReadAt] = useState<string>(() => {
    try {
      return localStorage.getItem('ipc_notif_last_read') || '';
    } catch {
      return '';
    }
  });
  const mountTimeRef = React.useRef<string>(new Date().toISOString());
  const seenNotifIdsRef = React.useRef<Set<string>>(new Set());
  const [deviceMuteAutoAlerts, setDeviceMuteAutoAlertsState] = useState<boolean>(() => {
    try {
      return localStorage.getItem('ipc_device_mute_auto_v1') === '1';
    } catch {
      return false;
    }
  });
  const setDeviceMuteAutoAlerts = (mute: boolean) => {
    setDeviceMuteAutoAlertsState(mute);
    try {
      if (mute) localStorage.setItem('ipc_device_mute_auto_v1', '1');
      else localStorage.removeItem('ipc_device_mute_auto_v1');
    } catch {
      // ignore
    }
  };
  const [churchSettings, setChurchSettings] = useState<ChurchSettings>(() => {
    try {
      const raw = localStorage.getItem(SETTINGS_KEY);
      if (raw) return { ...DEFAULT_CHURCH_SETTINGS, ...(JSON.parse(raw) as Partial<ChurchSettings>) };
    } catch {
      // ignore
    }
    return DEFAULT_CHURCH_SETTINGS;
  });
  const [toast, setToast] = useState<{ message: string; type: 'ok' | 'err' | 'info' } | null>(null);

  // Apply custom church accent color dynamically
  useEffect(() => {
    const root = document.documentElement;
    if (churchSettings.accentColor) {
      root.style.setProperty('--accent', churchSettings.accentColor);
      root.style.setProperty('--accent-strong', churchSettings.accentColor);
      root.style.setProperty('--accent-on', '#ffffff');
      root.style.setProperty(
        '--accent-text',
        `light-dark(${churchSettings.accentColor}, color-mix(in srgb, ${churchSettings.accentColor} 45%, white))`
      );
    } else {
      for (const name of ['--accent', '--accent-strong', '--accent-on', '--accent-text']) {
        root.style.removeProperty(name);
      }
    }
    document.title = `${APP_NAME} · ${churchSettings.churchName}`;
  }, [churchSettings]);

  // Listen to public churchSettings/default in Firebase mode
  useEffect(() => {
    if (mode !== 'firebase' || !db) return;
    const unsub = onSnapshot(
      doc(db, 'churchSettings', 'default'),
      (snap) => {
        if (snap.exists()) {
          setChurchSettings({
            ...DEFAULT_CHURCH_SETTINGS,
            ...(snap.data() as ChurchSettings),
          });
        }
      },
      (err) => console.warn('ChurchSettings listener:', err.message)
    );
    return () => unsub();
  }, [mode]);

  const nextSundayISO = useMemo(() => getNextSundayISO(), []);

  const showToast = (message: string, type: 'ok' | 'err' | 'info' = 'ok') => {
    setToast({ message, type });
  };

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 3800);
    return () => clearTimeout(t);
  }, [toast]);

  // Persist local store in demo mode
  useEffect(() => {
    if (mode === 'demo') {
      saveLocalStore(store);
    }
  }, [mode, store]);

  useEffect(() => {
    const update = () => setBrowserOffline(!navigator.onLine);
    window.addEventListener('online', update);
    window.addEventListener('offline', update);
    return () => {
      window.removeEventListener('online', update);
      window.removeEventListener('offline', update);
    };
  }, []);

  useEffect(() => setWritesOffline(offline), [offline]);
  useEffect(() => onWriteOverdue(setServerUnreachable), []);

  // Firestore waits longer and longer between attempts, up to a minute; during a service
  // that is too long, so this starts the connection again
  useEffect(() => {
    const database = db;
    if (!serverUnreachable || browserOffline || !database) return;
    const id = window.setInterval(() => {
      reconnect(database).catch(() => {});
    }, RECONNECT_EVERY_MS);
    return () => window.clearInterval(id);
  }, [serverUnreachable, browserOffline]);

  useEffect(() => (db ? reconnectOnReturn(db) : undefined), []);

  // The device can have Wi-Fi while the server is down: the settings document, which anyone
  // can read, tells whether what we see comes from the server or from this device
  useEffect(() => {
    if (mode !== 'firebase' || !db) return;
    let timer: number | undefined;
    const unsub = onSnapshot(
      doc(db, 'churchSettings', 'default'),
      { includeMetadataChanges: true },
      (snap) => {
        window.clearTimeout(timer);
        if (!snap.metadata.fromCache) setServerUnreachable(false);
        // Every start and reconnection passes through the saved copy for a moment
        else timer = window.setTimeout(() => setServerUnreachable(true), OFFLINE_NOTICE_DELAY_MS);
      },
      () => {}
    );
    return () => {
      window.clearTimeout(timer);
      unsub();
    };
  }, [mode]);

  // Signing in and the auth listener both need the profile of a new account: it is created
  // once, with what the person chose in the form, and both wait for the same one
  const signupChoices = React.useRef<Partial<UserProfile>>({});
  const profileRequest = React.useRef<{
    uid: string;
    result: Promise<ProfileResult | null>;
  } | null>(null);
  const [unverifiedEmail, setUnverifiedEmail] = useState<string | null>(null);

  const ensureProfile = (fbUser: FirebaseUser): Promise<ProfileResult | null> => {
    if (profileRequest.current?.uid !== fbUser.uid) {
      const result = loadOrCreateProfile(fbUser, signupChoices.current);
      profileRequest.current = { uid: fbUser.uid, result };
      const startAgain = () => {
        profileRequest.current = null;
      };
      result.then((res) => {
        if (!res) startAgain(); // Once the email is confirmed
        else if (res.created && res.profile.status === 'pending') notifyAccessRequest(res.profile);
      }, startAgain);
    }
    return profileRequest.current!.result;
  };

  const showProfile = (profile: UserProfile) => {
    setUnverifiedEmail(null);
    setStore((prev) => ({
      ...prev,
      users: [...prev.users.filter((u) => u.uid !== profile.uid), profile],
    }));
  };

  // On a device with nothing saved, the main collections are requested together with the
  // profile instead of after it; the listeners of step 3 then join the same request
  const stopEarlyRequest = React.useRef<() => void>(() => {});
  const requestEarly = () => {
    stopEarlyRequest.current();
    const stops = MAIN_COLLECTIONS.map((name) =>
      // Whoever is not approved yet is refused here, and asks again once they are
      onSnapshot(collection(db!, name), () => {}, () => {})
    );
    stopEarlyRequest.current = () => {
      stops.forEach((stop) => stop());
      stopEarlyRequest.current = () => {};
    };
  };

  // 1) Firebase Auth listener
  useEffect(() => {
    if (mode !== 'firebase' || !auth || !db) {
      setLoading(false);
      return;
    }

    const unsubAuth = onAuthStateChanged(auth, async (fbUser) => {
      if (!fbUser) {
        profileRequest.current = null;
        setCurrentUserUid(null);
        setUnverifiedEmail(null);
        setStore({ users: [], groups: [], songs: [], services: [], proposals: [] });
        setLoading(false);
        return;
      }

      setSessionStep(ENTERING);
      try {
        const userRef = doc(db!, 'users', fbUser.uid);
        // The saved profile opens the app at once, even offline; the listener below updates it
        const saved = await getDocFromCache(userRef).catch(() => null);
        if (!saved?.exists()) requestEarly();
        const profile = saved?.exists()
          ? (saved.data() as UserProfile)
          : (await ensureProfile(fbUser))?.profile;
        if (profile?.status !== 'approved') stopEarlyRequest.current();
        if (!profile) {
          setUnverifiedEmail(fbUser.email || '');
          setSessionStep(null);
          setLoading(false);
          return;
        }
        showProfile(profile);
      } catch (err) {
        stopEarlyRequest.current();
        console.error('Error sincronizando perfil de usuario:', err);
      }

      setCurrentUserUid(fbUser.uid);
      setSessionStep(null);
      setLoading(false);
    });

    return () => unsubAuth();
  }, [mode]);

  const currentUser = useMemo(
    () => store.users.find((u) => u.uid === currentUserUid) || null,
    [store.users, currentUserUid]
  );

  // 2) Firestore real-time listeners (only attached once authenticated)
  useEffect(() => {
    if (mode !== 'firebase' || !db || !currentUserUid) return;

    let hadAccess = currentUser?.status === 'approved';
    const unsubSelf = onSnapshot(
      doc(db, 'users', currentUserUid),
      (snap) => {
        if (snap.data()?.status === 'approved') hadAccess = true;
        else if (hadAccess && !snap.metadata.fromCache) {
          // Their access was taken away: the team's songs and data leave this device too
          void forgetSavedData();
          return;
        }
        if (!snap.exists()) return;
        const selfProfile = snap.data() as UserProfile;
        setStore((prev) => ({
          ...prev,
          users: [...prev.users.filter((u) => u.uid !== selfProfile.uid), selfProfile],
        }));
      },
      (err) => console.warn('Self user listener:', err.message)
    );
    return () => unsubSelf();
  }, [mode, currentUserUid]);

  // 3) Approved-only collection listeners (groups, songs, services, proposals, all users)
  const prefsListRef = React.useRef<GroupNotificationPrefs[]>([]);
  const deviceMuteRef = React.useRef<boolean>(deviceMuteAutoAlerts);
  const activeGroupIdRef = React.useRef<string>('');
  const currentUserRef = React.useRef<UserProfile | null>(null);
  prefsListRef.current = store.notificationPrefs || [];
  deviceMuteRef.current = deviceMuteAutoAlerts;
  activeGroupIdRef.current = activeGroupId;
  currentUserRef.current = currentUser;

  useEffect(() => {
    if (mode !== 'firebase' || !db || !currentUserUid || currentUser?.status !== 'approved') return;

    const unsubGroups = onSnapshot(
      collection(db, 'groups'),
      (snap) => {
        const list = snap.docs.map((d) => d.data() as WorshipGroup);
        setStore((prev) => ({ ...prev, groups: list }));
        markArrived('groups');
      },
      (err) => {
        console.warn('Groups listener:', err.message);
        markArrived('groups');
      }
    );
    const unsubUsers = onSnapshot(
      collection(db, 'users'),
      (snap) => {
        const list = snap.docs.map((d) => d.data() as UserProfile);
        setStore((prev) => ({ ...prev, users: list }));
      },
      (err) => console.warn('Users listener:', err.message)
    );
    const unsubSongs = onSnapshot(
      collection(db, 'songs'),
      (snap) => {
        const list = snap.docs.map((d) => d.data() as Song);
        setStore((prev) => ({ ...prev, songs: list }));
        markArrived('songs');
      },
      (err) => {
        console.warn('Songs listener:', err.message);
        markArrived('songs');
      }
    );
    const unsubServices = onSnapshot(
      collection(db, 'services'),
      (snap) => {
        const list = snap.docs.map((d) => d.data() as ServicePlan);
        setStore((prev) => ({ ...prev, services: list }));
        markArrived('services');
      },
      (err) => {
        console.warn('Services listener:', err.message);
        markArrived('services');
      }
    );
    const unsubProposals = onSnapshot(
      collection(db, 'proposals'),
      (snap) => {
        const list = snap.docs.map((d) => d.data() as SongProposal);
        setStore((prev) => ({ ...prev, proposals: list }));
      },
      (err) => console.warn('Proposals listener:', err.message)
    );
    // Each notice counts toward the free daily reads, and they pile up
    const noticesFrom = new Date(Date.now() - NOTICE_DAYS * 86_400_000).toISOString();
    const unsubNotifications = onSnapshot(
      query(collection(db, 'notifications'), where('createdAt', '>=', noticesFrom)),
      (snap) => {
        const list = snap.docs
          .map((d) => d.data() as LeaderNotification)
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
        setNotifications(list);
        for (const n of list) {
          const isNew = !seenNotifIdsRef.current.has(n.id);
          seenNotifIdsRef.current.add(n.id);
          if (
            isNew &&
            n.createdAt > mountTimeRef.current &&
            n.senderUid !== currentUserUid &&
            alertsUser(n, currentUserRef.current)
          ) {
            const isUrgent = soundsWhenMuted(n.category);
            const gid = n.groupId && n.groupId !== 'all' ? n.groupId : activeGroupIdRef.current;
            const prefs =
              prefsListRef.current.find((p) => p.groupId === gid) ||
              buildDefaultNotificationPrefs(gid || 'grp-domingo');
            if (!isUrgent && (deviceMuteRef.current || isLocalQuietHoursNow(prefs))) {
              continue;
            }
            void showDeviceNotification(n.title, n.body, noticeUrl(n.serviceId));
          }
        }
      },
      (err) => console.warn('Notifications listener:', err.message)
    );
    const isLeaderOrSuper =
      currentUser?.role === 'admin' || currentUser?.role === 'superadmin';
    const unsubTokens = isLeaderOrSuper
      ? onSnapshot(
          collection(db, 'pushTokens'),
          (snap) => {
            setPushTokens(snap.docs.map((d) => d.data() as PushTokenRecord));
          },
          (err) => console.warn('PushTokens listener:', err.message)
        )
      : () => {};
    const unsubNotificationPrefs = onSnapshot(
      collection(db, 'notificationPrefs'),
      (snap) => {
        const list = snap.docs.map((d) => d.data() as GroupNotificationPrefs);
        setStore((prev) => ({ ...prev, notificationPrefs: list }));
      },
      (err) => console.warn('NotificationPrefs listener:', err.message)
    );
    const unsubRehearsalConfigs = onSnapshot(
      collection(db, 'rehearsalConfigs'),
      (snap) => {
        const list = snap.docs.map((d) => d.data() as RehearsalConfig);
        setStore((prev) => ({ ...prev, rehearsalConfigs: list }));
      },
      (err) => console.warn('RehearsalConfigs listener:', err.message)
    );
    const unsubRehearsalSongs = onSnapshot(
      collection(db, 'rehearsalSongs'),
      (snap) => {
        const list = snap.docs.map((d) => d.data() as RehearsalSong);
        setStore((prev) => ({ ...prev, rehearsalSongs: list }));
      },
      (err) => console.warn('RehearsalSongs listener:', err.message)
    );
    const unsubSongEdits = onSnapshot(
      collection(db, 'songEdits'),
      (snap) => {
        const list = snap.docs
          .map((d) => d.data() as SongEditProposal)
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
        setStore((prev) => ({ ...prev, songEdits: list }));
      },
      (err) => console.warn('SongEdits listener:', err.message)
    );

    const unsubPersonalNotes = onSnapshot(
      query(collection(db, 'personalNotes'), where('uid', '==', currentUserUid)),
      (snap) => {
        const list = snap.docs.map((d) => d.data() as PersonalSongNotes);
        setStore((prev) => ({ ...prev, personalNotes: list }));
      },
      (err) => console.warn('PersonalNotes listener:', err.message)
    );

    stopEarlyRequest.current(); // These listeners already have what it brought

    let unsubFcm: (() => void) | undefined;
    void subscribeForegroundFcm((title, body, url) => {
      void showDeviceNotification(title, body, url);
      showToast(`${title}: ${body}`, 'info');
    }).then((fn) => {
      unsubFcm = fn;
    });

    return () => {
      setArrived([]);
      unsubGroups();
      unsubUsers();
      unsubSongs();
      unsubServices();
      unsubProposals();
      unsubNotifications();
      unsubTokens();
      unsubNotificationPrefs();
      unsubRehearsalConfigs();
      unsubRehearsalSongs();
      unsubSongEdits();
      unsubPersonalNotes();
      unsubFcm?.();
    };
  }, [mode, currentUserUid, currentUser?.status]);

  const isLeader = currentUser?.role === 'admin' || currentUser?.role === 'superadmin';

  // The rules only answer a musician who asks for their own dates
  useEffect(() => {
    if (mode !== 'firebase' || !db || !currentUserUid || currentUser?.status !== 'approved') return;
    return onSnapshot(
      query(
        collection(db, 'unavailability'),
        isLeader
          ? where('endDate', '>=', toISODate(new Date()))
          : where('uid', '==', currentUserUid)
      ),
      (snap) => {
        const list = snap.docs.map((d) => d.data() as Unavailability);
        setStore((prev) => ({ ...prev, unavailability: list }));
      },
      (err) => console.warn('Unavailability listener:', err.message)
    );
  }, [mode, currentUserUid, currentUser?.status, isLeader]);

  // People added by email who haven't signed in yet: only leaders can list them
  useEffect(() => {
    if (mode !== 'firebase' || !db || currentUser?.status !== 'approved' || !isLeader) return;
    return onSnapshot(
      collection(db, 'invites'),
      (snap) => {
        const list = snap.docs.map((d) => d.data() as MemberInvite);
        setStore((prev) => ({ ...prev, invites: list }));
      },
      (err) => console.warn('Invites listener:', err.message)
    );
  }, [mode, currentUserUid, currentUser?.status, isLeader]);

  // 4) Real-time Live Stage Sessions of activeGroupId: the leader's and the multimedia team's
  const listensLive = mode === 'demo' || currentUser?.status === 'approved';
  const [leaderSession, setLeaderSession] = useLiveSession(
    listensLive && activeGroupId ? liveSessionId(activeGroupId, 'leader') : null,
    currentUserUid
  );
  const [mediaSession, setMediaSession] = useLiveSession(
    listensLive && activeGroupId ? liveSessionId(activeGroupId, 'media') : null,
    currentUserUid
  );
  const liveSessions = useMemo<LiveSessions>(
    () => ({ leader: leaderSession, media: mediaSession }),
    [leaderSession, mediaSession]
  );

  const rehearsalConfig = useMemo<RehearsalConfig>(() => {
    const gid = activeGroupId || store.groups[0]?.id || 'grp-domingo';
    const found = (store.rehearsalConfigs || []).find((c) => c.groupId === gid);
    return (
      found || {
        groupId: gid,
        weekday: 6, // Sábado por defecto
        time: '18:30',
        autoNotifyEnabled: true,
        updatedAt: '',
      }
    );
  }, [store.rehearsalConfigs, store.groups, activeGroupId]);

  const nextRehearsal = useMemo<ComputedNextRehearsal>(
    () => getNextRehearsalOccurrence(rehearsalConfig),
    [rehearsalConfig]
  );

  const rehearsalSongs = useMemo<RehearsalSong[]>(
    () => store.rehearsalSongs || [],
    [store.rehearsalSongs]
  );

  // The original sheets of the coming services are kept on the device, to open them offline
  const comingPages = pagesForComingServices(
    store.services,
    store.songs,
    currentUser?.groupIds || [],
    toISODate(new Date())
  ).join();
  useEffect(() => {
    if (mode !== 'firebase' || !dataReady || offline || !comingPages) return;
    let stopped = false;
    // After what the person came to see
    const timer = setTimeout(() => {
      keepPages(comingPages.split(','), () => stopped).catch((err) =>
        console.warn('Hojas de los próximos servicios:', err)
      );
    }, 5000);
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [mode, dataReady, offline, comingPages]);

  const songProposals = useMemo<RehearsalSong[]>(
    () => [
      ...rehearsalSongs.filter((rs) => rs.status === 'proposed' || rs.status === 'rejected'),
      ...store.proposals
        .filter((p) => p.status === 'pending')
        .map((p) => fromSundayProposal(p, store.songs)),
    ],
    [rehearsalSongs, store.proposals, store.songs]
  );

  const songEdits = useMemo<SongEditProposal[]>(
    () => store.songEdits || [],
    [store.songEdits]
  );

  const personalNotes = useMemo<PersonalSongNotes[]>(
    () => (store.personalNotes || []).filter((entry) => entry.uid === currentUserUid),
    [store.personalNotes, currentUserUid]
  );

  const notificationPrefs = useMemo<GroupNotificationPrefs>(() => {
    const gid = activeGroupId || store.groups[0]?.id || 'grp-domingo';
    return {
      ...buildDefaultNotificationPrefs(gid),
      ...(store.notificationPrefs || []).find((p) => p.groupId === gid),
    };
  }, [store.notificationPrefs, store.groups, activeGroupId]);

  const visibleUserNotifications = useMemo<LeaderNotification[]>(
    () => notifications.filter((n) => isNotificationForUser(n, currentUser)),
    [notifications, currentUser]
  );

  /**
   * Unified dispatcher for all 12 real-time push notification categories + custom notifications.
   * Respects group NotificationPrefs, stores targeted in-app bell notification, and triggers
   * server-side FCM token resolution & Quiet Hours filtering via Netlify Function `send-push`.
   */
  const dispatchSmartNotification = async (params: {
    id?: string;
    groupId: string;
    title: string;
    body: string;
    targetAudience: NotificationAudience;
    targetUids?: string[];
    category: NotificationCategory;
    serviceId?: string;
    senderUid?: string;
    senderName?: string;
    bypassQuietHours?: boolean;
  }): Promise<{ dispatched: number; mode: string }> => {
    const gid = params.groupId || activeGroupId || store.groups[0]?.id || 'grp-domingo';
    const prefs =
      (store.notificationPrefs || []).find((p) => p.groupId === gid) ||
      buildDefaultNotificationPrefs(gid);

    const prefKey = CATEGORY_TO_PREF_KEY[params.category];
    if (prefKey && prefs[prefKey] === false) {
      return { dispatched: 0, mode: 'muted-by-prefs' };
    }

    const sUid = params.senderUid || currentUser?.uid || 'system';
    const sName = params.senderName || currentUser?.displayName || churchSettings.churchName;

    const notif = stripUndefined<LeaderNotification>({
      id: params.id || makeId('ntf'),
      groupId: gid,
      title: params.title.trim().slice(0, 120),
      body: params.body.trim().slice(0, 600),
      senderUid: sUid,
      senderName: sName,
      targetAudience: params.targetAudience,
      targetUids:
        params.targetAudience === 'uids' && params.targetUids?.length
          ? Array.from(new Set(params.targetUids))
          : undefined,
      category: params.category,
      serviceId: params.serviceId,
      createdAt: new Date().toISOString(),
    });

    try {
      if (mode === 'firebase' && db) {
        await setDoc(doc(db, 'notifications', notif.id), notif);
      } else {
        setNotifications((prev) => [notif, ...prev]);
        if (
          alertsUser(notif, currentUser) &&
          (params.bypassQuietHours || (!deviceMuteAutoAlerts && !isLocalQuietHoursNow(prefs)))
        ) {
          await showDeviceNotification(notif.title, notif.body, noticeUrl(notif.serviceId));
        }
      }
    } catch (err) {
      console.warn('In-app notification write skipped:', err);
    }

    let dispatchResult = { dispatched: 0, mode: 'in-app-only' };
    try {
      const pushEndpoint =
        (import.meta.env.VITE_PUSH_API_URL as string | undefined)?.trim() ||
        'https://ipc-setlists-iglesia.netlify.app/.netlify/functions/send-push';
      const idToken = await auth?.currentUser?.getIdToken();
      if (!idToken) return dispatchResult;
      const res = await fetch(pushEndpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${idToken}` },
        body: JSON.stringify({
          title: notif.title,
          body: notif.body,
          targetAudience: params.targetAudience,
          groupId: gid,
          targetUids: notif.targetUids,
          excludeUid: params.category === 'manual' ? '' : sUid,
          category: params.category,
          bypassQuietHours: Boolean(params.bypassQuietHours),
          url: noticeUrl(notif.serviceId),
        }),
      });
      if (res.ok) {
        const json = (await res.json()) as { dispatched?: number; mode?: string };
        dispatchResult = {
          dispatched: json.dispatched || 0,
          mode: json.mode || 'in-app-only',
        };
      }
    } catch {
      // ignore network error if offline
    }

    return dispatchResult;
  };

  // 5) Automatic client-side reminder, in case the server's did not go out
  useEffect(() => {
    if (!currentUser || currentUser.status !== 'approved') return;
    const checkReminders = () => {
      if (deviceMuteAutoAlerts || isLocalQuietHoursNow(notificationPrefs)) return;
      const now = Date.now();
      const songMap = new Map(store.songs.map((s) => [s.id, s]));
      for (const svc of store.services) {
        if (svc.groupId !== activeGroupId) continue;
        if (svc.autoNotifyEnabled === false) continue;
        if (svc.reminderSentAt) continue; // The server already sent it
        const [y, m, d] = svc.date.split('-').map(Number);
        if (!y || !m || !d) continue;
        const [hh, mm] = (svc.time || '10:00').split(':').map(Number);
        const startMs = new Date(y, m - 1, d, hh || 10, mm || 0, 0).getTime();
        const minsUntil = (startMs - now) / 60000;
        if (minsUntil >= 0 && minsUntil <= LOCAL_SERVICE_REMINDER_MINS) {
          const sentKey = `ipc_local_1h_sent_${svc.id}_${svc.date}_${svc.time || '10:00'}`;
          try {
            if (localStorage.getItem(sentKey)) continue;
            localStorage.setItem(sentKey, new Date().toISOString());
          } catch {
            // ignore
          }
          const preview = svc.items
            .map((i) => {
              const s = songMap.get(i.songId);
              return s ? `${s.title} (${i.key})` : null;
            })
            .filter(Boolean)
            .slice(0, 5)
            .join(' · ');
          const title = `⏰ En menos de 1 hora: ${svc.title} (${svc.time || '10:00'} hs)`;
          const body = preview
            ? `Setlist: ${preview}`
            : 'Abre la app para revisar la setlist y tus acordes.';
          void showDeviceNotification(title, body, noticeUrl(svc.id));
        }
      }

      // Check 2-hour-before rehearsal reminder (applies to ALL musicians + leader!)
      if (
        rehearsalConfig.autoNotifyEnabled !== false &&
        rehearsalConfig.lastReminderForDate !== nextRehearsal.date
      ) {
        const [ry, rm, rd] = nextRehearsal.date.split('-').map(Number);
        const [rhh, rmm] = (nextRehearsal.time || '18:30').split(':').map(Number);
        if (ry && rm && rd) {
          const rehStartMs = new Date(ry, rm - 1, rd, rhh || 18, rmm || 30, 0).getTime();
          const minsUntilReh = (rehStartMs - now) / 60000;
          if (minsUntilReh >= 0 && minsUntilReh <= LOCAL_REHEARSAL_REMINDER_MINS) {
            const rehKey = `ipc_local_2h_reh_${rehearsalConfig.groupId}_${nextRehearsal.date}_${nextRehearsal.time}`;
            let alreadySent = false;
            try {
              alreadySent = Boolean(localStorage.getItem(rehKey));
              if (!alreadySent) localStorage.setItem(rehKey, new Date().toISOString());
            } catch {
              // ignore
            }
            if (!alreadySent) {
              const newStudyTitles = rehearsalSongs
                .filter(
                  (rs) =>
                    rs.groupId === rehearsalConfig.groupId &&
                    isForNextRehearsal(rs, nextRehearsal) &&
                    rs.kind === 'new_song'
                )
                .map((rs) => `${rs.title} (${rs.suggestedKey})`);
              const rTitle = `Hoy tenemos ensayo (${nextRehearsal.time} hs) — ¡No faltes!`;
              const rBody =
                newStudyTitles.length > 0
                  ? `Recuerda no faltar hoy. Canción nueva para estudiar en casa y traer aprendida: ${newStudyTitles.join(', ')}.`
                  : `Hoy tenemos ensayo de alabanza a las ${nextRehearsal.time} hs. ¡No faltes, te esperamos puntual!`;
              void showDeviceNotification(rTitle, rBody);
            }
          }
        }
      }
    };
    checkReminders();
    const id = window.setInterval(checkReminders, 60_000);
    return () => window.clearInterval(id);
  }, [
    currentUser,
    activeGroupId,
    store.services,
    store.songs,
    rehearsalConfig,
    nextRehearsal,
    rehearsalSongs,
    deviceMuteAutoAlerts,
    notificationPrefs,
  ]);

  // Pick a sensible default active group whenever groups or user change
  useEffect(() => {
    if (!store.groups.length) {
      setActiveGroupId('');
      return;
    }
    if (activeGroupId && store.groups.some((g) => g.id === activeGroupId)) return;
    if (currentUser && currentUser.groupIds.length > 0) {
      const valid = currentUser.groupIds.find((gid) => store.groups.some((g) => g.id === gid));
      if (valid) {
        setActiveGroupId(valid);
        return;
      }
    }
    setActiveGroupId(store.groups[0].id);
  }, [store.groups, currentUser, activeGroupId]);

  const activeGroup = useMemo(
    () => store.groups.find((g) => g.id === activeGroupId) || null,
    [store.groups, activeGroupId]
  );

  // --- AUTH ---
  const loginDemoAs = (role: UserRole) => {
    const uid =
      role === 'superadmin'
        ? 'demo-superadmin'
        : role === 'admin'
          ? 'demo-admin'
          : 'demo-musician';
    setCurrentUserUid(uid);
    try {
      localStorage.setItem(DEMO_USER_KEY, uid);
    } catch {
      // ignore
    }
    showToast(
      role === 'superadmin'
        ? 'Sesión iniciada como Superadmin (Modo Demo)'
        : role === 'admin'
          ? 'Sesión iniciada como Administrador (Modo Demo)'
          : 'Sesión iniciada como Integrante Músico (Modo Demo)',
      'info'
    );
  };

  // #2 Notify Leaders of new access request
  const notifyAccessRequest = (profile: UserProfile) => {
    void dispatchSmartNotification({
      id: `join_${profile.uid}`, // The rules accept one request per account, with this ID
      groupId: profile.requestedGroupId || 'all',
      title: 'Nueva solicitud de ingreso',
      body: `${profile.displayName} (${
        profile.role === 'admin' ? 'Líder' : profile.instrument || 'Músico'
      }) solicitó acceso al ministerio.`,
      targetAudience: 'leaders',
      category: 'leader_access_request',
      senderUid: profile.uid,
      senderName: profile.displayName,
    });
  };

  const loginWithGoogle = async (intendedRole: 'admin' | 'musician', requestedGroupId?: string) => {
    if (mode === 'demo') {
      loginDemoAs(intendedRole);
      return;
    }
    if (!auth || !db || !googleProvider) return;
    // From now on: on a phone, Google opens over the app and the person comes back to this
    setSessionStep(ENTERING);
    try {
      signupChoices.current = { role: intendedRole, requestedGroupId: requestedGroupId || undefined };
      const cred = await signInWithPopup(auth, googleProvider);
      await ensureProfile(cred.user);
      showToast('Sesión iniciada con Google');
    } catch (err) {
      setSessionStep(null);
      throw new Error(formatAuthError(err));
    }
  };

  const loginWithEmail = async (email: string, password: string) => {
    const cleanEmail = email.trim().toLowerCase();
    if (mode === 'demo') {
      const existing = store.users.find((u) => u.email.toLowerCase() === cleanEmail);
      if (existing) {
        setCurrentUserUid(existing.uid);
        localStorage.setItem(DEMO_USER_KEY, existing.uid);
        showToast(`Bienvenido, ${existing.displayName}`);
        return;
      }
      throw new Error('Usuario no encontrado en modo demo. Regístrate o usa los botones de acceso rápido.');
    }
    if (!auth) return;
    const wait = signInWait(loadGuard(), Date.now());
    if (wait) throw new Error(`Hubo varios intentos fallidos. Espera ${waitLabel(wait)} y vuelve a probar.`);
    try {
      signupChoices.current = {};
      await signInWithEmailAndPassword(auth, cleanEmail, password);
      saveGuard({ ...loadGuard(), failures: 0 });
      showToast('Sesión iniciada correctamente');
    } catch (err) {
      if (WRONG_PASSWORD_CODES.includes(authErrorCode(err))) {
        saveGuard(afterFailure(loadGuard(), Date.now()));
      }
      throw new Error(formatAuthError(err));
    }
  };

  const resetPassword = async (email: string) => {
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail) throw new Error('Ingresa tu correo electrónico primero.');
    if (mode === 'demo') {
      showToast('En modo demo no se envían correos de recuperación.', 'info');
      return;
    }
    if (!auth) return;
    waitBetweenEmails();
    try {
      await sendPasswordResetEmail(auth, cleanEmail);
    } catch (err) {
      // Saying that an email has no account would tell anyone who is on the team
      if (authErrorCode(err) !== 'auth/user-not-found') throw new Error(formatAuthError(err));
    }
    saveGuard({ ...loadGuard(), lastEmail: Date.now() });
  };

  const waitBetweenEmails = () => {
    const wait = emailWait(loadGuard(), Date.now());
    if (wait) throw new Error(`Ya enviamos un correo. Espera ${waitLabel(wait)} para pedir otro.`);
  };

  const sendVerification = async (fbUser: FirebaseUser) => {
    await sendEmailVerification(fbUser, { url: window.location.origin });
    saveGuard({ ...loadGuard(), lastEmail: Date.now() });
  };

  const resendVerification = async () => {
    if (!auth?.currentUser) return;
    waitBetweenEmails();
    try {
      await sendVerification(auth.currentUser);
    } catch (err) {
      throw new Error(formatAuthError(err));
    }
  };

  const checkEmailVerified = async (): Promise<boolean> => {
    const fbUser = auth?.currentUser;
    if (!fbUser) return false;
    try {
      await fbUser.reload();
      const result = await ensureProfile(fbUser);
      if (!result) return false;
      showProfile(result.profile);
      setCurrentUserUid(fbUser.uid);
      return true;
    } catch (err) {
      throw new Error(formatAuthError(err));
    }
  };

  const registerWithEmail = async (payload: RegisterPayload) => {
    const cleanEmail = payload.email.trim().toLowerCase();
    const isSuper = cleanEmail === SUPERADMIN_EMAIL;

    if (mode === 'demo') {
      const existing = store.users.find((u) => u.email.toLowerCase() === cleanEmail);
      if (existing) {
        throw new Error('Ese correo ya está registrado.');
      }
      const newProfile: UserProfile = {
        uid: makeId('usr'),
        email: cleanEmail,
        displayName: payload.displayName.trim(),
        role: isSuper ? 'superadmin' : payload.role,
        status: isSuper ? 'approved' : 'pending',
        instrument: payload.instrument?.trim() || undefined,
        groupIds: [],
        requestedGroupId: payload.requestedGroupId || store.groups[0]?.id,
        createdAt: new Date().toISOString(),
      };
      setStore((prev) => ({ ...prev, users: [...prev.users, newProfile] }));
      setCurrentUserUid(newProfile.uid);
      localStorage.setItem(DEMO_USER_KEY, newProfile.uid);
      showToast(
        isSuper
          ? 'Cuenta Superadmin creada y aprobada'
          : 'Solicitud enviada. Un administrador aprobará tu acceso.',
        'info'
      );
      return;
    }

    if (!auth || !db) return;
    const wait = signUpWait(loadGuard(), Date.now());
    if (wait) {
      throw new Error(`Se crearon varias cuentas en este dispositivo. Espera ${waitLabel(wait)}.`);
    }
    try {
      const choices: Partial<UserProfile> = {
        displayName: payload.displayName.trim(),
        role: payload.role,
        instrument: payload.instrument?.trim() || undefined,
        requestedGroupId: payload.requestedGroupId || undefined,
      };
      signupChoices.current = choices;
      try {
        localStorage.setItem(SIGNUP_KEY, JSON.stringify({ email: cleanEmail, choices }));
      } catch {
        // Without it, only the instrument and the group have to be chosen again by the leader
      }
      const cred = await createUserWithEmailAndPassword(auth, cleanEmail, payload.password);
      saveGuard(afterSignUp(loadGuard(), Date.now()));
      // Kept in the account, in case the email is confirmed on another device
      await updateProfile(cred.user, { displayName: payload.displayName.trim() });
      await sendVerification(cred.user);
    } catch (err) {
      throw new Error(formatAuthError(err));
    }
  };

  /** Nothing of this person stays on a shared tablet. Firestore needs a reload after this. */
  const forgetSavedData = async () => {
    if (!db) return;
    try {
      await forgetPages();
      await terminate(db);
      await clearIndexedDbPersistence(db);
    } catch (err) {
      console.warn('No se pudo borrar la copia guardada:', err);
    }
    window.location.reload();
  };

  const logout = async () => {
    if (mode === 'firebase' && auth && db) {
      setSessionStep('Cerrando sesión...');
      try {
        // The next person to use this device must not get these notices. It is sent with the
        // pending changes below
        const deviceId = savedDeviceId();
        if (deviceId?.startsWith(`${currentUserUid}_`)) {
          deleteDoc(doc(db, 'pushTokens', deviceId)).catch((err) =>
            console.warn('No se pudieron quitar los avisos de este dispositivo:', err)
          );
          rememberDeviceId(null);
        }
        const allSent =
          !offline &&
          (await Promise.race([
            waitForPendingWrites(db).then(() => true, () => false),
            new Promise<boolean>((resolve) => window.setTimeout(() => resolve(false), 3000)),
          ]));
        await signOut(auth);
        if (allSent) {
          await forgetSavedData(); // Reloads the app, so the message stays until then
          return;
        }
      } catch (err) {
        setSessionStep(null);
        throw err;
      }
      setSessionStep(null);
    }
    setCurrentUserUid(null);
    try {
      localStorage.removeItem(DEMO_USER_KEY);
    } catch {
      // ignore
    }
    showToast('Sesión cerrada', 'info');
  };

  // --- GROUPS (MAX 3 PER ADMIN) ---
  const createGroup = async (name: string, description: string, churchName = 'Iglesia Puerta del Cielo') => {
    if (!currentUser || (currentUser.role !== 'admin' && currentUser.role !== 'superadmin')) {
      showToast('Solo administradores pueden crear grupos.', 'err');
      return false;
    }
    const ownedCount = store.groups.filter((g) => g.adminId === currentUser.uid).length;
    if (currentUser.role === 'admin' && ownedCount >= MAX_GROUPS_PER_ADMIN) {
      showToast(`Límite alcanzado: cada administrador puede crear hasta ${MAX_GROUPS_PER_ADMIN} grupos.`, 'err');
      return false;
    }
    const newGroup: WorshipGroup = {
      id: makeId('grp'),
      name: name.trim(),
      description: description.trim() || undefined,
      churchName: churchName.trim() || 'Iglesia Puerta del Cielo',
      adminId: currentUser.uid,
      memberIds: [currentUser.uid],
      createdAt: new Date().toISOString(),
    };

    if (mode === 'firebase' && db) {
      await setDoc(doc(db, 'groups', newGroup.id), stripUndefined(newGroup as unknown as Record<string, unknown>));
      await updateDoc(doc(db, 'users', currentUser.uid), {
        groupIds: Array.from(new Set([...currentUser.groupIds, newGroup.id])),
      });
    } else {
      setStore((prev) => ({
        ...prev,
        groups: [...prev.groups, newGroup],
        users: prev.users.map((u) =>
          u.uid === currentUser.uid
            ? { ...u, groupIds: Array.from(new Set([...u.groupIds, newGroup.id])) }
            : u
        ),
      }));
    }
    setActiveGroupId(newGroup.id);
    showToast(`Grupo "${newGroup.name}" creado`);
    return true;
  };

  const updateGroup = async (groupId: string, name: string, description: string) => {
    const cleanName = name.trim();
    const cleanDescription = description.trim();
    if (!cleanName) return false;
    if (mode === 'firebase' && db) {
      try {
        await updateDoc(doc(db, 'groups', groupId), {
          name: cleanName,
          description: cleanDescription || deleteField(),
        });
      } catch (err) {
        console.warn('No se pudo cambiar el grupo:', err);
        showToast('No se pudo guardar el grupo. Intenta de nuevo.', 'err');
        return false;
      }
    } else {
      setStore((prev) => ({
        ...prev,
        groups: prev.groups.map((g) =>
          g.id === groupId
            ? { ...g, name: cleanName, description: cleanDescription || undefined }
            : g
        ),
      }));
    }
    showToast('Grupo actualizado');
    return true;
  };

  const deleteGroup: AppContextValue['deleteGroup'] = async (groupId, moveServicesTo) => {
    const own = store.services.filter((s) => s.groupId === groupId);
    const updatedAt = new Date().toISOString();
    if (mode === 'firebase' && db) {
      try {
        // The group goes last: if something fails, it is still there with the services left
        for (let from = 0; from === 0 || from < own.length; from += SERVICES_PER_BATCH) {
          const batch = writeBatch(db);
          for (const service of own.slice(from, from + SERVICES_PER_BATCH)) {
            const ref = doc(db, 'services', service.id);
            if (moveServicesTo) batch.update(ref, { groupId: moveServicesTo, updatedAt });
            else batch.delete(ref);
          }
          if (from + SERVICES_PER_BATCH >= own.length) {
            // Otherwise its rehearsal reminders would still go out
            batch.delete(doc(db, 'rehearsalConfigs', groupId));
            batch.delete(doc(db, 'groups', groupId));
          }
          await untilSavedOrOffline(batch.commit());
        }
      } catch (err) {
        console.warn('No se pudo eliminar el grupo:', err);
        showToast('No se pudo eliminar el grupo. Intenta de nuevo.', 'err');
        return false;
      }
    } else {
      setStore((prev) => ({
        ...prev,
        groups: prev.groups.filter((g) => g.id !== groupId),
        rehearsalConfigs: prev.rehearsalConfigs?.filter((c) => c.groupId !== groupId),
        services: moveServicesTo
          ? prev.services.map((s) =>
              s.groupId === groupId ? { ...s, groupId: moveServicesTo, updatedAt } : s
            )
          : prev.services.filter((s) => s.groupId !== groupId),
      }));
    }
    const target = store.groups.find((g) => g.id === moveServicesTo);
    showToast(
      own.length === 0
        ? 'Grupo eliminado'
        : target
          ? `Grupo eliminado. Sus servicios están en ${target.name}`
          : 'Grupo y servicios eliminados',
      'info'
    );
    return true;
  };

  const joinGroup = async (groupId: string) => {
    const group = store.groups.find((g) => g.id === groupId);
    if (!currentUser || !group) return false;
    const groupIds = [...currentUser.groupIds, groupId];
    if (!(await changeUser(currentUser.uid, { groupIds }))) return false;
    setActiveGroupId(groupId);
    showToast(`Ya estás en ${group.name}`);
    return true;
  };

  const requestGroup = async (groupId: string) =>
    currentUser ? changeUser(currentUser.uid, { requestedGroupId: groupId }) : false;

  // --- USERS & ACCESS APPROVAL ---
  const changeUser = async (uid: string, changes: Partial<UserProfile>): Promise<boolean> => {
    if (mode === 'firebase' && db) {
      try {
        await updateDoc(doc(db, 'users', uid), changes);
      } catch (err) {
        console.warn('No se pudo cambiar el integrante:', err);
        showToast('No se pudo guardar el cambio. Intenta de nuevo.', 'err');
        return false;
      }
    } else {
      setStore((prev) => ({
        ...prev,
        users: prev.users.map((u) => (u.uid === uid ? { ...u, ...changes } : u)),
      }));
    }
    return true;
  };

  const approveUser = async (uid: string) => {
    const target = store.users.find((u) => u.uid === uid);
    if (!target) return;
    const groupIds = groupsOnApproval(target, store.groups, activeGroupId);
    if (!(await changeUser(uid, { status: 'approved', groupIds }))) return;
    showToast(`Acceso aprobado para ${target.displayName}`);
    const email = target.email.toLowerCase();
    if (store.invites?.some((i) => i.email === email)) await removeInvite(email);
  };

  const rejectUser = async (uid: string) => {
    if (await changeUser(uid, { status: 'rejected' })) showToast('Solicitud rechazada', 'info');
  };

  const updateMember = async (uid: string, changes: MemberChanges) => {
    const saved = await changeUser(uid, changes);
    if (saved) showToast('Integrante actualizado');
    return saved;
  };

  const removeMemberAccess = async (uid: string) => {
    if (!(await changeUser(uid, { status: 'rejected' }))) return false;
    if (mode === 'firebase' && db) {
      // Without this, the team's notifications would still reach their phone
      try {
        const devices = await getDocs(
          query(collection(db, 'pushTokens'), where('uid', '==', uid))
        );
        await Promise.all(devices.docs.map((d) => deleteDoc(d.ref)));
      } catch (err) {
        console.warn('No se pudieron quitar sus avisos:', err);
      }
    }
    showToast('Ya no tiene acceso a la app', 'info');
    return true;
  };

  const inviteMember: AppContextValue['inviteMember'] = async (data) => {
    const email = data.email.trim().toLowerCase();
    const existing = store.users.find(
      (u) => u.email.toLowerCase() === email && !isOldInvite(u)
    );
    if (existing) {
      showToast(
        existing.status === 'pending'
          ? `${existing.displayName} ya se registró: apruébalo en las solicitudes.`
          : `${existing.displayName} ya tiene cuenta: está en "${existing.status === 'approved' ? 'Equipo activo' : 'Sin acceso'}".`,
        'err'
      );
      return false;
    }
    const invite = stripUndefined<MemberInvite>({
      email,
      displayName: data.displayName.trim(),
      role: currentUser?.role === 'superadmin' ? data.role : 'musician',
      instrument: data.instrument?.trim() || undefined,
      groupId: data.groupId,
      invitedByUid: currentUser?.uid || 'system',
      createdAt: new Date().toISOString(),
    });
    if (mode === 'firebase' && db) {
      try {
        await setDoc(doc(db, 'invites', email), invite);
      } catch (err) {
        console.warn('No se pudo dar de alta:', err);
        showToast('No se pudo dar de alta. Intenta de nuevo.', 'err');
        return false;
      }
    } else {
      setStore((prev) => ({
        ...prev,
        invites: [...(prev.invites || []).filter((i) => i.email !== email), invite],
      }));
    }
    showToast(`${invite.displayName} ya puede entrar con ${email}`);
    return true;
  };

  const removeInvite = async (email: string): Promise<boolean> => {
    if (mode === 'firebase' && db) {
      try {
        await deleteDoc(doc(db, 'invites', email));
      } catch (err) {
        console.warn('No se pudo quitar el alta:', err);
        return false;
      }
    } else {
      setStore((prev) => ({
        ...prev,
        invites: (prev.invites || []).filter((i) => i.email !== email),
      }));
    }
    return true;
  };

  const deleteInvite = async (email: string) => {
    if (await removeInvite(email)) showToast('Alta quitada', 'info');
    else showToast('No se pudo quitar. Intenta de nuevo.', 'err');
  };

  const deleteOldInvite = async (uid: string) => {
    if (mode === 'firebase' && db) {
      try {
        await deleteDoc(doc(db, 'users', uid));
      } catch (err) {
        console.warn('No se pudo quitar el alta:', err);
        showToast('No se pudo quitar. Intenta de nuevo.', 'err');
        return;
      }
    } else {
      setStore((prev) => ({ ...prev, users: prev.users.filter((u) => u.uid !== uid) }));
    }
    showToast('Alta quitada', 'info');
  };

  // --- SONGS ---
  const saveSong: AppContextValue['saveSong'] = async (data) => {
    const now = new Date().toISOString();
    const existing = data.id ? store.songs.find((s) => s.id === data.id) : undefined;
    const song: Song = {
      id: existing ? existing.id : makeId('song'),
      groupId: data.groupId || activeGroupId || undefined,
      title: data.title.trim(),
      artist: data.artist.trim(),
      originalKey: data.originalKey || 'C',
      preferredKey: data.preferredKey,
      tempo: data.tempo,
      bpm: data.bpm,
      youtubeUrl: data.youtubeUrl?.trim() || undefined,
      rehearsalNotes: data.rehearsalNotes?.trim() || undefined,
      vocalists: data.vocalists ? cleanVocalists(data.vocalists) : existing?.vocalists,
      tags: data.tags ? uniqueNames(data.tags).slice(0, MAX_TAGS) : existing?.tags,
      lyricsChords: data.lyricsChords,
      sheetPages: existing?.sheetPages,
      timesPlayed: existing ? existing.timesPlayed : 0,
      lastPlayedAt: existing?.lastPlayedAt,
      createdBy: existing ? existing.createdBy : currentUser?.uid || 'system',
      updatedAt: now,
    };

    if (mode === 'firebase' && db) {
      await setDoc(doc(db, 'songs', song.id), stripUndefined(song as unknown as Record<string, unknown>));
    } else {
      setStore((prev) => ({
        ...prev,
        songs: existing
          ? prev.songs.map((s) => (s.id === song.id ? song : s))
          : [song, ...prev.songs],
      }));
    }
    showToast(existing ? 'Canción actualizada' : 'Canción agregada al repertorio');
    return song;
  };

  const deleteSong = async (songId: string) => {
    if (mode === 'firebase' && db) {
      await deleteDoc(doc(db, 'songs', songId));
    } else {
      setStore((prev) => ({
        ...prev,
        songs: prev.songs.filter((s) => s.id !== songId),
      }));
    }
    showToast('Canción eliminada', 'info');
  };

  const updateSongKey = async (songId: string, newKey: string) => {
    const target = store.songs.find((s) => s.id === songId);
    if (!target) return;
    // The chords are written in originalKey, so they have to move along with it
    const lyricsChords = parseAndTransposeLyrics(
      target.lyricsChords,
      getSemitoneDiff(target.originalKey, newKey),
      newKey
    )
      .map((line) => line.text)
      .join('\n');
    const updated: Song = {
      ...target,
      originalKey: newKey,
      lyricsChords,
      updatedAt: new Date().toISOString(),
    };
    if (mode === 'firebase' && db) {
      await updateDoc(doc(db, 'songs', songId), {
        originalKey: newKey,
        lyricsChords,
        updatedAt: updated.updatedAt,
      });
    } else {
      setStore((prev) => ({
        ...prev,
        songs: prev.songs.map((s) => (s.id === songId ? updated : s)),
      }));
    }
    showToast(`Tonalidad guardada en ${newKey}`);
  };

  const updateSongLyrics: AppContextValue['updateSongLyrics'] = async (songId, change) => {
    const target = store.songs.find((s) => s.id === songId);
    if (!target) return;
    const patch = {
      lyricsChords: change(target.lyricsChords),
      updatedAt: new Date().toISOString(),
    };
    if (mode === 'firebase' && db) {
      await updateDoc(doc(db, 'songs', songId), patch);
    } else {
      setStore((prev) => ({
        ...prev,
        songs: prev.songs.map((s) => (s.id === songId ? { ...s, ...patch } : s)),
      }));
    }
  };

  const saveSongAudio: AppContextValue['saveSongAudio'] = async (songId, link) => {
    const patch = { youtubeUrl: link, updatedAt: new Date().toISOString() };
    if (mode === 'firebase' && db) {
      await updateDoc(doc(db, 'songs', songId), patch);
    } else {
      setStore((prev) => ({
        ...prev,
        songs: prev.songs.map((s) => (s.id === songId ? { ...s, ...patch } : s)),
      }));
    }
  };

  const addSheetPages: AppContextValue['addSheetPages'] = async (songId, pages) => {
    if (!currentUser || pages.length === 0) return;
    const ids = pages.map((page) => page.id);
    // First the pages: a song never points to one that was not saved
    for (const page of pages) await savePage(page, songId, currentUser.uid);
    const updatedAt = new Date().toISOString();
    if (mode === 'firebase' && db) {
      await updateDoc(doc(db, 'songs', songId), { sheetPages: arrayUnion(...ids), updatedAt });
    } else {
      setStore((prev) => ({
        ...prev,
        songs: prev.songs.map((s) =>
          s.id === songId ? { ...s, sheetPages: [...(s.sheetPages || []), ...ids], updatedAt } : s
        ),
      }));
    }
  };

  const removeSheetPage: AppContextValue['removeSheetPage'] = async (songId, pageId, replacement) => {
    if (!currentUser) return;
    if (replacement) await savePage(replacement, songId, currentUser.uid);
    const change = (pages: string[] = []) =>
      pages.flatMap((id) => (id !== pageId ? id : replacement ? replacement.id : []));
    const updatedAt = new Date().toISOString();
    if (mode === 'firebase' && db) {
      await updateDoc(doc(db, 'songs', songId), {
        sheetPages: replacement
          ? change(store.songs.find((s) => s.id === songId)?.sheetPages)
          : arrayRemove(pageId),
        updatedAt,
      });
    } else {
      setStore((prev) => ({
        ...prev,
        songs: prev.songs.map((s) =>
          s.id === songId ? { ...s, sheetPages: change(s.sheetPages), updatedAt } : s
        ),
      }));
    }
    await deletePage(pageId);
  };

  /** Notes and drawings share a document: one read for both, and each leaves the other as it is. */
  const saveOwnMarks = async (
    songId: string,
    patch: Partial<Pick<PersonalSongNotes, 'notes' | 'strokes'>>
  ) => {
    if (!currentUser) return;
    const id = `${currentUser.uid}_${songId}`;
    const saved = personalNotes.find((e) => e.id === id);
    const changed = {
      ...(saved ? patch : { notes: [], ...patch }),
      id,
      uid: currentUser.uid,
      songId,
      updatedAt: new Date().toISOString(),
    };
    const entry: PersonalSongNotes = { notes: [], ...saved, ...changed };
    const isEmpty = !entry.notes.length && !entry.strokes?.length;
    if (mode === 'firebase' && db) {
      const ref = doc(db, 'personalNotes', id);
      await (isEmpty ? deleteDoc(ref) : setDoc(ref, changed, { merge: true }));
    } else {
      setStore((prev) => {
        const others = (prev.personalNotes || []).filter((e) => e.id !== id);
        return { ...prev, personalNotes: isEmpty ? others : [...others, entry] };
      });
    }
  };

  const savePersonalNotes: AppContextValue['savePersonalNotes'] = (songId, notes) =>
    saveOwnMarks(songId, { notes });

  const saveStrokes: AppContextValue['saveStrokes'] = (songId, change) =>
    saveOwnMarks(songId, {
      strokes: change(personalNotes.find((e) => e.songId === songId)?.strokes || []),
    });

  const importSongsBatch: AppContextValue['importSongsBatch'] = async (items) => {
    const now = new Date().toISOString();
    const created: Song[] = items.map((item) => ({
      id: makeId('song'),
      groupId: activeGroupId || undefined,
      title: item.title.trim(),
      artist: item.artist.trim() || 'Desconocido',
      originalKey: item.originalKey || 'C',
      tempo: item.tempo,
      lyricsChords: item.lyricsChords,
      timesPlayed: 0,
      createdBy: currentUser?.uid || 'system',
      updatedAt: now,
    }));

    if (mode === 'firebase' && db) {
      await Promise.all(created.map((s) => setDoc(doc(db!, 'songs', s.id), s)));
    } else {
      setStore((prev) => ({ ...prev, songs: [...created, ...prev.songs] }));
    }
    showToast(`${created.length} canción(es) importadas correctamente`);
    return created.length;
  };

  // --- SERVICES & SPECIAL EVENTS ---
  /** Accounts written in a crew field. A full name reaches only that person, not a namesake. */
  const matchUsersForCrewPerson = (personText: string, groupId: string): UserProfile[] => {
    const team = store.users.filter(
      (u) =>
        u.status === 'approved' &&
        (u.groupIds.length === 0 || !groupId || u.groupIds.includes(groupId))
    );
    const found = splitPeople(personText || '').flatMap((name) => matchUsersByName(name, team));
    return [...new Set(found)];
  };

  // Tells each singer which songs they lead and in which key
  const notifyLeadSingers = (
    service: ServicePlan,
    items: ServicePlan['items'],
    songs = store.songs
  ) => {
    const groupUsers = store.users.filter(
      (u) =>
        u.status === 'approved' &&
        (u.groupIds.length === 0 || u.groupIds.includes(service.groupId))
    );
    for (const [uid, titles] of songsByLead(items, songs, groupUsers)) {
      if (uid === currentUser?.uid) continue;
      void dispatchSmartNotification({
        groupId: service.groupId,
        title: `Tus canciones · ${service.title} (${service.date})`,
        body: `Eres la voz principal en: ${titles.join(' · ')}. Ya puedes practicarlas en el Atril.`,
        targetAudience: 'uids',
        targetUids: [uid],
        category: 'musician_assigned',
        serviceId: service.id,
      });
    }
  };

  const replaceLeadVocal: AppContextValue['replaceLeadVocal'] = async (
    serviceId,
    itemIndex,
    name
  ) => {
    if (!currentUser || (currentUser.role !== 'admin' && currentUser.role !== 'superadmin')) return;
    const svc = store.services.find((s) => s.id === serviceId);
    const item = svc?.items[itemIndex];
    if (!svc || !item) return;
    const song = store.songs.find((s) => s.id === item.songId);
    const nextItem = withLeadVocal(item, song, name);
    const items = svc.items.map((it, i) => (i === itemIndex ? nextItem : it));
    const updatedAt = new Date().toISOString();
    if (mode === 'firebase' && db) {
      await updateDoc(doc(db, 'services', serviceId), { items, updatedAt });
    } else {
      setStore((prev) => ({
        ...prev,
        services: prev.services.map((s) => (s.id === serviceId ? { ...s, items, updatedAt } : s)),
      }));
    }
    showToast(`${name} canta "${song?.title || 'la canción'}" en ${nextItem.key}`);
    notifyLeadSingers(svc, [nextItem]);
  };

  const saveSongOrder: AppContextValue['saveSongOrder'] = async (serviceId, itemIndex, order) => {
    const svc = store.services.find((s) => s.id === serviceId);
    if (!svc?.items[itemIndex]) return;
    const items = svc.items.map((it, i) => (i === itemIndex ? withOrder(it, order) : it));
    const updatedAt = new Date().toISOString();
    if (mode === 'firebase' && db) {
      await updateDoc(doc(db, 'services', serviceId), { items, updatedAt });
    } else {
      setStore((prev) => ({
        ...prev,
        services: prev.services.map((s) => (s.id === serviceId ? { ...s, items, updatedAt } : s)),
      }));
    }
  };

  const saveServicePlan: AppContextValue['saveServicePlan'] = async (plan, options) => {
    const prevService = store.services.find((s) => s.id === plan.id);
    // Moved to another day or time, a closed service is one still to come
    const moved =
      prevService?.date !== plan.date ||
      (prevService?.time || '10:00') !== (plan.time || '10:00') ||
      prevService?.endDate !== plan.endDate;
    const finishedAt = moved ? undefined : prevService?.finishedAt;
    const counted = prevService?.countedSongIds;
    const recount = finishedAt ? countChange(plan.items, counted) : null;
    const updated: ServicePlan = {
      ...plan,
      finishedAt,
      reopenedAt: moved ? undefined : prevService?.reopenedAt,
      countedSongIds: recount ? recount.played : counted,
      crewConfirmations: keepAnswers(
        plan.crewConfirmations,
        prevService?.crew || {},
        plan.crew || {}
      ),
      updatedAt: new Date().toISOString(),
    };
    if (mode === 'firebase' && db) {
      await setDoc(doc(db, 'services', updated.id), stripUndefined(updated as unknown as Record<string, unknown>));
    } else {
      setStore((prev) => {
        const exists = prev.services.some((s) => s.id === updated.id);
        return {
          ...prev,
          services: exists
            ? prev.services.map((s) => (s.id === updated.id ? updated : s))
            : [...prev.services, updated],
        };
      });
    }
    for (const id of [...(recount?.added || []), ...(recount?.removed || [])]) {
      const song = store.songs.find((s) => s.id === id);
      if (!song) continue;
      const change = recount?.added.includes(id) ? 1 : -1;
      if (mode === 'firebase' && db) {
        await updateDoc(doc(db, 'songs', id), {
          timesPlayed: increment(change),
          updatedAt: updated.updatedAt,
        });
      } else {
        setStore((prev) => ({
          ...prev,
          songs: prev.songs.map((s) =>
            s.id === id ? { ...s, timesPlayed: s.timesPlayed + change } : s
          ),
        }));
      }
    }
    showToast('Setlist del servicio guardada');

    // #5 Detect newly assigned musicians and send personal assignment push ("Te toca servir")
    const rolesByUser = new Map<string, string[]>();
    for (const role of CREW_ROLES) {
      const nextPerson = (updated.crew?.[role] || '').trim();
      const prevPerson = (prevService?.crew?.[role] || '').trim();
      if (!nextPerson || nextPerson === '—' || nextPerson === prevPerson) continue;
      const matched = matchUsersForCrewPerson(nextPerson, updated.groupId);
      for (const u of matched) {
        if (u.uid === currentUser?.uid) continue;
        const arr = rolesByUser.get(u.uid) || [];
        arr.push(role);
        rolesByUser.set(u.uid, arr);
      }
    }
    for (const [uid, roles] of rolesByUser.entries()) {
      void dispatchSmartNotification({
        groupId: updated.groupId,
        title: `Te toca servir · ${updated.title}`,
        body: `Fuiste asignado en ${roles.join(', ')} para el ${updated.date} (${
          updated.time || '10:00'
        } hs). Abre la app para confirmar.`,
        targetAudience: 'uids',
        targetUids: [uid],
        category: 'musician_assigned',
        serviceId: updated.id,
      });
    }

    // #8 Notify whole team when Setlist is published or updated (when notifySetlist is checked)
    if (options?.notifySetlist && updated.items.length > 0) {
      const songMap = new Map(store.songs.map((s) => [s.id, s]));
      const preview = updated.items
        .map((i) => {
          const s = songMap.get(i.songId);
          return s ? `${s.title} (${i.key})` : null;
        })
        .filter(Boolean)
        .slice(0, 5)
        .join(' · ');
      const wasEmpty = !prevService || prevService.items.length === 0;
      void dispatchSmartNotification({
        groupId: updated.groupId,
        title: wasEmpty
          ? `Setlist publicada · ${updated.title} (${updated.date})`
          : `Setlist actualizada · ${updated.title} (${updated.date})`,
        body: preview
          ? `Canciones (${updated.items.length}): ${preview}. Ya puedes practicarlas en el Atril.`
          : `Hay ${updated.items.length} canciones listas en el Atril para el servicio.`,
        targetAudience: 'all',
        category: 'all_setlist_published',
        serviceId: updated.id,
      });
      notifyLeadSingers(updated, updated.items);
    }
  };

  // #7 Manual 1-tap Leader nudge to assigned musicians who haven't confirmed yet (supplements 48h cron)
  const nudgeUnconfirmedCrew = async (serviceId: string): Promise<number> => {
    const svc = store.services.find((s) => s.id === serviceId);
    if (!svc) return 0;
    const unconfirmedUids = new Set<string>();
    for (const role of CREW_ROLES) {
      const person = (svc.crew?.[role] || '').trim();
      if (!person || person === '—') continue;
      const st = svc.crewConfirmations?.[role] || 'pending';
      if (st !== 'pending') continue;
      for (const u of matchUsersForCrewPerson(person, svc.groupId)) {
        unconfirmedUids.add(u.uid);
      }
    }
    const uidList = Array.from(unconfirmedUids);
    if (uidList.length === 0) {
      showToast('No hay músicos asignados pendientes de confirmar o vinculados a usuario.', 'info');
      return 0;
    }
    await dispatchSmartNotification({
      groupId: svc.groupId,
      title: `Confirmación pendiente · ${svc.title}`,
      body: `Recuerda confirmar tu asistencia para el ${svc.date} (${
        svc.time || '10:00'
      } hs) tocando Sí, voy o No puedo en la app.`,
      targetAudience: 'uids',
      targetUids: uidList,
      category: 'musician_pending_nudge',
      serviceId: svc.id,
    });
    showToast(`Recordatorio enviado a ${uidList.length} músico(s) pendiente(s)`);
    return uidList.length;
  };

  const deleteServicePlan = async (serviceId: string) => {
    if (!currentUser || (currentUser.role !== 'admin' && currentUser.role !== 'superadmin')) return;
    if (mode === 'firebase' && db) {
      await deleteDoc(doc(db, 'services', serviceId));
    } else {
      setStore((prev) => ({
        ...prev,
        services: prev.services.filter((s) => s.id !== serviceId),
      }));
    }
    showToast('Servicio / evento eliminado', 'info');
  };

  const createEventPlans: AppContextValue['createEventPlans'] = async (payload) => {
    if (!currentUser || (currentUser.role !== 'admin' && currentUser.role !== 'superadmin')) {
      showToast('Solo administradores pueden crear servicios o eventos.', 'err');
      return 0;
    }
    const gid = activeGroupId || store.groups[0]?.id || 'grp-domingo';
    const now = new Date().toISOString();

    const start = new Date(`${payload.startDate}T12:00:00`);
    const end = payload.endDate ? new Date(`${payload.endDate}T12:00:00`) : start;
    const dayCount =
      payload.splitMultiDay && end > start
        ? Math.min(14, Math.round((end.getTime() - start.getTime()) / 86400000) + 1)
        : 1;

    const plansToCreate: ServicePlan[] = [];
    for (let i = 0; i < dayCount; i++) {
      const d = new Date(start);
      d.setDate(start.getDate() + i);
      const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
        d.getDate()
      ).padStart(2, '0')}`;
      const daySuffix = dayCount > 1 ? ` · Día ${i + 1}` : '';
      const id =
        payload.type === 'sunday' && dayCount === 1
          ? `${gid}_${iso}_${payload.time.replace(':', '')}`
          : makeId(`evt-${iso}`);
      plansToCreate.push(
        stripUndefined<ServicePlan>({
          id,
          groupId: gid,
          type: payload.type,
          date: iso,
          endDate: !payload.splitMultiDay && payload.endDate ? payload.endDate : undefined,
          time: payload.time || '10:00',
          eventName: payload.eventName?.trim() || undefined,
          title: `${payload.title.trim()}${daySuffix}`,
          notes: payload.notes?.trim() || undefined,
          items: [],
          crew: emptyCrew(),
          autoNotifyEnabled: payload.autoNotifyEnabled,
          updatedAt: now,
        })
      );
    }

    if (mode === 'firebase' && db) {
      await Promise.all(
        plansToCreate.map((p) =>
          setDoc(doc(db!, 'services', p.id), stripUndefined(p as unknown as Record<string, unknown>))
        )
      );
    } else {
      setStore((prev) => ({
        ...prev,
        services: [...prev.services, ...plansToCreate],
      }));
    }

    showToast(
      plansToCreate.length > 1
        ? `Evento creado con ${plansToCreate.length} días y recordatorio automático 1h antes`
        : `${payload.type === 'event' ? 'Evento especial' : 'Servicio'} creado (${payload.time} hs)`
    );
    return plansToCreate.length;
  };

  /** A few taps apart or from two leaders at once, each song is counted only once. */
  const finishService: AppContextValue['finishService'] = async (serviceId, skipped) => {
    if (!isLeader) return false;
    if (offline) {
      showToast('Sin conexión no se puede finalizar. Si no vuelve, se cierra solo', 'err');
      return false;
    }
    const now = new Date().toISOString();
    const known = new Set(store.songs.map((s) => s.id));
    try {
      if (mode === 'firebase' && db) {
        const database = db;
        const ref = doc(database, 'services', serviceId);
        await runTransaction(database, async (tx) => {
          const saved = (await tx.get(ref)).data() as ServicePlan | undefined;
          if (!saved) throw new Error('El servicio ya no existe');
          const liveRefs = (['leader', 'media'] as const).map((guide) => ({
            guide,
            ref: doc(database, 'liveSessions', liveSessionId(saved.groupId, guide)),
          }));
          const [leader, media] = await Promise.all(
            liveRefs.map(async (l) => ((await tx.get(l.ref)).data() as LiveSession) || null)
          );
          const items = withSkipped(saved.items, skipped);
          const { played, added, removed } = countChange(items, saved.countedSongIds);
          tx.update(ref, {
            items,
            finishedAt: now,
            reopenedAt: deleteField(),
            countedSongIds: played,
            updatedAt: now,
          });
          for (const id of [...added, ...removed].filter((songId) => known.has(songId))) {
            tx.update(
              doc(database, 'songs', id),
              added.includes(id)
                ? { timesPlayed: increment(1), lastPlayedAt: saved.date, updatedAt: now }
                : { timesPlayed: increment(-1), updatedAt: now }
            );
          }
          // Only the multimedia team can write in its session, but a leader can remove it
          const ending = sessionsOf(saved, { leader, media });
          for (const l of liveRefs) {
            if (!ending.includes(l.guide === 'leader' ? leader : media)) continue;
            if (l.guide === 'media') tx.delete(l.ref);
            else
              tx.update(l.ref, {
                active: false,
                leaderUid: currentUser?.uid,
                leaderName: currentUser?.displayName,
                updatedAt: now,
              });
          }
        });
      } else {
        const saved = store.services.find((s) => s.id === serviceId);
        if (!saved) return false;
        const items = withSkipped(saved.items, skipped);
        const { played, added, removed } = countChange(items, saved.countedSongIds);
        setStore((prev) => ({
          ...prev,
          services: prev.services.map((s) =>
            s.id === serviceId
              ? { ...s, items, finishedAt: now, reopenedAt: undefined, countedSongIds: played, updatedAt: now }
              : s
          ),
          songs: prev.songs.map((s) =>
            added.includes(s.id)
              ? { ...s, timesPlayed: s.timesPlayed + 1, lastPlayedAt: saved.date, updatedAt: now }
              : removed.includes(s.id)
                ? { ...s, timesPlayed: s.timesPlayed - 1, updatedAt: now }
                : s
          ),
        }));
        const ending = sessionsOf(saved, liveSessions);
        for (const guide of ['leader', 'media'] as const) {
          const session = liveSessions[guide];
          if (session && ending.includes(session)) {
            await writeLiveSession(guide, { ...session, active: false, updatedAt: now });
          }
        }
      }
    } catch (err) {
      console.error('Error finalizando el servicio:', err);
      showToast('No se pudo finalizar el servicio. Intenta de nuevo.', 'err');
      return false;
    }
    showToast('Servicio finalizado. Ya está en el historial');
    return true;
  };

  const reopenService = async (serviceId: string) => {
    if (!isLeader) return;
    const now = new Date().toISOString();
    if (mode === 'firebase' && db) {
      await updateDoc(doc(db, 'services', serviceId), {
        finishedAt: deleteField(),
        reopenedAt: now,
        updatedAt: now,
      });
    } else {
      setStore((prev) => ({
        ...prev,
        services: prev.services.map((s) =>
          s.id === serviceId ? { ...s, finishedAt: undefined, reopenedAt: now, updatedAt: now } : s
        ),
      }));
    }
    showToast('Servicio abierto otra vez');
  };

  const addFinalSong: AppContextValue['addFinalSong'] = async (serviceId, item, replace) => {
    if (!isLeader) return null;
    if (offline) {
      showToast('Sin conexión no se puede agregar. Ábrela desde el repertorio', 'err');
      return null;
    }
    const updatedAt = new Date().toISOString();
    try {
      if (mode === 'firebase' && db) {
        const database = db;
        const ref = doc(database, 'services', serviceId);
        return await runTransaction(database, async (tx) => {
          const saved = (await tx.get(ref)).data() as ServicePlan | undefined;
          if (!saved) throw new Error('El servicio ya no existe');
          const items = withFinalSong(saved.items, item, replace);
          tx.update(ref, { items, updatedAt });
          return items;
        });
      }
      const saved = store.services.find((s) => s.id === serviceId);
      if (!saved) return null;
      const items = withFinalSong(saved.items, item, replace);
      setStore((prev) => ({
        ...prev,
        services: prev.services.map((s) => (s.id === serviceId ? { ...s, items, updatedAt } : s)),
      }));
      return items;
    } catch (err) {
      console.error('Error agregando la canción final:', err);
      showToast('No se pudo agregar la canción. Intenta de nuevo.', 'err');
      return null;
    }
  };

  const toggleCrewConfirmation = async (
    serviceId: string,
    roleOrRoles: string | string[],
    status: CrewConfirmationStatus
  ) => {
    // Several roles of one person are saved together, so one write can't undo the other
    const roles = Array.isArray(roleOrRoles) ? roleOrRoles : [roleOrRoles];
    const role = roles.join(' y ');
    const answers = Object.fromEntries(roles.map((r) => [r, status]));
    const svc = store.services.find((s) => s.id === serviceId);
    if (!svc) return;
    const nextConfirmations: Record<string, CrewConfirmationStatus> = {
      ...(svc.crewConfirmations || {}),
      ...answers,
    };
    const now = new Date().toISOString();

    if (mode === 'firebase' && db) {
      // Only these answers: one sent late, after being offline, must not undo the others
      await updateDoc(
        doc(db, 'services', serviceId),
        'updatedAt',
        now,
        ...roles.flatMap((r) => [new FieldPath('crewConfirmations', r), status])
      );
    } else {
      setStore((prev) => ({
        ...prev,
        services: prev.services.map((s) =>
          s.id === serviceId
            ? { ...s, crewConfirmations: nextConfirmations, updatedAt: now }
            : s
        ),
      }));
    }
    showToast(
      status === 'confirmed'
        ? `Confirmado: ${role}`
        : status === 'declined'
          ? `Marcado como no disponible: ${role}`
          : `Estado reiniciado: ${role}`,
      'info'
    );

    // #1 Immediate alert to Leaders when a musician declines ("No puedo") on a service
    if (status === 'declined') {
      const personLabel = svc.crew?.[roles[0]] || currentUser?.displayName || 'Un integrante';
      const uncovered = leadsToReplace(
        { ...svc, crewConfirmations: answers },
        store.songs
      ).map(({ song, options }) =>
        options.length
          ? `${song.title} (también la canta ${options.map((v) => v.name).join(', ')})`
          : song.title
      );
      void dispatchSmartNotification({
        groupId: svc.groupId,
        title: `Baja para ${svc.title} (${svc.date})`,
        body: `${personLabel} (${role}) indicó que no podrá servir. ${
          uncovered.length ? `Tenía: ${uncovered.join(' · ')}. ` : ''
        }Revisa la agenda para asignar reemplazo.`,
        targetAudience: 'leaders',
        category: 'leader_decline',
        serviceId: svc.id,
      });
    }
  };

  // --- UNAVAILABLE DATES ---
  const addUnavailability: AppContextValue['addUnavailability'] = async ({
    startDate,
    endDate,
    reason,
  }) => {
    if (!currentUser) return false;
    const entry = stripUndefined<Unavailability>({
      id: makeId('unav'),
      uid: currentUser.uid,
      startDate,
      endDate,
      reason: reason?.trim() || undefined,
      createdAt: new Date().toISOString(),
    });
    try {
      if (mode === 'firebase' && db) {
        await setDoc(doc(db, 'unavailability', entry.id), entry);
      } else {
        setStore((prev) => ({
          ...prev,
          unavailability: [...(prev.unavailability || []), entry],
        }));
      }
    } catch (err) {
      console.error('Error guardando la fecha:', err);
      showToast('No se pudo guardar la fecha. Intenta de nuevo.', 'err');
      return false;
    }
    showToast(
      offline
        ? 'Fecha guardada. Los líderes la verán cuando haya conexión.'
        : 'Fecha guardada. Los líderes ya la pueden ver.'
    );
    return true;
  };

  const deleteUnavailability = async (id: string) => {
    try {
      if (mode === 'firebase' && db) {
        await deleteDoc(doc(db, 'unavailability', id));
      } else {
        setStore((prev) => ({
          ...prev,
          unavailability: (prev.unavailability || []).filter((u) => u.id !== id),
        }));
      }
      showToast('Fecha quitada', 'info');
    } catch (err) {
      console.error('Error quitando la fecha:', err);
      showToast('No se pudo quitar la fecha. Intenta de nuevo.', 'err');
    }
  };

  // --- LIVE STAGE MODE (FOLLOW THE LEADER) ---
  const writeLiveSession = async (guide: LiveGuide, session: LiveSession) => {
    const id = liveSessionId(session.groupId, guide);
    if (mode === 'firebase' && db) {
      await setDoc(doc(db, 'liveSessions', id), session);
      return;
    }
    (guide === 'media' ? setMediaSession : setLeaderSession)(session);
    try {
      localStorage.setItem(`ipc_live_session_${id}`, JSON.stringify(session));
    } catch {
      // ignore
    }
  };

  const broadcastLiveStage: AppContextValue['broadcastLiveStage'] = async (guide, payload) => {
    if (!currentUser || !guidesOf(currentUser).includes(guide)) return;
    // Queued now, it would put the team "en vivo" hours later, when this device reconnects
    if (offline) return;
    const gid = activeGroupId || store.groups[0]?.id;
    if (!gid) return;
    const { songId, songKey, songIndex, serviceId, place = TOP, via = 'scroll' } = payload;
    const wasAlreadyLive = Boolean(liveSessions.leader?.active || liveSessions.media?.active);
    await writeLiveSession(
      guide,
      stripUndefined<LiveSession>({
        groupId: gid,
        active: true,
        leaderUid: currentUser.uid,
        leaderName: currentUser.displayName,
        device: thisDevice(),
        serviceId: serviceId || undefined,
        songId,
        songKey,
        songIndex,
        line: place.line,
        nth: place.nth,
        via,
        updatedAt: new Date().toISOString(),
      })
    );

    // #11 Notify everyone ONLY when starting Live Stage Mode (not on every song change), and only
    // from a leader: the server doesn't let anyone else write to the whole team
    if (!wasAlreadyLive && guide === 'leader') {
      const liveSong = store.songs.find((s) => s.id === songId);
      void dispatchSmartNotification({
        groupId: gid,
        title: `${currentUser.displayName} inició el Atril en Vivo`,
        body: liveSong
          ? `Dirigiendo ahora "${liveSong.title}" (Tono ${songKey}). Abre la app y toca Seguir líder.`
          : 'Abre la app para sincronizar tus acordes en tiempo real con el líder.',
        targetAudience: 'all',
        category: 'all_live_stage',
        bypassQuietHours: true,
      });
    }
  };

  const stopLiveStage = async (guide: LiveGuide) => {
    const session = liveSessions[guide];
    if (!currentUser || !session || !isDirecting(session, currentUser.uid)) return;
    await writeLiveSession(
      guide,
      stripUndefined<LiveSession>({
        ...session,
        active: false,
        updatedAt: new Date().toISOString(),
      })
    );
    showToast('Transmisión en vivo finalizada', 'info');
  };

  // --- PROPOSALS ---
  const toggleProposalVote = async (proposalId: string) => {
    if (!currentUser) return;
    const prop = store.proposals.find((p) => p.id === proposalId);
    if (!prop || prop.status !== 'pending') return;
    const currentVotes = prop.votes || [];
    const hasVoted = currentVotes.includes(currentUser.uid);
    const nextVotes = hasVoted
      ? currentVotes.filter((uid) => uid !== currentUser.uid)
      : [...currentVotes, currentUser.uid];

    if (mode === 'firebase' && db) {
      await updateDoc(doc(db, 'proposals', proposalId), {
        votes: hasVoted ? arrayRemove(currentUser.uid) : arrayUnion(currentUser.uid),
      });
    } else {
      setStore((prev) => ({
        ...prev,
        proposals: prev.proposals.map((p) =>
          p.id === proposalId ? { ...p, votes: nextVotes } : p
        ),
      }));
    }
  };

  const updateChurchSettings = async (settings: Omit<ChurchSettings, 'updatedAt'>) => {
    if (currentUser?.role !== 'superadmin') {
      showToast('Solo el Superadmin puede cambiar la configuración de la iglesia.', 'err');
      return;
    }
    const updated: ChurchSettings = stripUndefined<ChurchSettings>({
      churchName: settings.churchName.trim() || 'Iglesia Puerta del Cielo',
      subtitle: settings.subtitle.trim(),
      logoUrl: settings.logoUrl?.trim() || DEFAULT_LOGO,
      accentColor: settings.accentColor?.trim() || '',
      updatedAt: new Date().toISOString(),
    });
    if (mode === 'firebase' && db) {
      await setDoc(doc(db, 'churchSettings', 'default'), updated);
    } else {
      setChurchSettings(updated);
      try {
        localStorage.setItem(SETTINGS_KEY, JSON.stringify(updated));
      } catch {
        // ignore
      }
    }
    showToast('Configuración de la iglesia guardada');
  };

  // --- MOBILE PUSH NOTIFICATIONS & LEADER CUSTOM PUSH ---
  const saveThisDevice = async (uid: string, token: string) => {
    if (!db) return;
    const id = await deviceRecordId(uid, token);
    const record = stripUndefined<PushTokenRecord>({
      id,
      uid,
      token,
      groupId: activeGroupId || undefined,
      platform: navigator.userAgent.slice(0, 60),
      muteReminders: deviceMuteRef.current,
      updatedAt: new Date().toISOString(),
    });
    await setDoc(doc(db, 'pushTokens', id), record);
    const previousId = savedDeviceId();
    rememberDeviceId(id);
    try {
      const mine = await getDocs(query(collection(db, 'pushTokens'), where('uid', '==', uid)));
      const records = mine.docs.map((d) => d.data() as PushTokenRecord);
      for (const old of outdatedRecords(records, record, previousId)) {
        await deleteDoc(doc(db, 'pushTokens', old));
      }
    } catch (err) {
      // A record left over does not repeat notices: the server sends one per device
      console.warn('No se pudo quitar el registro anterior de este dispositivo:', err);
    }
  };

  // Whoever already allowed notices here gets them without touching anything: this also brings
  // back the devices that lost their place when only one per person was saved. The server needs
  // to know when reminders are silenced here, because it sends them with the app closed
  useEffect(() => {
    if (mode !== 'firebase' || !currentUserUid || currentUser?.status !== 'approved') return;
    if (pushPermission !== 'granted') return;
    let left = false;
    void requestPushSubscription()
      .then(({ fcmToken }) => {
        if (fcmToken && !left) return saveThisDevice(currentUserUid, fcmToken);
      })
      .catch((err) => console.warn('No se pudo registrar este dispositivo:', err));
    return () => {
      left = true;
    };
  }, [mode, currentUserUid, currentUser?.status, deviceMuteAutoAlerts]);

  const enableMobilePush = async () => {
    const { permission, fcmToken } = await requestPushSubscription();
    setPushPermission(permission);
    if (permission === 'unsupported') {
      showToast('Tu navegador no soporta notificaciones push. En iPhone, instala la app en pantalla de inicio.', 'err');
      return;
    }
    if (permission !== 'granted') {
      showToast('Permiso de notificaciones denegado en el navegador.', 'err');
      return;
    }
    if (fcmToken && currentUser && mode === 'firebase' && db) {
      await saveThisDevice(currentUser.uid, fcmToken);
    }
    await showDeviceNotification(
      churchSettings.churchName,
      '¡Notificaciones activadas! Recibirás avisos del líder y recordatorios dominicales.'
    );
    showToast('Notificaciones activadas en este dispositivo');
  };

  const sendLeaderNotification: AppContextValue['sendLeaderNotification'] = async ({
    title,
    body,
    groupId,
  }) => {
    if (!currentUser || (currentUser.role !== 'admin' && currentUser.role !== 'superadmin')) {
      showToast('Solo líderes/administradores pueden enviar notificaciones.', 'err');
      return { dispatched: 0, mode: 'denied' };
    }
    const dispatchResult = await dispatchSmartNotification({
      groupId: groupId || 'all',
      title,
      body,
      targetAudience: 'all',
      category: 'manual',
      bypassQuietHours: true,
    });
    showToast(
      dispatchResult.dispatched > 0
        ? `Notificación enviada a ${dispatchResult.dispatched} dispositivo(s) + campana de la app`
        : 'Notificación enviada al equipo (campana y dispositivos conectados)'
    );
    return dispatchResult;
  };

  const saveNotificationPrefs: AppContextValue['saveNotificationPrefs'] = async (patch) => {
    if (!currentUser || (currentUser.role !== 'admin' && currentUser.role !== 'superadmin')) {
      showToast('Solo el líder puede configurar las automatizaciones del grupo.', 'err');
      return;
    }
    const gid = activeGroupId || store.groups[0]?.id || 'grp-domingo';
    const nextPrefs: GroupNotificationPrefs = {
      groupId: gid,
      ...patch,
      quietStart: patch.quietStart || '23:00',
      quietEnd: patch.quietEnd || '08:00',
      updatedAt: new Date().toISOString(),
    };
    if (mode === 'firebase' && db) {
      await setDoc(doc(db, 'notificationPrefs', gid), nextPrefs);
    } else {
      setStore((prev) => {
        const list = prev.notificationPrefs || [];
        const exists = list.some((p) => p.groupId === gid);
        return {
          ...prev,
          notificationPrefs: exists
            ? list.map((p) => (p.groupId === gid ? nextPrefs : p))
            : [...list, nextPrefs],
        };
      });
    }
    showToast('Preferencias de notificaciones y horario silencioso guardados');
  };

  const deleteNotification = async (id: string) => {
    if (mode === 'firebase' && db) {
      await deleteDoc(doc(db, 'notifications', id));
    } else {
      setNotifications((prev) => prev.filter((n) => n.id !== id));
    }
    showToast('Notificación eliminada', 'info');
  };

  const markNotificationsRead = () => {
    const now = new Date().toISOString();
    setLastReadAt(now);
    try {
      localStorage.setItem('ipc_notif_last_read', now);
    } catch {
      // ignore
    }
  };

  const unreadNotificationsCount = useMemo(
    () =>
      visibleUserNotifications.filter(
        (n) =>
          (n.groupId === 'all' || !activeGroupId || n.groupId === activeGroupId) &&
          (!lastReadAt || n.createdAt > lastReadAt)
      ).length,
    [visibleUserNotifications, activeGroupId, lastReadAt]
  );

  const rejectProposal = async (proposalId: string) => {
    if (!currentUser || (currentUser.role !== 'admin' && currentUser.role !== 'superadmin')) return;
    const now = new Date().toISOString();
    if (mode === 'firebase' && db) {
      await updateDoc(doc(db, 'proposals', proposalId), {
        status: 'rejected',
        reviewedByUid: currentUser.uid,
        reviewedAt: now,
      });
    } else {
      setStore((prev) => ({
        ...prev,
        proposals: prev.proposals.map((p) =>
          p.id === proposalId
            ? { ...p, status: 'rejected', reviewedByUid: currentUser.uid, reviewedAt: now }
            : p
        ),
      }));
    }
    showToast('Propuesta rechazada', 'info');
  };

  const deleteProposal = async (proposalId: string) => {
    if (mode === 'firebase' && db) {
      await deleteDoc(doc(db, 'proposals', proposalId));
    } else {
      setStore((prev) => ({
        ...prev,
        proposals: prev.proposals.filter((p) => p.id !== proposalId),
      }));
    }
    showToast('Propuesta eliminada', 'info');
  };

  const seedInitialChurchData = async () => {
    if (!currentUser || (currentUser.role !== 'admin' && currentUser.role !== 'superadmin')) {
      showToast('Solo administradores pueden cargar el repertorio inicial.', 'err');
      return;
    }
    const seed = buildSeedData();
    const targetGroup =
      store.groups.find((g) => g.id === activeGroupId) ||
      store.groups[0] || {
        ...seed.groups[0],
        adminId: currentUser.uid,
        memberIds: [currentUser.uid],
      };

    const seededSongs: Song[] = seed.songs.map((s) => ({
      ...s,
      groupId: targetGroup.id,
      createdBy: currentUser.uid,
    }));

    const seededService: ServicePlan = {
      ...seed.services[0],
      id: `${targetGroup.id}_${nextSundayISO}`,
      groupId: targetGroup.id,
      date: nextSundayISO,
    };

    if (mode === 'firebase' && db) {
      if (store.groups.length === 0) {
        await setDoc(doc(db, 'groups', targetGroup.id), stripUndefined(targetGroup as unknown as Record<string, unknown>));
        await updateDoc(doc(db, 'users', currentUser.uid), {
          groupIds: Array.from(new Set([...currentUser.groupIds, targetGroup.id])),
        });
      }
      await Promise.all(
        seededSongs.map((s) =>
          setDoc(doc(db!, 'songs', s.id), stripUndefined(s as unknown as Record<string, unknown>))
        )
      );
      await setDoc(
        doc(db, 'services', seededService.id),
        stripUndefined(seededService as unknown as Record<string, unknown>)
      );
    } else {
      setStore((prev) => ({
        ...prev,
        groups: prev.groups.length ? prev.groups : [targetGroup],
        songs: prev.songs.length ? prev.songs : seededSongs,
        services: prev.services.length ? prev.services : [seededService],
      }));
    }
    setActiveGroupId(targetGroup.id);
    showToast(`Repertorio inicial cargado (${seededSongs.length} canciones + próximo domingo)`);
  };

  // --- WEEKLY REHEARSAL & NEW-SONG STUDY PIPELINE ---
  const saveRehearsalConfig: AppContextValue['saveRehearsalConfig'] = async (patch) => {
    if (!currentUser || (currentUser.role !== 'admin' && currentUser.role !== 'superadmin')) {
      showToast('Solo el líder puede configurar el día de ensayo.', 'err');
      return;
    }
    const gid = activeGroupId || store.groups[0]?.id || 'grp-domingo';
    const overrideChanged =
      Boolean(patch.overrideNewDate) &&
      (patch.overrideNewDate !== rehearsalConfig.overrideNewDate ||
        (patch.overrideNewTime || patch.time) !==
          (rehearsalConfig.overrideNewTime || rehearsalConfig.time));

    const nextCfg = stripUndefined<RehearsalConfig>({
      groupId: gid,
      weekday: patch.weekday,
      time: patch.time || '18:30',
      notes: patch.notes?.trim() || undefined,
      overrideOriginalDate: patch.overrideOriginalDate || undefined,
      overrideNewDate: patch.overrideNewDate || undefined,
      overrideNewTime: patch.overrideNewTime || undefined,
      overrideReason: patch.overrideReason?.trim() || undefined,
      autoNotifyEnabled: patch.autoNotifyEnabled,
      lastReminderForDate: rehearsalConfig.lastReminderForDate || undefined,
      lastLeaderSummaryForDate: rehearsalConfig.lastLeaderSummaryForDate || undefined,
      attendanceDate: rehearsalConfig.attendanceDate || undefined,
      attendance: rehearsalConfig.attendance || undefined,
      updatedAt: new Date().toISOString(),
    });

    if (mode === 'firebase' && db) {
      await setDoc(doc(db, 'rehearsalConfigs', gid), nextCfg);
    } else {
      setStore((prev) => {
        const list = prev.rehearsalConfigs || [];
        const exists = list.some((c) => c.groupId === gid);
        return {
          ...prev,
          rehearsalConfigs: exists
            ? list.map((c) => (c.groupId === gid ? nextCfg : c))
            : [...list, nextCfg],
        };
      });
    }
    showToast(
      patch.overrideNewDate
        ? 'Cambio excepcional de ensayo guardado'
        : 'Día de ensayo semanal actualizado'
    );

    // #9 Notify all musicians & leader immediately when a one-time rehearsal date/time change is set
    if (overrideChanged && patch.overrideNewDate) {
      const ovTime = patch.overrideNewTime || patch.time || '18:30';
      void dispatchSmartNotification({
        groupId: gid,
        title: `Cambio de ensayo esta semana (${patch.overrideNewDate})`,
        body: `El próximo ensayo pasa por única vez al ${patch.overrideNewDate} a las ${ovTime} hs${
          patch.overrideReason ? ` · ${patch.overrideReason}` : ''
        }.`,
        targetAudience: 'all',
        category: 'all_rehearsal_override',
      });
    }
  };

  const saveRehearsalSong = async (
    payload: RehearsalSongInput,
    author: UserProfile,
    gid: string
  ): Promise<RehearsalSong> => {
    const now = new Date().toISOString();
    // What the leader adds needs nobody's approval
    const accepted = author.role === 'admin' || author.role === 'superadmin';
    const item = stripUndefined<RehearsalSong>({
      id: makeId('reh'),
      groupId: gid,
      kind: payload.kind,
      songId: payload.songId || undefined,
      title: payload.title.trim(),
      artist: payload.artist.trim() || 'Desconocido',
      suggestedKey: payload.suggestedKey || 'C',
      tempo: payload.tempo,
      bpm: payload.bpm,
      youtubeUrl: payload.youtubeUrl?.trim() || undefined,
      lyricsChords: payload.lyricsChords ?? '',
      note: payload.note?.trim() || undefined,
      rehearsalDate: nextRehearsal.date,
      postponedCount: 0,
      status: accepted ? 'studying' : 'proposed',
      votes: [author.uid],
      proposedByUid: author.uid,
      proposedByName: author.displayName,
      createdAt: now,
      updatedAt: now,
    });

    if (mode === 'firebase' && db) {
      await setDoc(doc(db, 'rehearsalSongs', item.id), item);
    } else {
      setStore((prev) => ({
        ...prev,
        rehearsalSongs: [item, ...(prev.rehearsalSongs || [])],
      }));
    }
    return item;
  };

  const proposeRehearsalSong: AppContextValue['proposeRehearsalSong'] = async (payload) => {
    if (!currentUser) return;
    const gid = activeGroupId || store.groups[0]?.id || 'grp-domingo';
    const open = [...rehearsalSongs, ...songProposals].find(
      (rs) =>
        payload.songId &&
        rs.songId === payload.songId &&
        rs.groupId === gid &&
        (rs.status === 'proposed' || rs.status === 'studying')
    );
    if (open) {
      showToast(
        open.status === 'studying'
          ? `"${open.title}" ya está en el ensayo`
          : `"${open.title}" ya está propuesta`,
        'info'
      );
      return;
    }
    const item = await saveRehearsalSong(payload, currentUser, gid);
    const accepted = item.status === 'studying';
    showToast(accepted ? 'Agregada al ensayo' : 'Propuesta enviada al líder');

    if (!accepted) {
      // #3 The leader decides whether it goes to the rehearsal
      void dispatchSmartNotification({
        groupId: gid,
        title: 'Nueva canción propuesta',
        body: `${currentUser.displayName} propuso "${item.title}" (Tono ${item.suggestedKey}) para el ensayo.`,
        targetAudience: 'leaders',
        category: 'leader_new_proposal',
      });
    } else if (item.kind === 'new_song') {
      notifyNewStudySong(item);
    }
  };

  const proposeRehearsalList: AppContextValue['proposeRehearsalList'] = async (payloads) => {
    if (!currentUser) return false;
    const gid = activeGroupId || store.groups[0]?.id || 'grp-domingo';
    const inGroup = [...rehearsalSongs, ...songProposals].filter((rs) => rs.groupId === gid);
    const pending = notInRehearsal(payloads, inGroup);
    if (pending.length === 0) {
      showToast('Esas canciones ya están en el ensayo o propuestas', 'info');
      return true;
    }
    const saved: RehearsalSong[] = [];
    try {
      for (const payload of pending) {
        saved.push(await saveRehearsalSong(payload, currentUser, gid));
      }
    } catch (err) {
      console.warn('No se pudo guardar toda la lista:', err);
    }
    const notice = listNotice(saved, currentUser.displayName);
    if (notice) void dispatchSmartNotification({ groupId: gid, ...notice });
    if (saved.length < pending.length) {
      showToast(`Se guardaron ${saved.length} de ${pending.length} canciones. Vuelve a intentar.`, 'err');
      return false;
    }
    const many = saved.length !== 1;
    showToast(
      saved[0].status === 'studying'
        ? `${saved.length} ${many ? 'canciones agregadas' : 'canción agregada'} al ensayo`
        : `${saved.length} ${many ? 'canciones propuestas' : 'canción propuesta'} para el ensayo`
    );
    return true;
  };

  // #10 Everyone hears about a new song once it is confirmed, days before the rehearsal
  const notifyNewStudySong = (rs: RehearsalSong) => {
    void dispatchSmartNotification({
      groupId: rs.groupId,
      title: `Canción nueva para estudiar · ${rs.title}`,
      body: `"${rs.title}" (Tono ${rs.suggestedKey}) está en el ensayo del ${rs.rehearsalDate}. ¡Estúdiala en casa!`,
      targetAudience: 'all',
      category: 'all_new_study_song',
    });
  };

  const isSundayProposal = (id: string) => store.proposals.some((p) => p.id === id);

  const acceptSongProposal = async (id: string) => {
    if (!currentUser || (currentUser.role !== 'admin' && currentUser.role !== 'superadmin')) return;
    const target = songProposals.find((p) => p.id === id);
    if (!target) return;
    const now = new Date().toISOString();
    const accepted = stripUndefined<RehearsalSong>({
      ...target,
      status: 'studying',
      rehearsalDate: nextRehearsal.date,
      updatedAt: now,
    });
    const fromSunday = isSundayProposal(id);
    const review = { status: 'approved' as const, reviewedByUid: currentUser.uid, reviewedAt: now };

    if (mode === 'firebase' && db) {
      const batch = writeBatch(db);
      if (fromSunday) {
        batch.set(doc(db, 'rehearsalSongs', id), accepted);
        batch.update(doc(db, 'proposals', id), review);
      } else {
        // Only these fields, to keep the votes that arrive meanwhile
        batch.update(doc(db, 'rehearsalSongs', id), {
          status: accepted.status,
          rehearsalDate: accepted.rehearsalDate,
          updatedAt: now,
        });
      }
      await untilSavedOrOffline(batch.commit());
    } else {
      setStore((prev) => ({
        ...prev,
        proposals: prev.proposals.map((p) => (p.id === id ? { ...p, ...review } : p)),
        rehearsalSongs: [
          accepted,
          ...(prev.rehearsalSongs || []).filter((rs) => rs.id !== id),
        ],
      }));
    }
    showToast(`"${target.title}" va al ensayo`);

    if (accepted.kind === 'new_song') notifyNewStudySong(accepted);
    // #6 Personal feedback push to the proposing musician
    if (target.proposedByUid !== currentUser.uid) {
      void dispatchSmartNotification({
        groupId: target.groupId,
        title: 'Tu propuesta fue aceptada',
        body: `"${target.title}" (Tono ${target.suggestedKey}) está en el ensayo del ${nextRehearsal.date}.`,
        targetAudience: 'uids',
        targetUids: [target.proposedByUid],
        category: 'musician_proposal_feedback',
      });
    }
  };

  const rejectSongProposal = async (id: string) => {
    if (!currentUser || (currentUser.role !== 'admin' && currentUser.role !== 'superadmin')) return;
    if (isSundayProposal(id)) return rejectProposal(id);
    const patch = { status: 'rejected' as const, updatedAt: new Date().toISOString() };
    if (mode === 'firebase' && db) {
      await updateDoc(doc(db, 'rehearsalSongs', id), patch);
    } else {
      setStore((prev) => ({
        ...prev,
        rehearsalSongs: (prev.rehearsalSongs || []).map((rs) =>
          rs.id === id ? { ...rs, ...patch } : rs
        ),
      }));
    }
    showToast('Propuesta descartada', 'info');
  };

  const toggleSongProposalVote = (id: string) =>
    isSundayProposal(id) ? toggleProposalVote(id) : toggleRehearsalSongVote(id);

  const deleteSongProposal = (id: string) =>
    isSundayProposal(id) ? deleteProposal(id) : deleteRehearsalSong(id);

  const updateRehearsalSongDraft: AppContextValue['updateRehearsalSongDraft'] = async (
    id,
    patch
  ) => {
    if (!currentUser || (currentUser.role !== 'admin' && currentUser.role !== 'superadmin')) return;
    const target = (store.rehearsalSongs || []).find((s) => s.id === id);
    if (!target) return;
    const updated = stripUndefined<RehearsalSong>({
      ...target,
      title: patch.title.trim(),
      artist: patch.artist.trim() || 'Desconocido',
      suggestedKey: patch.suggestedKey || 'C',
      tempo: patch.tempo,
      bpm: patch.bpm,
      youtubeUrl: patch.youtubeUrl?.trim() || undefined,
      rehearsalNotes: patch.rehearsalNotes?.trim() || undefined,
      lyricsChords: patch.lyricsChords,
      note: patch.note?.trim() || undefined,
      updatedAt: new Date().toISOString(),
    });

    if (mode === 'firebase' && db) {
      await setDoc(doc(db, 'rehearsalSongs', id), updated);
    } else {
      setStore((prev) => ({
        ...prev,
        rehearsalSongs: (prev.rehearsalSongs || []).map((s) => (s.id === id ? updated : s)),
      }));
    }
    showToast('Acordes y letra en ensayo actualizados');
  };

  const toggleRehearsalSongVote = async (id: string) => {
    if (!currentUser) return;
    const target = (store.rehearsalSongs || []).find((s) => s.id === id);
    if (!target || target.status !== 'studying') return;
    const cur = target.votes || [];
    const nextVotes = cur.includes(currentUser.uid)
      ? cur.filter((u) => u !== currentUser.uid)
      : [...cur, currentUser.uid];
    const now = new Date().toISOString();

    if (mode === 'firebase' && db) {
      await updateDoc(doc(db, 'rehearsalSongs', id), {
        votes: cur.includes(currentUser.uid)
          ? arrayRemove(currentUser.uid)
          : arrayUnion(currentUser.uid),
        updatedAt: now,
      });
    } else {
      setStore((prev) => ({
        ...prev,
        rehearsalSongs: (prev.rehearsalSongs || []).map((s) =>
          s.id === id ? { ...s, votes: nextVotes, updatedAt: now } : s
        ),
      }));
    }
  };

  const toggleRehearsalSongStudied = async (id: string) => {
    if (!currentUser) return;
    const target = (store.rehearsalSongs || []).find((s) => s.id === id);
    if (!target || target.status !== 'studying') return;
    const cur = target.studiedByUids || [];
    const hasStudied = cur.includes(currentUser.uid);
    const nextStudied = hasStudied
      ? cur.filter((u) => u !== currentUser.uid)
      : [...cur, currentUser.uid];
    const now = new Date().toISOString();

    if (mode === 'firebase' && db) {
      await updateDoc(doc(db, 'rehearsalSongs', id), {
        studiedByUids: hasStudied ? arrayRemove(currentUser.uid) : arrayUnion(currentUser.uid),
        updatedAt: now,
      });
    } else {
      setStore((prev) => ({
        ...prev,
        rehearsalSongs: (prev.rehearsalSongs || []).map((s) =>
          s.id === id ? { ...s, studiedByUids: nextStudied, updatedAt: now } : s
        ),
      }));
    }
    showToast(hasStudied ? 'Marcada como pendiente de repaso' : 'Marcada como estudiada en casa');
  };

  const setRehearsalAttendance = async (status: RehearsalAttendanceStatus) => {
    if (!currentUser) return;
    const gid = activeGroupId || store.groups[0]?.id || 'grp-domingo';
    const now = new Date().toISOString();
    const existingCfg = (store.rehearsalConfigs || []).find((c) => c.groupId === gid);

    const baseAttendance =
      rehearsalConfig.attendanceDate === nextRehearsal.date && rehearsalConfig.attendance
        ? rehearsalConfig.attendance
        : {};

    const entry = stripUndefined<RehearsalAttendee>({
      name: currentUser.displayName,
      instrument: currentUser.instrument || undefined,
      status,
      updatedAt: now,
    });

    const nextAttendance: Record<string, RehearsalAttendee> = {
      ...baseAttendance,
      [currentUser.uid]: entry,
    };

    if (mode === 'firebase' && db) {
      if (existingCfg) {
        const cfgRef = doc(db, 'rehearsalConfigs', gid);
        if (existingCfg.attendanceDate === nextRehearsal.date) {
          await updateDoc(cfgRef, 'updatedAt', now, new FieldPath('attendance', currentUser.uid), entry);
        } else {
          await updateDoc(cfgRef, {
            attendanceDate: nextRehearsal.date,
            attendance: nextAttendance,
            updatedAt: now,
          });
        }
      } else {
        const initCfg = stripUndefined<RehearsalConfig>({
          groupId: gid,
          weekday: rehearsalConfig.weekday,
          time: rehearsalConfig.time || '18:30',
          autoNotifyEnabled: true,
          attendanceDate: nextRehearsal.date,
          attendance: nextAttendance,
          updatedAt: now,
        });
        await setDoc(doc(db, 'rehearsalConfigs', gid), initCfg);
      }
    } else {
      const updatedCfg: RehearsalConfig = {
        ...rehearsalConfig,
        attendanceDate: nextRehearsal.date,
        attendance: nextAttendance,
        updatedAt: now,
      };
      setStore((prev) => {
        const list = prev.rehearsalConfigs || [];
        return {
          ...prev,
          rehearsalConfigs: existingCfg
            ? list.map((c) => (c.groupId === gid ? updatedCfg : c))
            : [...list, updatedCfg],
        };
      });
    }

    showToast(
      status === 'going'
        ? 'Asistencia al ensayo confirmada'
        : status === 'late'
          ? 'Avisaste que llegas un poco tarde'
          : 'Avisaste que no puedes asistir al ensayo',
      'info'
    );

    // #1 Immediate alert to Leaders when a musician marks "No puedo" for rehearsal
    if (status === 'cant') {
      void dispatchSmartNotification({
        groupId: gid,
        title: `Baja en ensayo (${nextRehearsal.date})`,
        body: `${currentUser.displayName}${
          currentUser.instrument ? ` (${currentUser.instrument})` : ''
        } avisó que no podrá asistir al próximo ensayo.`,
        targetAudience: 'leaders',
        category: 'leader_decline',
      });
    }
  };

  const promoteRehearsalSongToRepertoire = async (id: string) => {
    if (!currentUser || (currentUser.role !== 'admin' && currentUser.role !== 'superadmin')) return;
    const target = (store.rehearsalSongs || []).find((s) => s.id === id);
    if (!target) return;

    const createdSong = await saveSong({
      groupId: target.groupId,
      title: target.title,
      artist: target.artist,
      originalKey: target.suggestedKey,
      tempo: target.tempo,
      bpm: target.bpm,
      youtubeUrl: target.youtubeUrl,
      rehearsalNotes: target.rehearsalNotes,
      lyricsChords: target.lyricsChords,
    });

    const now = new Date().toISOString();
    if (mode === 'firebase' && db) {
      await updateDoc(doc(db, 'rehearsalSongs', id), { status: 'promoted', updatedAt: now });
    } else {
      setStore((prev) => ({
        ...prev,
        rehearsalSongs: (prev.rehearsalSongs || []).map((s) =>
          s.id === id ? { ...s, status: 'promoted', updatedAt: now } : s
        ),
      }));
    }

    showToast(`"${target.title}" ya está en el repertorio`);

    // #6 Personal feedback push to the proposing musician when their new song enters the repertoire
    if (target.proposedByUid && target.proposedByUid !== currentUser.uid) {
      void dispatchSmartNotification({
        groupId: target.groupId,
        title: 'Tu canción nueva entró al repertorio',
        body: `"${target.title}" ya forma parte del repertorio oficial del grupo.`,
        targetAudience: 'uids',
        targetUids: [target.proposedByUid],
        category: 'musician_proposal_feedback',
      });
    }
  };

  const moveRehearsalToService: AppContextValue['moveRehearsalToService'] = async (
    plan,
    readyIds,
    laterIds,
    notify
  ) => {
    if (!currentUser || (currentUser.role !== 'admin' && currentUser.role !== 'superadmin')) {
      return false;
    }
    const now = new Date().toISOString();
    const open = rehearsalSongs.filter((rs) => rs.status === 'studying');
    const ready = readyIds
      .map((id) => open.find((rs) => rs.id === id))
      .filter((rs) => rs !== undefined)
      .filter((rs) => !missingForSetlist(rs, store.songs));
    if (ready.length === 0) {
      showToast('Esas canciones ya no están en el ensayo.', 'info');
      return false;
    }

    // New songs enter the repertoire on their way to the setlist
    const created: Song[] = [];
    const rehearsed = ready.map((rs) => {
      const saved = rs.kind === 'new_song' ? undefined : store.songs.find((x) => x.id === rs.songId);
      if (saved) return { song: saved, key: rs.suggestedKey, isNew: false };
      const song = stripUndefined<Song>({
        id: makeId('song'),
        groupId: rs.groupId,
        title: rs.title,
        artist: rs.artist,
        originalKey: rs.suggestedKey,
        tempo: rs.tempo,
        bpm: rs.bpm,
        youtubeUrl: rs.youtubeUrl,
        rehearsalNotes: rs.rehearsalNotes,
        lyricsChords: rs.lyricsChords,
        timesPlayed: 0,
        createdBy: currentUser.uid,
        updatedAt: now,
      });
      created.push(song);
      return { song, key: rs.suggestedKey, isNew: true };
    });

    // The latest version of the service: someone may have changed it with the sheet open
    const saved = store.services.find((x) => x.id === plan.id);
    const base = saved || plan;
    const items = withRehearsed(base, rehearsed);
    const updated: ServicePlan = { ...base, items, updatedAt: now };

    const patches = new Map<string, Partial<RehearsalSong>>();
    ready.forEach((rs, index) =>
      patches.set(rs.id, {
        status: rs.kind === 'new_song' ? 'promoted' : 'practiced',
        songId: rehearsed[index].song.id,
        updatedAt: now,
      })
    );
    for (const rs of open.filter((x) => laterIds.includes(x.id))) {
      patches.set(rs.id, {
        rehearsalDate: turnAfter(rs, nextRehearsal),
        postponedCount: Math.min(100, (rs.postponedCount || 0) + 1),
        updatedAt: now,
      });
    }

    if (mode === 'firebase' && db) {
      // All or nothing, so that no song is left halfway between the rehearsal and the service
      const batch = writeBatch(db);
      for (const song of created) batch.set(doc(db, 'songs', song.id), song);
      if (saved) batch.update(doc(db, 'services', saved.id), { items, updatedAt: now });
      else batch.set(doc(db, 'services', updated.id), stripUndefined(updated));
      for (const [id, patch] of patches) batch.update(doc(db, 'rehearsalSongs', id), patch);
      try {
        await untilSavedOrOffline(batch.commit());
      } catch (err) {
        console.warn('No se pudo armar la setlist:', err);
        showToast('No se pudo guardar. Prueba de nuevo.', 'err');
        return false;
      }
    } else {
      setStore((prev) => ({
        ...prev,
        songs: [...created, ...prev.songs],
        services: saved
          ? prev.services.map((x) => (x.id === updated.id ? updated : x))
          : [...prev.services, updated],
        rehearsalSongs: (prev.rehearsalSongs || []).map((rs) => ({ ...rs, ...patches.get(rs.id) })),
      }));
    }
    showToast('Las canciones del ensayo ya están en la setlist');

    const known = [...created, ...store.songs];
    if (notify) {
      const titles = items
        .map((i) => [known.find((x) => x.id === i.songId)?.title, i.key])
        .filter(([title]) => title)
        .map(([title, key]) => `${title} (${key})`)
        .slice(0, 5)
        .join(' · ');
      void dispatchSmartNotification({
        groupId: updated.groupId,
        title: `Setlist lista · ${updated.title} (${updated.date})`,
        body: `Canciones (${items.length}): ${titles}. Ya puedes practicarlas en el Atril.`,
        targetAudience: 'all',
        category: 'all_setlist_published',
        serviceId: updated.id,
      });
      notifyLeadSingers(updated, items, known);
    }
    // #6 Personal feedback to whoever proposed a new song
    for (const rs of ready) {
      if (rs.kind !== 'new_song' || rs.proposedByUid === currentUser.uid) continue;
      void dispatchSmartNotification({
        groupId: rs.groupId,
        title: 'Tu canción nueva entró al repertorio',
        body: `"${rs.title}" se estrena en el servicio del ${updated.date}.`,
        targetAudience: 'uids',
        targetUids: [rs.proposedByUid],
        category: 'musician_proposal_feedback',
      });
    }
    return true;
  };

  const markRehearsalPracticeDone = async (id: string) => {
    if (!currentUser || (currentUser.role !== 'admin' && currentUser.role !== 'superadmin')) return;
    const now = new Date().toISOString();
    if (mode === 'firebase' && db) {
      await updateDoc(doc(db, 'rehearsalSongs', id), { status: 'practiced', updatedAt: now });
    } else {
      setStore((prev) => ({
        ...prev,
        rehearsalSongs: (prev.rehearsalSongs || []).map((s) =>
          s.id === id ? { ...s, status: 'practiced', updatedAt: now } : s
        ),
      }));
    }
    showToast('Marcada como ensayada');
  };

  const postponeRehearsalSong = async (id: string) => {
    if (!currentUser || (currentUser.role !== 'admin' && currentUser.role !== 'superadmin')) return;
    const target = (store.rehearsalSongs || []).find((s) => s.id === id);
    if (!target) return;

    const nextDateISO = nextRehearsal.followingRehearsalDate;
    const nextCount = (target.postponedCount || 0) + 1;
    const now = new Date().toISOString();

    if (mode === 'firebase' && db) {
      await updateDoc(doc(db, 'rehearsalSongs', id), {
        rehearsalDate: nextDateISO,
        postponedCount: nextCount,
        updatedAt: now,
      });
    } else {
      setStore((prev) => ({
        ...prev,
        rehearsalSongs: (prev.rehearsalSongs || []).map((s) =>
          s.id === id
            ? { ...s, rehearsalDate: nextDateISO, postponedCount: nextCount, updatedAt: now }
            : s
        ),
      }));
    }
    showToast('Queda para el próximo ensayo', 'info');
  };

  const deleteRehearsalSong = async (id: string) => {
    if (mode === 'firebase' && db) {
      await deleteDoc(doc(db, 'rehearsalSongs', id));
    } else {
      setStore((prev) => ({
        ...prev,
        rehearsalSongs: (prev.rehearsalSongs || []).filter((s) => s.id !== id),
      }));
    }
    showToast('Canción retirada de ensayo', 'info');
  };

  // --- MUSICIAN SONG ARRANGEMENT / CHORD / LYRIC EDIT PROPOSALS ---
  const proposeSongEdit: AppContextValue['proposeSongEdit'] = async (payload) => {
    if (!currentUser) return;
    const song = store.songs.find((s) => s.id === payload.songId);
    if (!song) {
      showToast('Solo puedes proponer cambios sobre canciones ya existentes en el repertorio.', 'err');
      return;
    }
    const gid = activeGroupId || song.groupId || store.groups[0]?.id || 'grp-domingo';
    const edit = stripUndefined<SongEditProposal>({
      id: makeId('edt'),
      groupId: gid,
      songId: song.id,
      songTitle: song.title,
      proposedByUid: currentUser.uid,
      proposedByName: currentUser.displayName,
      originalKey: song.originalKey,
      proposedKey: payload.proposedKey || song.originalKey,
      originalRehearsalNotes: song.rehearsalNotes || undefined,
      proposedRehearsalNotes: payload.proposedRehearsalNotes?.trim() || undefined,
      originalLyricsChords: song.lyricsChords,
      proposedLyricsChords: payload.proposedLyricsChords,
      summaryNote: payload.summaryNote.trim(),
      status: 'pending',
      createdAt: new Date().toISOString(),
    });

    if (mode === 'firebase' && db) {
      await setDoc(doc(db, 'songEdits', edit.id), edit);
    } else {
      setStore((prev) => ({
        ...prev,
        songEdits: [edit, ...(prev.songEdits || [])],
      }));
    }
    showToast('Propuesta de arreglo enviada al líder para revisión');

    // #3 Alert Leaders of new Song Arrangement / Key / Lyric Edit proposal
    void dispatchSmartNotification({
      groupId: gid,
      title: `Arreglo propuesto en ${song.title}`,
      body: `${currentUser.displayName}: “${edit.summaryNote}”${
        edit.originalKey !== edit.proposedKey
          ? ` (Tono ${edit.originalKey} → ${edit.proposedKey})`
          : ''
      }.`,
      targetAudience: 'leaders',
      category: 'leader_new_proposal',
    });
  };

  const acceptSongEdit = async (editId: string) => {
    if (!currentUser || (currentUser.role !== 'admin' && currentUser.role !== 'superadmin')) {
      showToast('Solo el líder puede aprobar arreglos.', 'err');
      return;
    }
    const edit = (store.songEdits || []).find((e) => e.id === editId);
    if (!edit) return;
    const song = store.songs.find((s) => s.id === edit.songId);
    if (!song) {
      showToast('La canción original ya no existe en el repertorio.', 'err');
      return;
    }

    const now = new Date().toISOString();
    const updatedSong: Song = stripUndefined<Song>({
      ...song,
      originalKey: edit.proposedKey,
      rehearsalNotes: edit.proposedRehearsalNotes || undefined,
      lyricsChords: edit.proposedLyricsChords,
      updatedAt: now,
    });

    if (mode === 'firebase' && db) {
      await setDoc(
        doc(db, 'songs', song.id),
        stripUndefined(updatedSong as unknown as Record<string, unknown>)
      );
      await updateDoc(doc(db, 'songEdits', editId), {
        status: 'accepted',
        reviewedByUid: currentUser.uid,
        reviewedAt: now,
      });
    } else {
      setStore((prev) => ({
        ...prev,
        songs: prev.songs.map((s) => (s.id === song.id ? updatedSong : s)),
        songEdits: (prev.songEdits || []).map((e) =>
          e.id === editId
            ? { ...e, status: 'accepted', reviewedByUid: currentUser.uid, reviewedAt: now }
            : e
        ),
      }));
    }
    showToast(`Arreglo aceptado · "${song.title}" actualizada en todos los dispositivos`);

    // #6 Personal feedback push to the musician who proposed the edit
    if (edit.proposedByUid && edit.proposedByUid !== currentUser.uid) {
      void dispatchSmartNotification({
        groupId: edit.groupId,
        title: `Arreglo aceptado · ${song.title}`,
        body: `El líder aprobó tu propuesta (“${edit.summaryNote}”). Ya está activa en el repertorio.`,
        targetAudience: 'uids',
        targetUids: [edit.proposedByUid],
        category: 'musician_proposal_feedback',
      });
    }

    // #12 If this song is scheduled in any upcoming service, sync matching keys & alert ALL musicians!
    const todayISO = new Date().toISOString().slice(0, 10);
    const affectedUpcomingServices = store.services.filter(
      (s) =>
        s.date >= todayISO &&
        (!edit.groupId || s.groupId === edit.groupId) &&
        s.items.some((i) => i.songId === song.id)
    );

    if (affectedUpcomingServices.length > 0) {
      if (edit.originalKey !== edit.proposedKey) {
        for (const svc of affectedUpcomingServices) {
          const nextItems = svc.items.map((it) =>
            it.songId === song.id &&
            it.key === edit.originalKey &&
            !findVocalist(song, it.leadVocal)
              ? { ...it, key: edit.proposedKey }
              : it
          );
          const patchedSvc: ServicePlan = { ...svc, items: nextItems, updatedAt: now };
          if (mode === 'firebase' && db) {
            await setDoc(
              doc(db, 'services', svc.id),
              stripUndefined(patchedSvc as unknown as Record<string, unknown>)
            );
          } else {
            setStore((prev) => ({
              ...prev,
              services: prev.services.map((s) => (s.id === svc.id ? patchedSvc : s)),
            }));
          }
        }
      }

      const nextDateLabel = affectedUpcomingServices[0].date;
      void dispatchSmartNotification({
        groupId: edit.groupId,
        title: `Cambio en canción de esta semana · ${song.title}`,
        body:
          edit.originalKey !== edit.proposedKey
            ? `Cambió la tonalidad de ${edit.originalKey} a ${edit.proposedKey} (${edit.summaryNote}) para el servicio del ${nextDateLabel}.`
            : `Se actualizó el arreglo/letra de "${song.title}" (${edit.summaryNote}) para el servicio del ${nextDateLabel}.`,
        targetAudience: 'all',
        category: 'all_weekly_song_updated',
      });
    }
  };

  const rejectSongEdit = async (editId: string) => {
    if (!currentUser || (currentUser.role !== 'admin' && currentUser.role !== 'superadmin')) return;
    const now = new Date().toISOString();
    if (mode === 'firebase' && db) {
      await updateDoc(doc(db, 'songEdits', editId), {
        status: 'rejected',
        reviewedByUid: currentUser.uid,
        reviewedAt: now,
      });
    } else {
      setStore((prev) => ({
        ...prev,
        songEdits: (prev.songEdits || []).map((e) =>
          e.id === editId
            ? { ...e, status: 'rejected', reviewedByUid: currentUser.uid, reviewedAt: now }
            : e
        ),
      }));
    }
    showToast('Propuesta de arreglo descartada', 'info');
  };

  const deleteSongEdit = async (editId: string) => {
    if (mode === 'firebase' && db) {
      await deleteDoc(doc(db, 'songEdits', editId));
    } else {
      setStore((prev) => ({
        ...prev,
        songEdits: (prev.songEdits || []).filter((e) => e.id !== editId),
      }));
    }
    showToast('Propuesta eliminada', 'info');
  };

  // --- BACKUP ---
  const exportBackupJSON = () => {
    return JSON.stringify(
      {
        version: '1.1',
        exportedAt: new Date().toISOString(),
        exportedBy: currentUser?.email || 'admin',
        church: 'Iglesia Puerta del Cielo',
        summary: {
          groups: store.groups.length,
          songs: store.songs.length,
          fastSongs: store.songs.filter((s) => s.tempo === 'rapida').length,
          slowSongs: store.songs.filter((s) => s.tempo === 'lenta').length,
          services: store.services.length,
          proposals: store.proposals.length,
        },
        groups: store.groups,
        songs: store.songs,
        services: store.services,
        proposals: store.proposals,
        rehearsalConfigs: store.rehearsalConfigs || [],
        rehearsalSongs: store.rehearsalSongs || [],
        songEdits: store.songEdits || [],
      },
      null,
      2
    );
  };

  const requestBackups = async (query = ''): Promise<unknown> => {
    const endpoint =
      (import.meta.env.VITE_BACKUPS_API_URL as string | undefined)?.trim() ||
      'https://ipc-setlists-iglesia.netlify.app/.netlify/functions/backups';
    const idToken = await auth?.currentUser?.getIdToken();
    const res = await fetch(endpoint + query, { headers: { Authorization: `Bearer ${idToken}` } });
    if (!res.ok) throw new Error(`Backups: ${res.status}`);
    return res.json();
  };

  const listAutoBackups = async () =>
    ((await requestBackups()) as { backups: string[] }).backups;

  const readAutoBackup = async (id: string) =>
    (await requestBackups(`?id=${encodeURIComponent(id)}`)) as BackupCopy;

  const recoverFromBackup: AppContextValue['recoverFromBackup'] = async ({
    songs = [],
    services = [],
  }) => {
    if (!currentUser || !db) return;
    const batch = writeBatch(db);
    for (const saved of songs) {
      const current = store.songs.find((s) => s.id === saved.id);
      const song = recoveredSong(saved, current, currentUser.uid);
      batch.set(doc(db, 'songs', song.id), stripUndefined(song));
    }
    for (const saved of services) {
      const service = recoveredService(
        saved,
        store.services.find((s) => s.id === saved.id)
      );
      // Its group may have been deleted, and nobody would see it there
      if (!store.groups.some((g) => g.id === service.groupId)) service.groupId = activeGroupId;
      batch.set(doc(db, 'services', service.id), stripUndefined(service));
    }
    await untilSavedOrOffline(batch.commit());
  };

  const importBackupJSON = async (json: string) => {
    const parsed = JSON.parse(json) as Partial<LocalStore>;
    if (!Array.isArray(parsed.songs)) {
      throw new Error('Archivo JSON inválido: falta la lista de canciones.');
    }
    if (mode === 'firebase' && db) {
      if (Array.isArray(parsed.groups)) {
        await Promise.all(
          parsed.groups.map((g) =>
            setDoc(doc(db!, 'groups', g.id), stripUndefined(g as unknown as Record<string, unknown>))
          )
        );
      }
      await Promise.all(
        parsed.songs.map((s) => {
          // firestore.rules: whoever creates a document is its author, and that never changes
          const current = store.songs.find((x) => x.id === s.id);
          const createdBy = current?.createdBy ?? currentUser?.uid ?? s.createdBy;
          const sheetPages = current ? current.sheetPages : s.sheetPages;
          return setDoc(doc(db!, 'songs', s.id), stripUndefined({ ...s, createdBy, sheetPages }));
        })
      );
      if (Array.isArray(parsed.services)) {
        await Promise.all(
          parsed.services.map((s) =>
            setDoc(doc(db!, 'services', s.id), stripUndefined(s as unknown as Record<string, unknown>))
          )
        );
      }
      if (Array.isArray(parsed.proposals)) {
        await Promise.all(
          parsed.proposals.map((p) =>
            setDoc(doc(db!, 'proposals', p.id), stripUndefined(p as unknown as Record<string, unknown>))
          )
        );
      }
    } else {
      setStore((prev) => ({
        ...prev,
        groups: Array.isArray(parsed.groups) && parsed.groups.length ? parsed.groups : prev.groups,
        songs: parsed.songs!,
        services: Array.isArray(parsed.services) ? parsed.services : prev.services,
        proposals: Array.isArray(parsed.proposals) ? parsed.proposals : prev.proposals,
      }));
    }
    showToast(`Respaldo restaurado (${parsed.songs.length} canciones)`);
  };

  return (
    <AppContext.Provider
      value={{
        mode,
        loading,
        sessionStep,
        dataReady,
        offline,
        currentUser,
        users: store.users,
        groups: store.groups,
        songs: store.songs,
        services: store.services,
        proposals: store.proposals,
        activeGroupId,
        setActiveGroupId,
        activeGroup,
        nextSundayISO,
        toast,
        showToast,
        loginWithGoogle,
        loginWithEmail,
        registerWithEmail,
        resetPassword,
        unverifiedEmail,
        resendVerification,
        checkEmailVerified,
        loginDemoAs,
        logout,
        createGroup,
        updateGroup,
        deleteGroup,
        joinGroup,
        requestGroup,
        approveUser,
        rejectUser,
        updateMember,
        removeMemberAccess,
        inviteMember,
        deleteInvite,
        deleteOldInvite,
        saveSong,
        deleteSong,
        updateSongKey,
        updateSongLyrics,
        saveSongAudio,
        addSheetPages,
        removeSheetPage,
        importSongsBatch,
        saveServicePlan,
        saveSongOrder,
        replaceLeadVocal,
        nudgeUnconfirmedCrew,
        deleteServicePlan,
        createEventPlans,
        finishService,
        reopenService,
        addFinalSong,
        toggleCrewConfirmation,
        unavailability: store.unavailability || [],
        invites: store.invites || [],
        addUnavailability,
        deleteUnavailability,
        liveSessions,
        broadcastLiveStage,
        stopLiveStage,
        songProposals,
        acceptSongProposal,
        rejectSongProposal,
        toggleSongProposalVote,
        deleteSongProposal,
        churchSettings,
        updateChurchSettings,
        notifications: visibleUserNotifications,
        unreadNotificationsCount,
        pushPermission,
        registeredTokensCount: pushTokens.length,
        enableMobilePush,
        sendLeaderNotification,
        deleteNotification,
        markNotificationsRead,
        notificationPrefs,
        saveNotificationPrefs,
        deviceMuteAutoAlerts,
        setDeviceMuteAutoAlerts,
        rehearsalConfig,
        nextRehearsal,
        rehearsalSongs,
        saveRehearsalConfig,
        proposeRehearsalSong,
        proposeRehearsalList,
        updateRehearsalSongDraft,
        toggleRehearsalSongVote,
        toggleRehearsalSongStudied,
        setRehearsalAttendance,
        promoteRehearsalSongToRepertoire,
        moveRehearsalToService,
        markRehearsalPracticeDone,
        postponeRehearsalSong,
        deleteRehearsalSong,
        songEdits,
        personalNotes,
        savePersonalNotes,
        saveStrokes,
        proposeSongEdit,
        acceptSongEdit,
        rejectSongEdit,
        deleteSongEdit,
        exportBackupJSON,
        importBackupJSON,
        listAutoBackups,
        readAutoBackup,
        recoverFromBackup,
        seedInitialChurchData,
      }}
    >
      {children}
    </AppContext.Provider>
  );
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp debe usarse dentro de AppProvider');
  return ctx;
}
