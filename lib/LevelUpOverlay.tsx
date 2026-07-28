// ============================================================================
// lib/LevelUpOverlay.tsx — celebratory overlay for crossing a level boundary.
// ----------------------------------------------------------------------------
// Mounted once at the app root (app/_layout.tsx), same pattern as
// lib/CrisisAccess.tsx, so it can appear over any screen regardless of which
// action triggered the XP award — no per-screen wiring. Driven entirely by
// lib/levelUpBus.ts's onLevelUp(), which already covers every XP-earning
// action in the app (they all funnel through lib/actions.ts's awardXp()).
//
// Sequence, matched to a reference video the design was modeled on: ~170
// petals burst outward from center like confetti, converge into a dense,
// FILLED arrangement tracing the actual level number (a hand-authored 5x7
// bitmap digit font, heavily overlapped so it reads as a solid mass rather
// than a thin dotted outline — no canvas/Skia dependency needed for this),
// hold with a soft shadow underneath, then dissolve in a rolling
// top-to-bottom cascade down off-screen while fading.
//
// Petals are small SVG shapes (not emoji) specifically so they can be tinted
// to Équilibre's actual palette (colors.rose/roseDeep/pink/blushDeep) —
// emoji glyphs carry their own fixed color and can't be recolored to match
// a brand palette. Kept the reference video's dark, out-of-frame background
// idea as this app's own existing dimmed modal overlay (matches every other
// modal in the app — CrisisAccess, confirms, prompts) rather than the
// video's plain white studio backdrop, which would clash with everywhere
// else this kind of overlay appears.
//
// Built on React Native's built-in Animated API (useNativeDriver throughout)
// + react-native-svg (already used for Logo/icons/BalanceRing) — this
// project has no reanimated/lottie/confetti dependency, and the breathing
// exercise (app/tabs/mind.tsx) and study wheel (lib/SpinWheel.tsx) already
// establish plain Animated as the house style for this kind of moment.
//
// Pet level (app/tabs/study.tsx's petLevel) is derived from this same XP/
// level, so this one celebration already covers "your pet leveled up too"
// with no separate detection needed.
// ============================================================================

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Modal, View, Pressable, Animated, Easing, Dimensions, StyleSheet } from 'react-native';
import Svg, { Ellipse, Circle } from 'react-native-svg';
import { Text } from './ui';
import { colors, typography } from './theme';
import { onLevelUp } from './levelUpBus';
import { useLocalState } from './localStore';
import { TONE_KEY, DEFAULT_TONE } from './trackers';
import { toneText } from './tone';

// ---- 5x7 dot-matrix digit font (1 = lit cell), classic LED-sign style -----
const DIGIT_FONT: Record<string, string[]> = {
  '0': ['01110', '10001', '10011', '10101', '11001', '10001', '01110'],
  '1': ['00100', '01100', '00100', '00100', '00100', '00100', '01110'],
  '2': ['01110', '10001', '00001', '00010', '00100', '01000', '11111'],
  '3': ['11111', '00010', '00100', '00010', '00001', '10001', '01110'],
  '4': ['00010', '00110', '01010', '10010', '11111', '00010', '00010'],
  '5': ['11111', '10000', '11110', '00001', '00001', '10001', '01110'],
  '6': ['00110', '01000', '10000', '11110', '10001', '10001', '01110'],
  '7': ['11111', '00001', '00010', '00100', '01000', '01000', '01000'],
  '8': ['01110', '10001', '10001', '01110', '10001', '10001', '01110'],
  '9': ['01110', '10001', '10001', '01111', '00001', '00010', '01100'],
};
const DIGIT_ROWS = 7;
const DIGIT_COLS = 5;
const DIGIT_GAP = 1;
const CELL_SIZE = 18;

function numberCells(level: number): { dx: number; dy: number; row: number }[] {
  const digits = String(level).split('');
  const totalCols = digits.length * DIGIT_COLS + (digits.length - 1) * DIGIT_GAP;
  const cells: { dx: number; dy: number; row: number }[] = [];
  digits.forEach((d, di) => {
    const pattern = DIGIT_FONT[d];
    if (!pattern) return;
    const colOffset = di * (DIGIT_COLS + DIGIT_GAP);
    pattern.forEach((rowStr, row) => {
      for (let col = 0; col < DIGIT_COLS; col++) {
        if (rowStr[col] === '1') {
          const gridCol = colOffset + col;
          cells.push({
            dx: (gridCol - (totalCols - 1) / 2) * CELL_SIZE,
            dy: (row - (DIGIT_ROWS - 1) / 2) * CELL_SIZE,
            row,
          });
        }
      }
    });
  });
  return cells;
}

function numeralWidth(level: number): number {
  const digitCount = String(level).length;
  return (digitCount * DIGIT_COLS + (digitCount - 1) * DIGIT_GAP) * CELL_SIZE;
}

// ---- petal shape ------------------------------------------------------------
// A single elongated ellipse reads as "a petal" on its own and merges into a
// dense flower-like mass once dozens overlap in the numeral — matching how
// the reference video's individual falling petals accumulate into clusters,
// rather than each particle being its own multi-petal flower (far cheaper to
// render at ~170 instances, and closer to what's actually happening there).
const PETAL_COLORS = [colors.rose, colors.roseDeep, colors.pink, colors.blushDeep];

