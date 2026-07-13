// ============================================================================
// lib/SpinWheel.tsx — a real SVG pie wheel with exact rotation math, matching
// ORIGINAL.html's renderWheel/spinWheel (not the slot-cycle approximation
// this screen used to have). A fixed pointer sits at 12 o'clock; spinning
// computes the precise rotation needed to land the chosen slice under it.
// ============================================================================

import React, { forwardRef, useImperativeHandle, useRef, useState } from 'react';
import { View, Animated, Easing } from 'react-native';
import Svg, { Path, Text as SvgText, G } from 'react-native-svg';
import { colors, typography } from './theme';

const SLICE_COLORS = [
  colors.rose, colors.pink, colors.catStudy, colors.catMind,
  colors.catAlcohol, colors.catScreen, colors.catTobacco, colors.roseDeep,
];

export interface SpinWheelHandle {
  spin: () => void;
}

function polar(cx: number, cy: number, r: number, angleDeg: number) {
  const rad = ((angleDeg - 90) * Math.PI) / 180; // 0deg = 12 o'clock
  return { x: cx + r * Math.cos(rad), y: cy + r * Math.sin(rad) };
}

function sliceCathPath(cx: number, cy: number, r: number, startAngle: number, endAngle: number): string {
  const start = polar(cx, cy, r, startAngle);
  const end = polar(cx, cy, r, endAngle);
  const largeArc = endAngle - startAngle > 180 ? 1 : 0;
  return `M ${cx} ${cy} L ${start.x} ${start.y} A ${r} ${r} 0 ${largeArc} 1 ${end.x} ${end.y} Z`;
}

export const SpinWheel = forwardRef<SpinWheelHandle, {
  subjects: string[];
  size?: number;
  spinning: boolean;
  onSpinStart: () => void;
  onResult: (subject: string, index: number) => void;
}>(function SpinWheel({ subjects, size = 220, spinning, onSpinStart, onResult }, ref) {
  const rotation = useRef(new Animated.Value(0)).current;
  const currentRotationRef = useRef(0);
  const [rotationDeg, setRotationDeg] = useState(0); // for re-render on programmatic reads if ever needed

  useImperativeHandle(ref, () => ({
    spin() {
      if (spinning || subjects.length === 0) return;
      onSpinStart();
      const n = subjects.length;
      const step = 360 / n;
      const finalIndex = Math.floor(Math.random() * n);
      const centerAngle = finalIndex * step + step / 2;
      const targetMod = (360 - centerAngle) % 360;
      const currentMod = ((currentRotationRef.current % 360) + 360) % 360;
      const delta = 4 * 360 + ((targetMod - currentMod + 360) % 360);
      const newRotation = currentRotationRef.current + delta;

      Animated.timing(rotation, {
        toValue: newRotation,
        duration: 3200,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }).start(() => {
        currentRotationRef.current = newRotation;
        setRotationDeg(newRotation);
        onResult(subjects[finalIndex], finalIndex);
      });
    },
  }));

  const n = Math.max(subjects.length, 1);
  const step = 360 / n;
  const cx = size / 2;
  const cy = size / 2;
  const r = size / 2 - 4;

  const rotateStr = rotation.interpolate({ inputRange: [0, 360], outputRange: ['0deg', '360deg'] });

  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      {/* Fixed pointer */}
      <View
        style={{
          position: 'absolute', top: -6, zIndex: 3,
          width: 0, height: 0,
          borderLeftWidth: 10, borderRightWidth: 10, borderTopWidth: 16,
          borderLeftColor: 'transparent', borderRightColor: 'transparent', borderTopColor: colors.rose,
        }}
      />
      <Animated.View style={{ width: size, height: size, transform: [{ rotate: rotateStr }] }}>
        <Svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
          <G>
            {subjects.map((s, i) => {
              const startAngle = i * step;
              const endAngle = startAngle + step;
              const mid = startAngle + step / 2;
              const labelPos = polar(cx, cy, r * 0.62, mid);
              return (
                <G key={s + i}>
                  <Path d={sliceCathPath(cx, cy, r, startAngle, endAngle)} fill={SLICE_COLORS[i % SLICE_COLORS.length]} stroke="#fff" strokeWidth={2} />
                  <SvgText
                    x={labelPos.x}
                    y={labelPos.y}
                    fontSize={size * 0.045}
                    fill="#fff"
                    fontFamily={typography.sansBold}
                    textAnchor="middle"
                    rotation={mid}
                    originX={labelPos.x}
                    originY={labelPos.y}
                  >
                    {s.length > 10 ? `${s.slice(0, 9)}…` : s}
                  </SvgText>
                </G>
              );
            })}
          </G>
        </Svg>
      </Animated.View>
    </View>
  );
});
