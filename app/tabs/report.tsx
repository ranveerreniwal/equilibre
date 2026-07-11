// ============================================================================
// app/tabs/report.tsx — Weekly report (ORIGINAL.html #s-report). Overall
// balance %, progress by area, this week's activity, an insight, PDF export
// (lib/pdf.ts). Rebuilds from real data every Monday — no manual reset.
// ============================================================================

import React, { useCallback, useState } from 'react';
import { View, ScrollView, StyleSheet } from 'react-native';
import { useRouter, useFocusEffect } from 'expo-router';
import { useTheme } from '../../lib/ThemeProvider';
import { Text, Card, Mini, Button, BackButton, SectionLabel, CheckItem } from '../../lib/ui';
import { Icon } from '../../lib/icons';
import { colors, typography } from '../../lib/theme';
import { useFeedback } from '../../lib/useFeedback';
import { useProfile } from '../../lib/useProfile';
import { useLocalState } from '../../lib/localStore';
import {
  TOBACCO_KEY, DEFAULT_TOBACCO, ALCOHOL_KEY, DEFAULT_ALCOHOL,
  STUDY_KEY, DEFAULT_STUDY, SCREEN_KEY, DEFAULT_SCREEN,
  PDF_PREFS_KEY, DEFAULT_PDF_PREFS,
} from '../../lib/trackers';
import { exportWeeklyPdf } from '../../lib/pdf';
import { apiGet } from '../../lib/api';

