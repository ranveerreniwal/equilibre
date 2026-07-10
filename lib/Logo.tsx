// ============================================================================
// lib/Logo.tsx — the redesigned Équilibre mark.
// ----------------------------------------------------------------------------
// A balance motif: two teardrop "weights" resting in equilibrium around a
// center point. Uses react-native-svg so it scales crisply and can pick up the
// theme accent. This replaces the old placeholder logo.
// ============================================================================

import React from 'react';
import Svg, { Circle, Path, Ellipse } from 'react-native-svg';
import { useTheme } from './ThemeProvider';

export function Logo({ size = 32 }: { size?: number }) {
  const { palette, isDark } = useTheme();
  const ring = isDark ? '#3A1526' : '#FFE4EF';
  const dropA = isDark ? '#FF8FC4' : '#FF7FAE';
  const dropB = isDark ? '#FFB0CE' : '#FFB0CE';
  const base = isDark ? '#9C6BB5' : '#C9A0DC';

  return (
    <Svg width={size} height={size} viewBox="0 0 32 32">
      <Circle cx={16} cy={16} r={15} fill={ring} />
      {/* left weight */}
      <Path d="M16 6 C11 9 9 14 11 19 C13 16 14 12 16 10 Z" fill={dropA} />
      {/* right weight */}
      <Path d="M16 6 C21 9 23 14 21 19 C19 16 18 12 16 10 Z" fill={dropB} />
      {/* balance base */}
      <Ellipse cx={16} cy={22} rx={6.5} ry={3} fill={base} />
      {/* fulcrum */}
      <Circle cx={16} cy={16} r={2.4} fill={palette.accent} />
    </Svg>
  );
}
