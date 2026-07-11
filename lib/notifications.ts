// ============================================================================
// lib/notifications.ts — local, on-device nudge notifications (streak-at-risk,
// gone-quiet). No push infra: everything is scheduled and cancelled on the
// device itself via expo-notifications, matching this app's local-first
// fallback pattern (lib/trackers.ts) rather than adding a push-token table
// and a server-side scheduler for what's inherently a personal, local
// reminder ("you haven't checked in today").
// ============================================================================

import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import { getJSON, setJSON } from './localStore';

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
  if (existing === 'granted') return true;
  const { status } = await Notifications.requestPermissionsAsync();
  return status === 'granted';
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

function streakNudgeCopy(streak: number): string {
  if (streak > 0) {
    return `Your ${streak}-day streak is still there — a 60-second check-in keeps it going.`;
  }
  return "A 60-second check-in keeps today on the board — no pressure, just here when you're ready.";
}

export async function scheduleStreakNudge(streak: number, checkedInToday: boolean): Promise<void> {
  await Notifications.cancelScheduledNotificationAsync(STREAK_NUDGE_ID).catch(() => {});
  if (checkedInToday) return;
  if (!(await getNotifsEnabled())) return;
  if ((await getNotifPermissionStatus()) !== 'granted') return;

  const fireAt = computeStreakNudgeTime(new Date());
  await Notifications.scheduleNotificationAsync({
    identifier: STREAK_NUDGE_ID,
    content: { title: 'Équilibre', body: streakNudgeCopy(streak) },
    trigger: fireAt,
  });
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
const INACTIVITY_COPY = "Been a couple days — no pressure, just here when you're ready.";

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

  const target = new Date(Date.now() + INACTIVITY_DAYS * 24 * 3600 * 1000);
  const fireAt = clampOutOfQuietHours(target);
  await Notifications.scheduleNotificationAsync({
    identifier: INACTIVITY_NUDGE_ID,
    content: { title: 'Équilibre', body: INACTIVITY_COPY },
    trigger: fireAt,
  });
}
