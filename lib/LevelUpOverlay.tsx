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
// to Équilibre's actual palette (colors.rose/roseDeep/pink/blushDeep) and
// shaped like an actual cherry-blossom petal (rounded base, notched tip,
// radial-gradient shading) — emoji glyphs carry their own fixed color/shape
// and can't be recolored or reshaped to match a brand palette. Kept the
// reference video's dark, out-of-frame background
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
import Svg, { Path, Defs, RadialGradient, Stop } from 'react-native-svg';
import { Text } from './ui';
import { colors, typography } from './theme';
import { onLevelUp } from './levelUpBus';
import { useLocalState } from './localStore';
import { TONE_KEY, DEFAULT_TONE } from './trackers';
import { toneText } from './tone';
import { haptics } from './haptics';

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
// A true cherry-blossom silhouette (rounded base tapering to a notched tip,
// like the real thing) instead of a flat ellipse, shaded with a radial
// gradient (pale near the base, deeper toward the tip) plus a faint center
// vein — reads as an actual petal catching light rather than a solid confetti
// chip, matching the reference video's realism without needing a raster
// asset or a new rendering dependency (still plain react-native-svg).
const PETAL_TONES: [string, string][] = [
  [colors.blushDeep, colors.pink],
  [colors.pink, colors.rose],
  [colors.rose, colors.roseDeep],
  [colors.blushDeep, colors.roseDeep],
];
const PETAL_PATH =
  'M12 21.5 C5.5 17.3 3.3 10.6 6.3 5.8 C7.9 3.3 10 2 12 4.6 C14 2 16.1 3.3 17.7 5.8 C20.7 10.6 18.5 17.3 12 21.5 Z';

let gradSeq = 0;

function Petal({ base, tip, size }: { base: string; tip: string; size: number }) {
  const id = useMemo(() => `eqPetalGrad${gradSeq++}`, []);
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Defs>
        <RadialGradient id={id} cx="50%" cy="78%" r="75%">
          <Stop offset="0%" stopColor="#fff" stopOpacity={0.5} />
          <Stop offset="40%" stopColor={base} stopOpacity={1} />
          <Stop offset="100%" stopColor={tip} stopOpacity={1} />
        </RadialGradient>
      </Defs>
      <Path d={PETAL_PATH} fill={`url(#${id})`} stroke={tip} strokeOpacity={0.3} strokeWidth={0.4} />
      <Path d="M12 19.5 C11.4 15, 11.4 8.5, 12 4.6" stroke={tip} strokeOpacity={0.35} strokeWidth={0.5} fill="none" />
    </Svg>
  );
}

// ---- timing budget (ms) — all petals are synced to these global checkpoints
// regardless of their individual stagger, so the number always fully forms
// and holds together rather than drifting in unevenly.
const TARGET_TOTAL_PETALS = 170;
const PETAL_POOL_SIZE = 260; // generous cap; a 3-digit level uses ~180-220 of these
const STAGGER_STEP_MS = 0.9; // per-petal pop-in/burst offset, for an organic (non-uniform) confetti burst
const BURST_MS = 380;        // confetti bursts outward from center — kept snappy, not sluggish
const CONVERGE_MS = 460;     // then gathers into the number's shape
const GATHER_END_MS = 1000;  // global checkpoint: every petal has arrived by here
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
  base: string;
  tip: string;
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
  const backdropOpacity = useRef(new Animated.Value(0)).current;
  const dismissTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => onLevelUp((lvl) => { haptics.success(); setLevel(lvl); }), []);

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
        const dist = 50 + Math.random() * 90;
        const tone = PETAL_TONES[Math.floor(Math.random() * PETAL_TONES.length)];
        // Triangular jitter (sum of two uniforms) instead of a flat uniform
        // spread — most petals cluster tight to the cell's true center, with
        // only the tail reaching into neighboring cells for overlap/fill, so
        // the numeral reads as a crisp shape rather than a loose scatter.
        const jitterX = (Math.random() + Math.random() - 1) * CELL_SIZE * 0.7;
        const jitterY = (Math.random() + Math.random() - 1) * CELL_SIZE * 0.7;
        plan.push({
          numeralDx: cell.dx + jitterX,
          numeralDy: cell.dy + jitterY,
          row: cell.row,
          scatterX: Math.cos(angle) * dist,
          scatterY: Math.sin(angle) * dist,
          // A gentle tumble, not a wild spin — large rotation compounded
          // with 170 petals all repositioning at once read as chaotic
          // during convergence rather than a controlled assembly.
          spinDeg: (20 + Math.random() * 70) * (Math.random() < 0.5 ? 1 : -1),
          staggerMs: 0,
          base: tone[0],
          tip: tone[1],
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
    backdropOpacity.setValue(0);

    // Fast, fully JS-driven backdrop fade (Modal itself uses animationType
    // "none" — its own native fade transition was stacking on top of this
    // one, making the whole thing feel like it took a beat to "wake up").
    Animated.timing(backdropOpacity, { toValue: 1, duration: 140, easing: Easing.out(Easing.quad), useNativeDriver: true }).start();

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
          Animated.timing(petal.x, { toValue: plan.numeralDx, duration: CONVERGE_MS, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
          Animated.timing(petal.y, { toValue: plan.numeralDy, duration: CONVERGE_MS, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
          Animated.timing(petal.rotate, { toValue: 1, duration: CONVERGE_MS, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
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
    <Modal transparent visible animationType="none" onRequestClose={close}>
      <AnimatedPressable style={[styles.overlay, { opacity: backdropOpacity }]} onPress={close}>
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
              <Petal base={plan.base} tip={plan.tip} size={plan.size} />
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
      </AnimatedPressable>
    </Modal>
  );
}

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

const styles = StyleSheet.create({
  // Near-opaque on purpose: at the old 0.55 alpha, a light screen underneath
  // (e.g. cream) bled through and washed this out into a muddy grey instead
  // of a proper dark stage for the petals — this needs to read as a dark
  // backdrop regardless of what screen it's covering.
  overlay: { flex: 1, backgroundColor: 'rgba(20,10,15,0.96)' },
  petal: { position: 'absolute', top: '50%', left: '50%' },
  shadow: { position: 'absolute', top: '50%', left: '50%', backgroundColor: 'rgba(0,0,0,0.35)' },
  caption: { position: 'absolute', left: 24, right: 24 },
  subtitle: { color: 'rgba(255,255,255,.75)', fontSize: 13, marginTop: 4, textAlign: 'center', lineHeight: 18 },
});
