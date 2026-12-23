/**
 * Slows down whoever tries many passwords or creates many accounts from one device. It lives
 * in the browser, so it is only the first barrier: Firebase limits attempts on the server,
 * and an account without a verified email can't write anything (firestore.rules).
 */

const STORAGE_KEY = 'ipc_signin_guard_v1';

const MINUTE = 60_000;
const FAILURES_ALLOWED = 5;
const FIRST_WAIT = MINUTE / 2;
const LONGEST_WAIT = 15 * MINUTE;
const FORGET_FAILURES_AFTER = 60 * MINUTE;
/** A team can sign up on one shared tablet, so this is not a tight limit. */
const ACCOUNTS_PER_HOUR = 5;
export const EMAIL_WAIT = MINUTE;
/** Nobody fills in the sign-up form faster than this. */
export const FASTEST_SIGNUP = 3000;

export interface GuardState {
  failures: number;
  lastFailure: number;
  accounts: number[];
  lastEmail: number;
}

export const NO_ATTEMPTS: GuardState = { failures: 0, lastFailure: 0, accounts: [], lastEmail: 0 };

const remaining = (until: number, now: number) => Math.max(0, until - now);

export function afterFailure(state: GuardState, now: number): GuardState {
  const forgotten = now - state.lastFailure > FORGET_FAILURES_AFTER;
  return { ...state, failures: forgotten ? 1 : state.failures + 1, lastFailure: now };
}

/** Milliseconds to wait before another password: none for the first failures, then doubling. */
export function signInWait(state: GuardState, now: number): number {
  const extra = state.failures - FAILURES_ALLOWED;
  if (extra < 0) return 0;
  return remaining(state.lastFailure + Math.min(FIRST_WAIT * 2 ** extra, LONGEST_WAIT), now);
}

export function afterSignUp(state: GuardState, now: number): GuardState {
  const recent = state.accounts.filter((at) => now - at < 60 * MINUTE);
  return { ...state, accounts: [...recent, now] };
}

export function signUpWait(state: GuardState, now: number): number {
  const recent = state.accounts.filter((at) => now - at < 60 * MINUTE);
  if (recent.length < ACCOUNTS_PER_HOUR) return 0;
  return remaining(recent[recent.length - ACCOUNTS_PER_HOUR] + 60 * MINUTE, now);
}

/** Between two emails sent by Firebase: password reset or address confirmation. */
export function emailWait(state: GuardState, now: number): number {
  return remaining(state.lastEmail + EMAIL_WAIT, now);
}

/** "30 segundos", "1 minuto" */
export function waitLabel(ms: number): string {
  const seconds = Math.ceil(ms / 1000);
  if (seconds < 60) return seconds === 1 ? '1 segundo' : `${seconds} segundos`;
  const minutes = Math.ceil(seconds / 60);
  return minutes === 1 ? '1 minuto' : `${minutes} minutos`;
}

export function loadGuard(): GuardState {
  try {
    return { ...NO_ATTEMPTS, ...JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}') };
  } catch {
    return NO_ATTEMPTS;
  }
}

export function saveGuard(state: GuardState) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Private browsing: Firebase still limits attempts
  }
}