function last7Days(): string[] {
  const out: string[] = [];
  for (let i = 6; i >= 0; i--) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    out.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`);
  }
  return out;
}

interface WeeklySummary {
  check_ins_this_week: number;
  average_mood_1to10: string | null;
  journaled_days: number;
  current_streak: number;
  recent_wins: string[];
}

export default function ReportScreen() {
  const { palette } = useTheme();
  const router = useRouter();
  const { show, Feedback } = useFeedback();
  const { profile } = useProfile();

  const [tobacco] = useLocalState(TOBACCO_KEY, DEFAULT_TOBACCO);
  const [alcohol] = useLocalState(ALCOHOL_KEY, DEFAULT_ALCOHOL);
  const [study] = useLocalState(STUDY_KEY, DEFAULT_STUDY);
  const [screenState] = useLocalState(SCREEN_KEY, DEFAULT_SCREEN);
  const [summary, setSummary] = useState<WeeklySummary | null>(null);
  const [pdfBusy, setPdfBusy] = useState(false);
  const [pdfPrefs, setPdfPrefs] = useLocalState(PDF_PREFS_KEY, DEFAULT_PDF_PREFS);

  function togglePdfSection(key: keyof typeof pdfPrefs) {
    const onCount = Object.values(pdfPrefs).filter(Boolean).length;
    if (pdfPrefs[key] && onCount <= 1) {
      show('Keep at least one section in your PDF', 'error');
      return;
    }
    setPdfPrefs((prev) => ({ ...prev, [key]: !prev[key] }));
  }

  const load = useCallback(async () => {
    const res = await apiGet<{ summary: WeeklySummary }>('/api/weekly-reflection');
    if (res?.summary) setSummary(res.summary);
  }, []);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  const tobaccoDays = tobacco.quitDate ? Math.max(0, Math.floor((Date.now() - new Date(tobacco.quitDate).getTime()) / 86400000)) : 0;
  const tobaccoPct = Math.min(100, Math.round((tobaccoDays / 30) * 100));
  const weekFreeDays = Object.values(alcohol.weekLog).filter((v) => v === 'free').length;
  const alcoholPct = Math.min(100, Math.round((weekFreeDays / 7) * 100));
  const studyPct = Math.round((study.goals.filter((g) => g.done).length / (study.goals.length || 1)) * 100);
  const screenMinutesThisWeek = last7Days().reduce((sum, d) => sum + (screenState.logs[d] ?? 0), 0);
  const screenPct = 100 - Math.min(100, Math.round((screenMinutesThisWeek / (240 * 7)) * 100));
  // Real weekly mood check-in count from the server (checkins.mood rows this
  // week), not just "did you tap a mood face once, ever" — was a flat 0/100.
  const mindPct = summary ? Math.min(100, Math.round((summary.check_ins_this_week / 7) * 100)) : 0;

  const areas = [
    { name: 'Tobacco', pct: tobaccoPct, icon: 'tobacco' as const, color: colors.catTobacco },
    { name: 'Alcohol', pct: alcoholPct, icon: 'alcohol' as const, color: colors.catAlcohol },
    { name: 'Emotional wellbeing', pct: mindPct, icon: 'mind' as const, color: colors.catMind },
    { name: 'Academics', pct: studyPct, icon: 'academics' as const, color: colors.catStudy },
    { name: 'Technology', pct: screenPct, icon: 'screen' as const, color: colors.catScreen },
  ];
  const overallPct = Math.round(areas.reduce((a, b) => a + b.pct, 0) / areas.length);

  function insight(): string {
    const best = [...areas].sort((a, b) => b.pct - a.pct)[0];
    const worst = [...areas].sort((a, b) => a.pct - b.pct)[0];
    if (overallPct === 0) return "You haven't logged anything yet this week — even one small check-in gets this rolling.";
    return `${best.name} is your strongest area right now. ${worst.name} could use a little more attention this week — nothing dramatic, just showing up counts.`;
  }

  async function downloadPdf() {
    setPdfBusy(true);
    const res = await exportWeeklyPdf();
    setPdfBusy(false);
    if (!res.ok) show(res.error, 'error');
  }

  return (
    <ScrollView style={{ backgroundColor: palette.bg }} contentContainerStyle={styles.wrap}>
      <Feedback />
      <View style={styles.header}>
        <BackButton onPress={() => router.back()} />
        <Icon name="trend" size={22} color={palette.text} />
        <Text style={{ fontFamily: typography.serifMedium, fontSize: 24, color: palette.text }}>This week</Text>
      </View>

      <Card variant="tint" style={{ alignItems: 'center' }}>
        <Mini>Overall balance</Mini>
        <Text style={{ fontFamily: typography.serifSemiBold, fontSize: 44, color: colors.roseDeep }}>{overallPct}%</Text>
        <Mini>your average across your focus areas this week</Mini>
      </Card>

      <Card>
        <Mini style={{ marginBottom: 10 }}>Progress by area</Mini>
        {areas.map((a) => (
          <View key={a.name} style={{ marginBottom: 12 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <Icon name={a.icon} size={14} color={a.color} />
                <Text style={{ fontSize: 13, fontWeight: '600', color: palette.text }}>{a.name}</Text>
              </View>
              <Mini>{a.pct}%</Mini>
            </View>
            <View style={{ height: 6, backgroundColor: colors.blush, borderRadius: 6, overflow: 'hidden' }}>
              <View style={{ width: `${a.pct}%`, height: '100%', backgroundColor: a.color, borderRadius: 6 }} />
            </View>
          </View>
        ))}
      </Card>

      <Card>
        <Mini style={{ marginBottom: 6 }}>This week's activity</Mini>
        {summary ? (
          <View style={{ gap: 4 }}>
            <Text style={{ fontSize: 13.5, color: palette.text }}>Check-ins: {summary.check_ins_this_week}</Text>
            <Text style={{ fontSize: 13.5, color: palette.text }}>Average mood: {summary.average_mood_1to10 ?? '—'} / 10</Text>
            <Text style={{ fontSize: 13.5, color: palette.text }}>Journal days: {summary.journaled_days}</Text>
            <Text style={{ fontSize: 13.5, color: palette.text }}>Current streak: {summary.current_streak}</Text>
          </View>
        ) : (
          <Mini>No data yet — start completing goals and challenges.</Mini>
        )}
      </Card>

      <Card>
        <Mini style={{ marginBottom: 6 }}>Insight</Mini>
        <Text style={{ fontSize: 14, lineHeight: 20, color: palette.text }}>{insight()}</Text>
      </Card>

      <SectionLabel>Customize your PDF</SectionLabel>
      <Card style={{ paddingVertical: 4, paddingHorizontal: 20, marginBottom: 14 }}>
        <CheckItem label="Weekly reflection" done={pdfPrefs.includeReflection} onToggle={() => togglePdfSection('includeReflection')} />
        <CheckItem label="Stats (check-ins, mood, streak)" done={pdfPrefs.includeStats} onToggle={() => togglePdfSection('includeStats')} />
        <CheckItem label="Recent wins" done={pdfPrefs.includeWins} onToggle={() => togglePdfSection('includeWins')} />
      </Card>

      <Button title="Download this week's report (PDF)" icon="trend" onPress={downloadPdf} loading={pdfBusy} />
      <Mini style={{ textAlign: 'center', marginTop: 8 }}>Your report resets every Monday and rebuilds from what you actually do in the app.</Mini>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  wrap: { padding: 20, paddingTop: 60, paddingBottom: 40 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 20 },
});
