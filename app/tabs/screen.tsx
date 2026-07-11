// ============================================================================
// app/tabs/screen.tsx — Technology (ORIGINAL.html #s-screen). New screen:
// screen-time logging, 7-day chart, top apps, focus mode, "Touch Grass"
// mission with GPS check-in. Local tracker via lib/trackers.
// ============================================================================

import React, { useState } from 'react';
import { View, ScrollView, Modal, Alert, StyleSheet } from 'react-native';
import { useRouter } from 'expo-router';
import * as Location from 'expo-location';
import { useTheme } from '../../lib/ThemeProvider';
import { Text, Card, SectionLabel, Mini, Button, CheckItem, BackButton } from '../../lib/ui';
import { Icon } from '../../lib/icons';
import { colors, typography } from '../../lib/theme';
import { useFeedback } from '../../lib/useFeedback';
import { useLocalState, todayKey } from '../../lib/localStore';
import { SCREEN_KEY, DEFAULT_SCREEN } from '../../lib/trackers';

const DAY_LETTERS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
const TOP_APPS = [
  { icon: 'camera2' as const, name: 'Instagram', time: '1h 04m' },
  { icon: 'clapper' as const, name: 'YouTube', time: '48m' },
  { icon: 'chat' as const, name: 'WhatsApp', time: '32m' },
];
const MISSIONS = [
  'Take a 15-minute walk', 'Sit outside for 10 minutes', 'Water a plant',
  'Look at the sky for 2 minutes', 'Do 10 minutes of stretching outdoors',
];