function Petal({ color, size }: { color: string; size: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Ellipse cx={12} cy={12} rx={10} ry={6.5} fill={color} />
      <Circle cx={12} cy={12} r={2} fill={colors.gold} opacity={0.55} />
    </Svg>
  );
}

// ---- timing budget (ms) — all petals are synced to these global checkpoints
// regardless of their individual stagger, so the number always fully forms
// and holds together rather than drifting in unevenly.
const TARGET_TOTAL_PETALS = 170;
const PETAL_POOL_SIZE = 260; // generous cap; a 3-digit level uses ~180-220 of these
const STAGGER_STEP_MS = 1.3; // per-petal pop-in/burst offset, for an organic (non-uniform) confetti burst
const BURST_MS = 450;        // confetti bursts outward from center
const CONVERGE_MS = 550;     // then gathers into the number's shape
const GATHER_END_MS = 1300;  // global checkpoint: every petal has arrived by here
const HOLD_MS = 700;         // number stays fully formed and readable
const CASCADE_START_MS = GATHER_END_MS + HOLD_MS;
const ROW_DELAY_STEP_MS = 90; // rolling cascade: top rows dissolve before bottom rows
const MAX_ROW_DELAY_MS = (DIGIT_ROWS - 1) * ROW_DELAY_STEP_MS;
const FALL_MS = 1300;
const FALL_FADE_START_MS = 500; // petal starts fading this far into its own fall
const FALL_DISTANCE = Dimensions.get('window').height / 2 + 80;
const AUTO_DISMISS_MS = CASCADE_START_MS + MAX_ROW_DELAY_MS + FALL_MS + 300;

interface PetalPlan {
  numeralDx: number; numeralDy: number; row: number;
  scatterX: number; scatterY: number;
  spinDeg: number;
  staggerMs: number;
  color: string;
  size: number;
}

