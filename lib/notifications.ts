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
