// ============================================================================
// lib/notifications.ts — on-device nudge notifications (streak-at-risk,
// gone-quiet) PLUS remote push registration (Aug 2026). The streak nudge
// below stays local/scheduled-on-device by design -- it's a personal,
// self-directed reminder with no "someone else did something" event behind
// it, nothing a server needs to drive. Remote push (registerPushToken) is
// for the opposite case: server-driven engagement -- a friend's check-in,
// a trade offer getting accepted (supabase/migrations/0082) -- something
// this device has no way to know about on its own.
// ============================================================================

import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import Constants from 'expo-constants';
import { getJSON, setJSON } from './localStore';
import { supabase } from './supabase';

export const NOTIFS_PREF_KEY = 'eq_notifs_v1';
export interface NotifsPrefState {
  enabled: boolean;
}
export const DEFAULT_NOTIFS_PREF: NotifsPrefState = { enabled: false };

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldPlaySound: false,
    shouldSetBadge: false,
    // Newer expo-notifications split the old single shouldShowAlert into
    // banner (transient) and list (Notification Center) visibility — both
    // true reproduces the original "always show it" behavior.
    shouldShowBanner: true,
    shouldShowList: true,
  }),
});

if (Platform.OS === 'android') {
  Notifications.setNotificationChannelAsync('nudges', {
    name: 'Reminders',
    importance: Notifications.AndroidImportance.DEFAULT,
  });
}

export async function getNotifsEnabled(): Promise<boolean> {
  const pref = await getJSON(NOTIFS_PREF_KEY, DEFAULT_NOTIFS_PREF);
  return pref.enabled;
}

// The pref can say "enabled" while iOS Settings has since been used to
// revoke the permission (nothing in this app hears about that automatically)
// — this reconciles the two and turns the pref back off so the Profile
// toggle never shows "on" for something that can no longer actually happen.
export async function reconcileNotifsEnabled(): Promise<boolean> {
  const enabled = await getNotifsEnabled();
  if (!enabled) return false;
  const status = await getNotifPermissionStatus();
  if (status === 'granted') return true;
  await setNotifsEnabled(false);
  return false;
}

export async function setNotifsEnabled(enabled: boolean): Promise<void> {
  await setJSON(NOTIFS_PREF_KEY, { enabled });
}

export async function getNotifPermissionStatus(): Promise<Notifications.PermissionStatus> {
  const { status } = await Notifications.getPermissionsAsync();
  return status;
}

// Only actually prompts the OS dialog the first time — iOS caches the
// user's choice after that and this just returns it, so it's safe to call
// every time the user flips the setting on.
export async function requestNotifPermission(): Promise<boolean> {
  const { status: existing } = await Notifications.getPermissionsAsync();
  const already = existing === 'granted';
  const granted = already || (await Notifications.requestPermissionsAsync()).status === 'granted';
  // Same OS permission covers local and remote notifications, so a push
  // token is registered right alongside the existing local-nudge opt-in —
  // no separate consent step. Best-effort: a failed registration here
  // (offline, web's no-op, an expired/unavailable EAS project config)
  // just means server-driven pushes silently don't reach this device,
  // exactly like every other best-effort path in this file already.
  if (granted && !already) registerPushToken().catch(() => {});
  return granted;
}

// expo-notifications' push-token APIs are native-only (no real web
// implementation, same limitation already noted for scheduleNotificationAsync
// below) -- skip entirely on web rather than let it throw. Re-registering an
// already-known token is harmless (register_push_token upserts on
// (user_id, token)), so this is also safe to call opportunistically, e.g.
// once on app launch for an already-signed-in, already-granted user, not
// just at the moment permission is first granted.
export async function registerPushToken(): Promise<void> {
  if (Platform.OS === 'web') return;
  const projectId = Constants.expoConfig?.extra?.eas?.projectId;
  if (!projectId) return;
  const { data: sessionData } = await supabase.auth.getSession();
  if (!sessionData.session) return;
  const { data } = await Notifications.getExpoPushTokenAsync({ projectId });
  await supabase.rpc('register_push_token', { p_token: data, p_platform: Platform.OS });
}

// Called on sign-out so a shared/reset device stops receiving pushes meant
// for the account that just signed out of it.
export async function unregisterPushToken(): Promise<void> {
  if (Platform.OS === 'web') return;
  const projectId = Constants.expoConfig?.extra?.eas?.projectId;
  if (!projectId) return;
  try {
    const { data } = await Notifications.getExpoPushTokenAsync({ projectId });
    await supabase.rpc('unregister_push_token', { p_token: data });
  } catch {
    // No token to unregister (never granted, or already revoked) — fine.
  }
}

// ---------------------------------------------------------------------------
// Streak-at-risk nudge — a single one-off local notification, rescheduled
// from scratch every time relevant state changes (app foreground, a
// check-in completing). No repeating OS-level trigger: those can't be
// conditionally skipped for a single day, so instead we always cancel and
// recompute, which also means a stale "you haven't checked in" nudge can
// never survive past the moment you actually check in.
// ---------------------------------------------------------------------------

const STREAK_NUDGE_ID = 'eq-nudge-streak';
const STREAK_NUDGE_HOUR = 20; // 8pm local time
const QUIET_HOURS_START = 21; // 9pm
const QUIET_HOURS_END = 8; // 8am

function isQuietHour(d: Date): boolean {
  const h = d.getHours();
  return h >= QUIET_HOURS_START || h < QUIET_HOURS_END;
}

function atHour(base: Date, hour: number): Date {
  const d = new Date(base);
  d.setHours(hour, 0, 0, 0);
  return d;
}