export function LevelUpOverlay() {
  const [level, setLevel] = useState<number | null>(null);
  const [toneState] = useLocalState(TONE_KEY, DEFAULT_TONE);
  const petals = useRef(
    Array.from({ length: PETAL_POOL_SIZE }, () => ({
      x: new Animated.Value(0),
      y: new Animated.Value(0),
      rotate: new Animated.Value(0),
      opacity: new Animated.Value(0),
    })),
  ).current;
  const captionOpacity = useRef(new Animated.Value(0)).current;
  const shadowOpacity = useRef(new Animated.Value(0)).current;
  const dismissTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => onLevelUp(setLevel), []);

  // Randomized once per actual level-up (not on every re-render — e.g. a
  // theme toggle mid-animation shouldn't reshuffle petal positions), since
  // this only recomputes when `level` itself changes.
  const petalPlan: PetalPlan[] = useMemo(() => {
    if (level == null) return [];
    const cells = numberCells(level);
    if (!cells.length) return [];
    const perCell = Math.max(3, Math.min(7, Math.round(TARGET_TOTAL_PETALS / cells.length)));
    const plan: PetalPlan[] = [];
    for (const cell of cells) {
      for (let k = 0; k < perCell; k++) {
        const angle = Math.random() * Math.PI * 2;
        const dist = 70 + Math.random() * 150;
        // Jitter wider than the cell itself so neighboring lit cells'
        // petals overlap and read as one filled, solid numeral (like the
        // reference video) instead of a thin dotted outline.
        plan.push({
          numeralDx: cell.dx + (Math.random() - 0.5) * CELL_SIZE * 1.15,
          numeralDy: cell.dy + (Math.random() - 0.5) * CELL_SIZE * 1.15,
          row: cell.row,
          scatterX: Math.cos(angle) * dist,
          scatterY: Math.sin(angle) * dist,
          spinDeg: (180 + Math.random() * 360) * (Math.random() < 0.5 ? 1 : -1),
          staggerMs: 0,
          color: PETAL_COLORS[Math.floor(Math.random() * PETAL_COLORS.length)],
          size: 16 + Math.random() * 10,
        });
      }
    }
    const capped = plan.slice(0, PETAL_POOL_SIZE);
    capped.forEach((p, i) => { p.staggerMs = i * STAGGER_STEP_MS; });
    return capped;
  }, [level]);

  useEffect(() => {
    if (level == null || !petalPlan.length) return;

    petals.forEach((p) => {
      p.x.setValue(0); p.y.setValue(0); p.rotate.setValue(0); p.opacity.setValue(0);
    });
    captionOpacity.setValue(0);
    shadowOpacity.setValue(0);

    const animations = petalPlan.map((plan, i) => {
      const petal = petals[i];
      const finishOfConverge = plan.staggerMs + BURST_MS + CONVERGE_MS;
      const holdDelay = Math.max(0, CASCADE_START_MS - finishOfConverge);
      const rowDelay = plan.row * ROW_DELAY_STEP_MS;
      return Animated.sequence([
        Animated.delay(plan.staggerMs),
        Animated.parallel([
          Animated.timing(petal.opacity, { toValue: 1, duration: 80, useNativeDriver: true }),
          Animated.timing(petal.x, { toValue: plan.scatterX, duration: BURST_MS, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
          Animated.timing(petal.y, { toValue: plan.scatterY, duration: BURST_MS, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
          Animated.timing(petal.rotate, { toValue: 0.7, duration: BURST_MS, easing: Easing.out(Easing.quad), useNativeDriver: true }),
        ]),
        Animated.parallel([
          Animated.timing(petal.x, { toValue: plan.numeralDx, duration: CONVERGE_MS, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
          Animated.timing(petal.y, { toValue: plan.numeralDy, duration: CONVERGE_MS, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
          Animated.timing(petal.rotate, { toValue: 1, duration: CONVERGE_MS, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
        ]),
        Animated.delay(holdDelay + rowDelay),
        Animated.parallel([
          Animated.timing(petal.y, { toValue: plan.numeralDy + FALL_DISTANCE, duration: FALL_MS, easing: Easing.in(Easing.quad), useNativeDriver: true }),
          Animated.sequence([
            Animated.delay(FALL_FADE_START_MS),
            Animated.timing(petal.opacity, { toValue: 0, duration: FALL_MS - FALL_FADE_START_MS, useNativeDriver: true }),
          ]),
        ]),
      ]);
    });
    Animated.parallel(animations).start();

    Animated.sequence([
      Animated.delay(GATHER_END_MS),
      Animated.timing(captionOpacity, { toValue: 1, duration: 250, useNativeDriver: true }),
      Animated.delay(Math.max(0, HOLD_MS - 250)),
      Animated.timing(captionOpacity, { toValue: 0, duration: 400, useNativeDriver: true }),
    ]).start();

    // Soft shadow under the numeral — the reference video's flowers sit on a
    // lit surface with a visible drop shadow; a single low-opacity blurred-
    // looking ellipse approximates that "resting on a surface" depth cue
    // without needing a real blur (not available via plain Animated/SVG).
    Animated.sequence([
      Animated.delay(GATHER_END_MS - 200),
      Animated.timing(shadowOpacity, { toValue: 1, duration: 300, useNativeDriver: true }),
      Animated.delay(Math.max(0, HOLD_MS - 100)),
      Animated.timing(shadowOpacity, { toValue: 0, duration: 400, useNativeDriver: true }),
    ]).start();

    dismissTimer.current = setTimeout(close, AUTO_DISMISS_MS);
    return () => {
      if (dismissTimer.current) clearTimeout(dismissTimer.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [level, petalPlan]);

  function close() {
    if (dismissTimer.current) clearTimeout(dismissTimer.current);
    setLevel(null);
  }

  if (level == null) return null;
  const captionTop = (DIGIT_ROWS * CELL_SIZE) / 2 + 22;
  const shadowWidth = numeralWidth(level) * 0.85;

  return (
    <Modal transparent visible animationType="fade" onRequestClose={close}>
      <Pressable style={styles.overlay} onPress={close}>
        <Animated.View
          style={[
            styles.shadow,
            {
              width: shadowWidth,
              height: shadowWidth * 0.22,
              borderRadius: shadowWidth * 0.22,
              marginLeft: -shadowWidth / 2,
              opacity: shadowOpacity,
            },
          ]}
        />

        {petalPlan.map((plan, i) => {
          const petal = petals[i];
          return (
            <Animated.View
              key={i}
              style={[
                styles.petal,
                {
                  marginTop: -plan.size / 2,
                  marginLeft: -plan.size / 2,
                  opacity: petal.opacity,
                  transform: [
                    { translateX: petal.x },
                    { translateY: petal.y },
                    { rotate: petal.rotate.interpolate({ inputRange: [0, 1], outputRange: ['0deg', `${plan.spinDeg}deg`] }) },
                  ],
                },
              ]}
            >
              <Petal color={plan.color} size={plan.size} />
            </Animated.View>
          );
        })}

        <Animated.View
          style={[
            styles.caption,
            { top: `50%`, marginTop: captionTop, opacity: captionOpacity },
          ]}
        >
          <Text style={{ fontFamily: typography.mono, fontSize: 11, letterSpacing: 1.5, color: 'rgba(255,255,255,.85)', textAlign: 'center', textTransform: 'uppercase' }}>
            Level up
          </Text>
          <Text style={styles.subtitle}>
            {toneText(toneState.tone, {
              gentle: 'All that small, steady effort added up.',
              direct: "You put in the work — that's a real level, not a fluke.",
            })}
          </Text>
        </Animated.View>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, backgroundColor: 'rgba(26,14,20,0.55)' },
  petal: { position: 'absolute', top: '50%', left: '50%' },
  shadow: { position: 'absolute', top: '50%', left: '50%', backgroundColor: 'rgba(0,0,0,0.35)' },
  caption: { position: 'absolute', left: 24, right: 24 },
  subtitle: { color: 'rgba(255,255,255,.75)', fontSize: 13, marginTop: 4, textAlign: 'center', lineHeight: 18 },
});
