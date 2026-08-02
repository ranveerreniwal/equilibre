// ============================================================================
// lib/doomscroll.ts — "Doomscroll Interceptor," scoped version.
// ----------------------------------------------------------------------------
// The originally-requested version watches time spent on the PHONE overall
// (Apple Health / Screen Time) — that needs Apple's Family Controls /
// DeviceActivity entitlement, which Apple only grants after reviewing an app
// specifically for it. Not something addable purely in code, so this is a
// scoped stand-in: it only sees time spent INSIDE Équilibre itself, tracked
// locally while the app is in the foreground (lib/DoomscrollGuard.tsx), using
// the same expo-notifications setup lib/notifications.ts already has —
// no new native module.
// ----------------------------------------------------------------------------
// If the app has been foregrounded for a cumulative THRESHOLD_MIN minutes
// between midnight and 5am on a given calendar night, fire one gentle local
// notification suggesting a wind-down — at most once per night. State is
// persisted so backgrounding/foregrounding the app doesn't reset the count
// and a nudge already sent tonight can't repeat.
// ============================================================================

import * as Notifications from 'expo-notifications';
import { getJSON, setJSON } from './localStore';
import { getNotifPermissionStatus } from './notifications';

export const DOOMSCROLL_PREF_KEY = 'eq_doomscroll_pref_v1';
export interface DoomscrollPrefState { enabled: boolean }
export const DEFAULT_DOOMSCROLL_PREF: DoomscrollPrefState = { enabled: false };

const NIGHT_STATE_KEY = 'eq_doomscroll_state_v1';
interface NightState { date: string; minutes: number; notified: boolean }
const DEFAULT_NIGHT_STATE: NightState = { date: '', minutes: 0, notified: false };

const NIGHT_WINDOW_START = 0; // midnight, local time
const NIGHT_WINDOW_END = 5; // 5am, local time
export const THRESHOLD_MIN = 60;
export const TICK_MIN = 1;

export function isLateNight(d: Date): boolean {
  const h = d.getHours();
  return h >= NIGHT_WINDOW_START && h < NIGHT_WINDOW_END;
}

// The window never spans midnight (it starts AT midnight), so the calendar
// date at the moment itself is always the right "which night is this" key —
// no need to roll back to "yesterday" the way a window like 11pm-3am would.
function nightKey(d: Date): string {
  return d.toISOString().slice(0, 10);
}

export async function getDoomscrollEnabled(): Promise<boolean> {
  return (await getJSON(DOOMSCROLL_PREF_KEY, DEFAULT_DOOMSCROLL_PREF)).enabled;
}
export async function setDoomscrollEnabled(enabled: boolean): Promise<void> {
  await setJSON(DOOMSCROLL_PREF_KEY, { enabled });
}

// Kept encouraging and judgment-free per the original request's own
// framing ("non-judgmental") — points at real, already-built features
// (Mind's breathing exercise and calming sounds), not a scolding message.
const WINDDOWN_COPY = [
  "Still up? No judgment — a breathing exercise or a calming sound in Mind might help you wind down.",
  "Late one tonight. Équilibre's calming sounds and breathing exercises are in Mind, whenever you're ready to power down.",
  "Just a gentle check-in — you've been here a while tonight. Rest is part of the balance too.",
];

// Called roughly once a minute while the app is foregrounded, see
// lib/DoomscrollGuard.tsx. Exported as a pure-ish, testable step: given
// "now," reads and writes the persisted per-night counter and decides
// whether to fire tonight's one notification.
export async function tickDoomscrollClock(now: Date = new Date()): Promise<void> {
  if (!isLateNight(now)) return;
  if (!(await getDoomscrollEnabled())) return;
  if ((await getNotifPermissionStatus()) !== 'granted') return;

  const key = nightKey(now);
  const prev = await getJSON(NIGHT_STATE_KEY, DEFAULT_NIGHT_STATE);
  const state: NightState = prev.date === key ? prev : { date: key, minutes: 0, notified: false };
  state.minutes += TICK_MIN;

  if (!state.notified && state.minutes >= THRESHOLD_MIN) {
    state.notified = true;
    const body = WINDDOWN_COPY[Math.floor(Math.random() * WINDDOWN_COPY.length)];
    // trigger: null fires as soon as possible — this is a reaction to
    // crossing the threshold right now, not something to schedule ahead.
    await Notifications.scheduleNotificationAsync({
      content: { title: 'Équilibre', body },
      trigger: null,
    }).catch(() => {});
  }
  await setJSON(NIGHT_STATE_KEY, state);
}