// Exported for testing/inspection — pure function, no side effects.
export function computeStreakNudgeTime(now: Date): Date {
  const todayTarget = atHour(now, STREAK_NUDGE_HOUR);
  if (now.getTime() < todayTarget.getTime()) return todayTarget;

  // Past today's 8pm slot. If we're still in the window before quiet hours
  // start, give one last same-day nudge soon rather than waiting a full day.
  if (!isQuietHour(now)) {
    const soon = new Date(now.getTime() + 10 * 60 * 1000);
    if (!isQuietHour(soon)) return soon;
  }

  // Already in quiet hours (or the "soon" nudge would land inside them) —
  // no nudge tonight. Next one is tomorrow at the usual time.
  const tomorrow = atHour(now, STREAK_NUDGE_HOUR);
  tomorrow.setDate(tomorrow.getDate() + 1);
  return tomorrow;
}

// Rotating pools, picked at random each time a nudge is (re)scheduled — kept
// encouraging, never guilt-tripping ("you broke your streak," exclamation
// pressure). No AI generation here on purpose: this is a fixed, reviewed set
// of copy, not model output a teenager might get an off note from.
const STREAK_COPY_ACTIVE = (streak: number): string[] => [
  `Your ${streak}-day streak is still there — a 60-second check-in keeps it going.`,
  `${streak} days and counting. One quick check-in keeps today on the board.`,
  `Keep your ${streak}-day rhythm flowing — a minute is all it takes.`,
  // Rhythm Preservation (beta-testing UX pass, Aug 2026): mentioning the
  // repair safety net up front, not just after a streak actually breaks,
  // takes the edge off a nudge that could otherwise read as pressure —
  // missing today isn't a cliff. Only shown for a streak long enough that
  // "safety net" reads as reassurance rather than a new user's first
  // notification being about failure before they've even had a day.
  ...(streak >= 3 ? [`${streak} days going — and even if today slips, you'd still get a free repair window. No pressure either way.`] : []),
];
const STREAK_COPY_FRESH = [
  "A 60-second check-in keeps today on the board — no pressure, just here when you're ready.",
  "Whenever you have a minute today, your check-in is waiting.",
  "No streak going yet — today's still a good day to start one.",
];

function streakNudgeCopy(streak: number): string {
  const pool = streak > 0 ? STREAK_COPY_ACTIVE(streak) : STREAK_COPY_FRESH;
  return pool[Math.floor(Math.random() * pool.length)];
}

export async function scheduleStreakNudge(streak: number, checkedInToday: boolean): Promise<void> {
  await Notifications.cancelScheduledNotificationAsync(STREAK_NUDGE_ID).catch(() => {});
  if (checkedInToday) return;
  if (!(await getNotifsEnabled())) return;
  if ((await getNotifPermissionStatus()) !== 'granted') return;

  const fireAt = computeStreakNudgeTime(new Date());
  // expo-notifications has no real scheduling implementation on web (its web
  // fallback module has no scheduleNotificationAsync at all, so this throws
  // UnavailabilityError there) — best-effort like the cancel call above,
  // since a missed reminder nudge is never something to alarm the user over.
  await Notifications.scheduleNotificationAsync({
    identifier: STREAK_NUDGE_ID,
    content: { title: 'Équilibre', body: streakNudgeCopy(streak) },
    trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: fireAt },
  }).catch(() => {});
}

// ---------------------------------------------------------------------------
// "Gone quiet" nudge — a single one-off local notification ~2 days out,
// rescheduled (cancel + reschedule for another 2 days out) every time the
// app is opened. If the app is never reopened, the OS still delivers the
// last-scheduled one-off on its own — that's the point of local
// notifications over anything requiring the app to be running. Because it's
// a one-off, not a repeat, it can only ever fire once per idle stretch: the
// next occurrence only gets scheduled the next time the app opens.
// ---------------------------------------------------------------------------

const INACTIVITY_NUDGE_ID = 'eq-nudge-inactivity';
const INACTIVITY_DAYS = 2;
const INACTIVITY_COPY_POOL = [
  "Been a couple days — no pressure, just here when you're ready.",
  "Whenever you're ready, Équilibre's still here.",
  "No rush at all — just a gentle nudge that we're here when you want to check back in.",
];

function inactivityNudgeCopy(): string {
  return INACTIVITY_COPY_POOL[Math.floor(Math.random() * INACTIVITY_COPY_POOL.length)];
}

// Exported for testing/inspection — pure function, no side effects.
export function clampOutOfQuietHours(d: Date): Date {
  if (!isQuietHour(d)) return d;
  const clamped = new Date(d);
  clamped.setHours(QUIET_HOURS_END, 0, 0, 0);
  if (clamped.getTime() <= d.getTime()) clamped.setDate(clamped.getDate() + 1);
  return clamped;
}

export async function scheduleInactivityNudge(): Promise<void> {
  await Notifications.cancelScheduledNotificationAsync(INACTIVITY_NUDGE_ID).catch(() => {});
  if (!(await getNotifsEnabled())) return;
  if ((await getNotifPermissionStatus()) !== 'granted') return;

  // L25: a fixed 48h in milliseconds isn't actually "2 days" in local wall-clock
  // terms across a DST transition (47h or 49h depending on direction) — using
  // setDate() operates on the local calendar date instead, so it lands on the
  // same local time of day 2 calendar days out regardless of DST.
  const target = new Date();
  target.setDate(target.getDate() + INACTIVITY_DAYS);
  const fireAt = clampOutOfQuietHours(target);
  // Same web caveat as scheduleStreakNudge above.
  await Notifications.scheduleNotificationAsync({
    identifier: INACTIVITY_NUDGE_ID,
    content: { title: 'Équilibre', body: inactivityNudgeCopy() },
    trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: fireAt },
  }).catch(() => {});
}
