// ============================================================================
// lib/offlineQueue.ts — a small local write-queue for the handful of actions
// most likely to happen while offline: check-ins, journal entries, and
// challenge completions. Everything else in the app either already lives
// fully local-only (lib/localStore.ts's trackers) or is low-frequency enough
// that a raw "you're offline" toast (lib/OfflineBanner.tsx) is an honest,
// sufficient response.
// ----------------------------------------------------------------------------
// Deliberately reuses the real save functions (saveCheckin/saveJournal/
// completeChallenge from lib/actions.ts) for replay — there is exactly one
// code path for "how a check-in gets saved," whether it happens live or on
// reconnect. This module only adds persistence + retry timing around that
// one path, never a second implementation of it.
//
// Persisted via lib/localStore.ts's getJSON/setJSON under 'eq_offline_queue_v1',
// which routes through the same secure (Keychain/Keystore-backed) storage as
// the app's other sensitive local-only data — a queued journal entry's full
// text sits at rest on-device until it syncs, same privacy bar as anywhere
// else the app keeps something sensitive locally.
//
// Draining is triggered two ways: (1) lib/offlineStatus.ts's onOfflineChange
// firing false->transition (we just came back online), and (2) once on cold
// start (app/_layout.tsx), in case items were queued in a previous session
// that was killed before reconnecting.
// ============================================================================

import { getJSON, setJSON } from './localStore';
import { onOfflineChange, isOffline } from './offlineStatus';
import { saveCheckin, saveJournal, completeChallenge } from './actions';
import { ReflectionPayload } from '../backend/lib/verificationTemplates';

const QUEUE_KEY = 'eq_offline_queue_v1';

interface QueuedCheckin {
  type: 'checkin';
  id: string;
  queuedAt: number;
  mood: number;
  goal: string;
  reflection: string;
}
interface QueuedJournal {
  type: 'journal';
  id: string;
  queuedAt: number;
  body: string;
  crisisFlag: boolean;
  burn: boolean;
}
interface QueuedChallenge {
  type: 'challenge';
  id: string;
  queuedAt: number;
  challengeId: string;
  reflection: ReflectionPayload;
}
export type QueuedItem = QueuedCheckin | QueuedJournal | QueuedChallenge;

let queue: QueuedItem[] = [];
let loaded = false;
let draining = false;
const listeners = new Set<(queue: QueuedItem[]) => void>();

function notify() {
  listeners.forEach((cb) => cb(queue));
}

async function persist() {
  await setJSON(QUEUE_KEY, queue);
  notify();
}

async function ensureLoaded() {
  if (loaded) return;
  queue = await getJSON<QueuedItem[]>(QUEUE_KEY, []);
  loaded = true;
  notify();
}

