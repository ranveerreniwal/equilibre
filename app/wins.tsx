// ============================================================================
// app/wins.tsx — the Wins Jar.
// ----------------------------------------------------------------------------
// Log small wins; each drops a token into a visual jar that fills as wins
// accumulate. Below the jar, a list of recent wins. Adding a win awards XP.
// ============================================================================

import React, { useCallback, useEffect, useState } from 'react';
import { View, FlatList, StyleSheet } from 'react-native';
import { useRouter, useFocusEffect } from 'expo-router';
import Svg, { Path, Circle, Rect } from 'react-native-svg';
import { useTheme } from '../lib/ThemeProvider';
import { Text, Button, Input, BackButton } from '../lib/ui';
import { useFeedback } from '../lib/useFeedback';
import { addWin, listWins, XP } from '../lib/actions';

interface Win { id: string; text: string; created_at: string; }

function Jar({ count, fill, accent }: { count: number; fill: string; accent: string }) {
  // Fill level scales with number of wins, capped visually.
  const level = Math.min(count, 20) / 20; // 0..1
  const jarTop = 40, jarBottom = 150, jarHeight = jarBottom - jarTop;
  const fillHeight = jarHeight * level;
  const fillY = jarBottom - fillHeight;
  return (
    <Svg width={140} height={170} viewBox="0 0 140 170">
      {/* jar body */}
      <Path d={`M35 ${jarTop} L35 ${jarBottom} Q35 160 45 160 L95 160 Q105 160 105 ${jarBottom} L105 ${jarTop}`}
            fill="none" stroke={accent} strokeWidth={3} />
      {/* lid */}
      <Rect x={30} y={28} width={80} height={12} rx={4} fill={accent} />
      {/* fill */}
      {level > 0 && (
        <Rect x={38} y={fillY} width={64} height={fillHeight} rx={4} fill={fill} opacity={0.55} />
      )}
      {/* a few tokens */}
      {Array.from({ length: Math.min(count, 6) }).map((_, i) => (
        <Circle key={i} cx={50 + (i % 3) * 20} cy={140 - Math.floor(i / 3) * 18} r={6} fill={accent} />
      ))}
    </Svg>
  );
}

export default function Wins() {
  const { palette } = useTheme();
  const router = useRouter();
  const { show, Feedback } = useFeedback();
  const [text, setText] = useState('');
  const [wins, setWins] = useState<Win[]>([]);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const res = await listWins();
    if (res.ok) setWins(res.data);
  }, []);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  async function submit() {
    if (!text.trim()) return;
    setBusy(true);
    const res = await addWin(text.trim());
    setBusy(false);
    if (!res.ok) return show(res.error, 'error');
    setText('');
    show(`+${XP.win} XP`, 'success');
    load();
  }

  const listHeader = (
    <>
      <Feedback />
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 6 }}>
        <BackButton onPress={() => router.back()} />
        <Text variant="title">Wins Jar</Text>
      </View>
      <Text variant="muted" style={{ marginBottom: 16 }}>Every small win counts. Drop it in.</Text>

      <View style={{ alignItems: 'center', marginBottom: 16 }}>
        <Jar count={wins.length} fill={palette.accent} accent={palette.accent} />
        <Text variant="muted" style={{ marginTop: 4 }}>{wins.length} win{wins.length === 1 ? '' : 's'} collected</Text>
      </View>

      <View style={[styles.card, { backgroundColor: palette.surface, borderColor: palette.border }]}>
        <Input placeholder="What went well?" value={text} onChangeText={setText} maxLength={120} />
        <Button title="Add win" onPress={submit} loading={busy} style={{ marginTop: 8 }} />
      </View>
    </>
  );

  return (
    <FlatList
      style={{ backgroundColor: palette.bg }}
      contentContainerStyle={styles.wrap}
      data={wins}
      keyExtractor={(w) => w.id}
      ListHeaderComponent={listHeader}
      renderItem={({ item: w }) => (
        <View style={[styles.card, { backgroundColor: palette.surface, borderColor: palette.border }]}>
          <Text style={{ color: palette.text }}>✓ {w.text}</Text>
          <Text variant="muted" style={{ fontSize: 11, marginTop: 4 }}>
            {new Date(w.created_at).toLocaleDateString()}
          </Text>
        </View>
      )}
    />
  );
}

const styles = StyleSheet.create({
  wrap: { padding: 20, paddingTop: 60, paddingBottom: 110 },
  card: { borderWidth: 1, borderRadius: 16, padding: 16, marginBottom: 12 },
});
