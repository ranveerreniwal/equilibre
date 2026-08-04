// ============================================================================
// lib/CravingSupport.tsx — shared "Beat the craving" urge-surfing timer.
// ----------------------------------------------------------------------------
// Extracted verbatim from app/tobacco.tsx's original inline implementation —
// research review (Équilibre — What Actually Helps, Aug 2026) confirmed this
// is, in substance, Marlatt's clinically-established urge-surfing technique
// (a craving is a wave: it rises, peaks, and passes if not acted on), and
// that the technique is not substance-specific — Tobacco had it, Alcohol and
// Vaping only had a static "stay strong" toast. This is the one component
// all three should share, so the exercise itself can't quietly drift out of
// sync between screens the way three separate copies eventually would.
// ============================================================================

import React, { useEffect, useRef, useState } from 'react';
import { useTheme } from './ThemeProvider';
import { Text, Card, Mini, Button } from './ui';
import { typography } from './theme';
import { toneText } from './tone';
import { pickRelevantWin, PastWin, WinFocusArea } from './pastWins';
import { Tone } from './trackers';

export function useCravingSupport(category: WinFocusArea, onPassed: () => void) {
  const [open, setOpen] = useState(false);
  const [seconds, setSeconds] = useState(300);
  const tick = useRef<ReturnType<typeof setInterval> | null>(null);
  // A real logged win instead of a generic line, when the user has one —
  // cold start (no wins yet) just shows the existing generic copy, never a
  // fabricated one.
  const [win, setWin] = useState<PastWin | null>(null);

  function openCraving() {
    setSeconds(300);
    setOpen(true);
    pickRelevantWin(category).then(setWin);
  }

  useEffect(() => {
    if (open) {
      tick.current = setInterval(() => {
        setSeconds((s) => {
          if (s <= 1) {
            if (tick.current) clearInterval(tick.current);
            setOpen(false);
            onPassed();
            return 300;
          }
          return s - 1;
        });
      }, 1000);
    }
    return () => { if (tick.current) clearInterval(tick.current); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  return { open, seconds, win, openCraving, close: () => setOpen(false) };
}

export function CravingSupportCard({
  seconds,
  win,
  tone,
  onDone,
}: {
  seconds: number;
  win: PastWin | null;
  tone: Tone;
  onDone: () => void;
}) {
  const { palette } = useTheme();
  return (
    <Card variant="tint" style={{ alignItems: 'center' }}>
      <Mini>Craving support</Mini>
      <Text style={{ fontFamily: typography.serifSemiBold, fontSize: 40, color: palette.accent, marginVertical: 6 }}>
        {String(Math.floor(seconds / 60)).padStart(2, '0')}:{String(seconds % 60).padStart(2, '0')}
      </Text>
      <Text style={{ fontSize: 13, color: palette.text, textAlign: 'center', lineHeight: 19 }}>
        {toneText(tone, {
          gentle: "Cravings peak and pass, usually within a few minutes. Breathe slowly. Drink some water. You don't have to act on this feeling.",
          direct: "This craving peaks in minutes, then drops. Breathe. Drink water. Ride it out — don't act on it.",
        })}
      </Text>
      {win && (
        <Text style={{ fontSize: 13, color: palette.accent, textAlign: 'center', lineHeight: 19, marginTop: 8, fontWeight: '600' }}>
          You've done this before: "{win.text}"
        </Text>
      )}
      <Button title="I'm through it" variant="ghost" size="sm" onPress={onDone} style={{ marginTop: 10 }} />
    </Card>
  );
}