function makeId(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

export async function pendingCount(): Promise<number> {
  await ensureLoaded();
  return queue.length;
}

export function onQueueChange(cb: (queue: QueuedItem[]) => void): () => void {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

export async function enqueueCheckin(mood: number, goal: string, reflection: string): Promise<void> {
  await ensureLoaded();
  queue.push({ type: 'checkin', id: makeId(), queuedAt: Date.now(), mood, goal, reflection });
  await persist();
}

export async function enqueueJournal(body: string, crisisFlag: boolean, burn: boolean): Promise<void> {
  await ensureLoaded();
  queue.push({ type: 'journal', id: makeId(), queuedAt: Date.now(), body, crisisFlag, burn });
  await persist();
}

export async function enqueueChallenge(challengeId: string, reflection: ReflectionPayload): Promise<void> {
  await ensureLoaded();
  queue.push({ type: 'challenge', id: makeId(), queuedAt: Date.now(), challengeId, reflection });
  await persist();
}

// A queued item can fail replay for two very different reasons, and they
// need opposite handling:
//  - still offline (or a transient network blip) -> leave it queued, stop
//    draining for now, try again on the next reconnect.
//  - a real server response came back and it was an error -> the item can
//    never succeed no matter how many times it's retried (e.g. the day's
//    check-in cap was already hit some other way, or validation fails), so
//    drop it and tell the user once, honestly, rather than retrying forever
//    or silently losing it.
// "Already completed." from complete_challenge is a third case: the
// original offline attempt actually reached the server (a connectivity
// flicker, not a true outage) and it already succeeded — that's a success
// to report, not a failure, even though this replay's own call errors.
async function replay(item: QueuedItem): Promise<{ status: 'done' } | { status: 'stillOffline' } | { status: 'failed'; error: string }> {
  let res: { ok: boolean; error?: string };
  switch (item.type) {
    case 'checkin':
      res = await saveCheckin(item.mood, item.goal, item.reflection);
      break;
    case 'journal':
      res = await saveJournal(item.body, item.crisisFlag, item.burn);
      break;
    case 'challenge': {
      const r = await completeChallenge(item.challengeId, item.reflection);
      if (!r.ok && /already completed/i.test(r.error)) return { status: 'done' };
      res = r;
      break;
    }
  }
  if (res.ok) return { status: 'done' };
  // "Not signed in." can mean the queue is draining at cold start before
  // the persisted Supabase session has finished restoring (a timing race,
  // not a real failure) — treat it the same as still-offline: leave it
  // queued, try again shortly, rather than dropping a perfectly valid
  // queued item because it was replayed a moment too early.
  if (isOffline() || res.error === 'Not signed in.') return { status: 'stillOffline' };
  return { status: 'failed', error: res.error ?? 'Something went wrong.' };
}

// Reported through the same toast system as everything else (lib/useFeedback.tsx)
// via a listener the UI layer wires up once — this module has no direct
// screen/component dependency of its own.
const failureListeners = new Set<(item: QueuedItem, error: string) => void>();
export function onSyncFailure(cb: (item: QueuedItem, error: string) => void): () => void {
  failureListeners.add(cb);
  return () => failureListeners.delete(cb);
}
const successListeners = new Set<(item: QueuedItem) => void>();
export function onSyncSuccess(cb: (item: QueuedItem) => void): () => void {
  successListeners.add(cb);
  return () => successListeners.delete(cb);
}

export async function drainQueue(): Promise<void> {
  if (draining) return;
  draining = true;
  try {
    await ensureLoaded();
    // Oldest first, one at a time — these are the same actions a real user
    // would have performed in order (e.g. two check-ins queued the same
    // session should still land in the order they happened).
    while (queue.length > 0) {
      const item = queue[0];
      const result = await replay(item);
      if (result.status === 'stillOffline') break;
      queue = queue.slice(1);
      await persist();
      if (result.status === 'done') successListeners.forEach((cb) => cb(item));
      else failureListeners.forEach((cb) => cb(item, result.error));
    }
  } finally {
    draining = false;
  }
}

onOfflineChange((offline) => {
  if (!offline) drainQueue();
});

export async function initOfflineQueue(): Promise<void> {
  await ensureLoaded();
  if (isOffline()) return;
  await drainQueue();
  // If items are still queued after a cold-start drain attempt while
  // genuinely online, the most likely cause is the "Not signed in." session-
  // restore race (see replay()'s comment) rather than a real outage — no
  // onOfflineChange event will fire to retry in that case, since we never
  // actually went offline. A couple of short, one-off retries covers it
  // without turning into an open-ended polling loop.
  for (const delayMs of [1500, 4000]) {
    if (queue.length === 0 || isOffline()) break;
    await new Promise((r) => setTimeout(r, delayMs));
    if (queue.length === 0 || isOffline()) break;
    await drainQueue();
  }
}

// Called from lib/auth.ts's logout() — a queued item's own save functions
// (saveCheckin/saveJournal/completeChallenge) resolve "which account" from
// the CURRENT session at replay time, not from anything stored in the queue
// item itself. If a different user signed in on the same device before a
// pending item drained, replaying it would silently attribute someone
// else's queued check-in/journal/challenge to the new account. Dropping the
// queue on sign-out is the safe default — same posture as account deletion
// signing out regardless of in-flight state.
export async function clearOfflineQueue(): Promise<void> {
  queue = [];
  loaded = true;
  await persist();
}
