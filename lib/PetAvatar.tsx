// ============================================================================
// lib/PetAvatar.tsx — the redesigned companion, drawn as themed SVG.
// ----------------------------------------------------------------------------
// A soft round fox-like companion whose expression reflects mood. Equipped
// accessories render on top. Kept vector so it scales and themes cleanly.
// ============================================================================

import React from 'react';
import Svg, { Circle, Path, Ellipse, G } from 'react-native-svg';
import { useTheme } from './ThemeProvider';
import { PetMood } from './pet';

export function PetAvatar({ mood, accessories, size = 160 }: {
  mood: PetMood;
  accessories: string[];
  size?: number;
}) {
  const { palette, isDark } = useTheme();
  const fur = isDark ? '#FF8FC4' : '#FF9EC1';
  const furDark = isDark ? '#E0407A' : '#FF5C93';
  const belly = isDark ? '#2A1620' : '#FFF6FA';

  // Mouth path by mood.
  const mouth: Record<PetMood, string> = {
    happy:   'M62 96 Q80 112 98 96',
    content: 'M66 100 Q80 108 94 100',
    low:     'M64 106 Q80 96 96 106',
    neutral: 'M66 102 L94 102',
  };

  return (
    <Svg width={size} height={size} viewBox="0 0 160 160">
      {/* ears */}
      <Path d="M40 40 L55 70 L30 65 Z" fill={furDark} />
      <Path d="M120 40 L105 70 L130 65 Z" fill={furDark} />
      {/* head */}
      <Circle cx={80} cy={85} r={45} fill={fur} />
      {/* belly/face patch */}
      <Ellipse cx={80} cy={95} rx={30} ry={26} fill={belly} />
      {/* eyes */}
      <Circle cx={66} cy={80} r={5} fill="#1A0E14" />
      <Circle cx={94} cy={80} r={5} fill="#1A0E14" />
      {/* nose */}
      <Circle cx={80} cy={90} r={4} fill={furDark} />
      {/* mouth */}
      <Path d={mouth[mood]} stroke="#1A0E14" strokeWidth={2.5} fill="none" strokeLinecap="round" />

      {/* accessories */}
      <G>
        {accessories.includes('pet_bow') && (
          <Path d="M70 128 L80 122 L90 128 L80 134 Z" fill={furDark} />
        )}
        {accessories.includes('pet_glasses') && (
          <G>
            <Circle cx={66} cy={80} r={9} stroke="#1A0E14" strokeWidth={2} fill="none" />
            <Circle cx={94} cy={80} r={9} stroke="#1A0E14" strokeWidth={2} fill="none" />
            <Path d="M75 80 L85 80" stroke="#1A0E14" strokeWidth={2} />
          </G>
        )}
        {accessories.includes('pet_hat') && (
          <G>
            <Path d="M58 46 L102 46 L96 30 L64 30 Z" fill="#1A0E14" />
            <Path d="M52 46 L108 46 L108 52 L52 52 Z" fill="#1A0E14" />
          </G>
        )}
        {accessories.includes('pet_crown') && (
          <Path d="M58 42 L66 28 L74 40 L80 26 L86 40 L94 28 L102 42 Z" fill={palette.accent} />
        )}
      </G>
    </Svg>
  );
}