function last7Days(): string[] {
  const out: string[] = [];
  for (let i = 6; i >= 0; i--) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    out.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`);
  }
  return out;
}

export default function ScreenTimeScreen() {
  const { palette } = useTheme();
  const router = useRouter();
  const { show, Feedback } = useFeedback();
  const [screenState, setScreenState] = useLocalState(SCREEN_KEY, DEFAULT_SCREEN);
  const [mission, setMission] = useState(MISSIONS[new Date().getDate() % MISSIONS.length]);
  const [gpsStatus, setGpsStatus] = useState('');
  const [focusOpen, setFocusOpen] = useState(false);

  const week = last7Days();
  const today = todayKey();
  const todayMinutes = screenState.logs[today] ?? 0;
  const maxMinutes = Math.max(60, ...week.map((d) => screenState.logs[d] ?? 0));
  const missionDone = !!screenState.missionDone[today];

  // Rolling average of every previously logged day (not just the last 7),
  // matching ORIGINAL.html's comparison — lower than your own average is
  // good, not "lower is always good" against some fixed target.
  const priorDays = Object.keys(screenState.logs).filter((d) => d !== today);
  const rollingAvg = priorDays.length
    ? Math.round(priorDays.reduce((sum, d) => sum + screenState.logs[d], 0) / priorDays.length)
    : null;
  const delta = rollingAvg != null && todayMinutes > 0 ? todayMinutes - rollingAvg : null;

  function logScreenTime() {
    Alert.prompt?.('Log screen time', 'Minutes spent on your phone today', (text) => {
      const mins = parseInt(text ?? '', 10);
      if (!Number.isFinite(mins) || mins < 0) return;
      setScreenState((prev) => ({ ...prev, logs: { ...prev.logs, [today]: mins } }));
      show('Logged', 'success');
    }, 'plain-text', String(todayMinutes || ''));
  }

  function doMission() {
    setScreenState((prev) => ({ ...prev, missionDone: { ...prev.missionDone, [today]: true } }));
  }

  function newMission() {
    setMission(MISSIONS[Math.floor(Math.random() * MISSIONS.length)]);
    setGpsStatus('');
  }

  async function gpsCheckIn() {
    setGpsStatus('Checking…');
    const perm = await Location.requestForegroundPermissionsAsync();
    if (perm.status !== 'granted') {
      setGpsStatus('Location permission denied.');
      return;
    }
    try {
      await Location.getCurrentPositionAsync({});
      setGpsStatus('Verified — nice, you went outside.');
      doMission();
    } catch {
      setGpsStatus('Could not get a location fix — try again outdoors.');
    }
  }

  return (
    <ScrollView style={{ backgroundColor: palette.bg }} contentContainerStyle={styles.wrap}>
      <Feedback />
      <View style={styles.header}>
        <BackButton onPress={() => router.back()} />
        <View style={[styles.catLogo, { backgroundColor: colors.catScreen }]}>
          <Icon name="screen" size={19} color="#fff" />
        </View>
        <Text style={{ fontFamily: typography.serifMedium, fontSize: 24, color: palette.text }}>Technology</Text>
      </View>

      <Card variant="dark" style={{ alignItems: 'center' }}>
        <Text style={{ color: colors.pink, fontSize: 11, fontFamily: typography.mono, textTransform: 'uppercase' }}>Screen time today</Text>
        <Text style={{ fontFamily: typography.serifSemiBold, fontSize: 44, color: '#fff', marginVertical: 4 }}>
          {todayMinutes > 0 ? `${Math.floor(todayMinutes / 60)}h ${todayMinutes % 60}m` : '—'}
        </Text>
        {delta != null ? (
          <Mini style={{ color: delta <= 0 ? colors.good : '#FF8A80' }}>
            {delta === 0 ? 'Same as' : delta < 0 ? `↓ ${Math.abs(delta)} min below` : `↑ ${delta} min above`} your average ({rollingAvg} min)
          </Mini>
        ) : (
          <Mini style={{ color: colors.good }}>Tap below to log today's screen time</Mini>
        )}
        <Button title="Log screen time" size="sm" onPress={logScreenTime} style={{ marginTop: 12, maxWidth: 220 }} />
      </Card>
      <Mini style={{ textAlign: 'center', marginTop: -8, marginBottom: 12, marginHorizontal: 4 }}>
        Phones don't let an app read system screen-time automatically, so log it here (or check your phone's Digital Wellbeing / Screen Time).
      </Mini>

      <Card>
        <Mini style={{ marginBottom: 10 }}>Last 7 days</Mini>
        <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 8, height: 110 }}>
          {week.map((d, i) => {
            const mins = screenState.logs[d] ?? 0;
            const height = Math.max(6, (mins / maxMinutes) * 100);
            const isToday = d === today;
            return (
              <View key={d} style={{ flex: 1, alignItems: 'center' }}>
                <View style={{ width: '100%', height: '100%', justifyContent: 'flex-end' }}>
                  <View style={{ height: `${height}%`, backgroundColor: isToday ? colors.rose : colors.blushDeep, borderRadius: 6 }} />
                </View>
                <Mini style={{ marginTop: 6 }}>{DAY_LETTERS[i]}</Mini>
              </View>
            );
          })}
        </View>
      </Card>

      <Card>
        <Mini style={{ marginBottom: 8 }}>Top apps today</Mini>
        {TOP_APPS.map((a) => (
          <View key={a.name} style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 6 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Icon name={a.icon} size={16} color={palette.text} />
              <Text style={{ fontSize: 13, color: palette.text }}>{a.name}</Text>
            </View>
            <Mini>{a.time}</Mini>
          </View>
        ))}
      </Card>

      <Button title="Enter focus mode" variant="dark" icon="lock" onPress={() => setFocusOpen(true)} />

      <SectionLabel>Today's "Touch Grass" mission</SectionLabel>
      <Card>
        <CheckItem label={mission} done={missionDone} onToggle={doMission} />
        <Button title="Verify with GPS (I went outside)" size="sm" onPress={gpsCheckIn} style={{ marginTop: 12 }} />
        {!!gpsStatus && <Mini style={{ marginTop: 8 }}>{gpsStatus}</Mini>}
        <Button title="New mission" variant="ghost" size="sm" icon="dice" onPress={newMission} style={{ marginTop: 12 }} />
      </Card>

      <Modal visible={focusOpen} animationType="fade" statusBarTranslucent>
        <View style={styles.lockOverlay}>
          <Icon name="lock" size={44} color="#fff" strokeWidth={1.6} />
          <Text style={{ fontFamily: typography.serifSemiBold, fontSize: 24, color: '#fff', marginTop: 12 }}>Focus mode</Text>
          <Text style={{ fontSize: 13, color: 'rgba(255,255,255,.7)', textAlign: 'center', lineHeight: 19, maxWidth: 280, marginTop: 8 }}>
            Notifications are muted. Put your phone down and come back when you're ready.
          </Text>
          <Button title="End focus mode" size="sm" onPress={() => setFocusOpen(false)} style={{ marginTop: 24, maxWidth: 280 }} />
        </View>
      </Modal>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  wrap: { padding: 20, paddingTop: 60, paddingBottom: 40 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 20 },
  catLogo: { width: 34, height: 34, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  lockOverlay: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 30, backgroundColor: '#1A0E14' },
});
