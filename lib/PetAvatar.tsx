// ============================================================================
// lib/PetAvatar.tsx — the companion, drawn as themed SVG.
// ----------------------------------------------------------------------------
// 8 species (ORIGINAL.html's Study pet picker): fox, cat, dog, rabbit, owl,
// penguin, frog, panda. All share a common head/eyes/mouth/accessory
// structure, with per-species ears/coloring/flourishes swapped in — keeps
// this from being 8 fully bespoke drawings while still giving each species a
// distinct silhouette. `mood` drives the mouth shape (used by both the
// checkin-mood-based Pet screen and the XP-tier-based Study screen, which
// maps its 5 energy tiers down to these 4 mouth shapes).
// ============================================================================

import React from 'react';
import Svg, { Circle, Path, Ellipse, G } from 'react-native-svg';
import { useTheme } from './ThemeProvider';
import { PetMood } from './pet';

export type PetSpecies = 'fox' | 'cat' | 'dog' | 'rabbit' | 'owl' | 'penguin' | 'frog' | 'panda';

export const PET_SPECIES: { key: PetSpecies; label: string; glyph: string }[] = [
  { key: 'fox', label: 'Fox', glyph: '🦊' },
  { key: 'cat', label: 'Cat', glyph: '🐱' },
  { key: 'dog', label: 'Dog', glyph: '🐶' },
  { key: 'rabbit', label: 'Rabbit', glyph: '🐰' },
  { key: 'owl', label: 'Owl', glyph: '🦉' },
  { key: 'penguin', label: 'Penguin', glyph: '🐧' },
  { key: 'frog', label: 'Frog', glyph: '🐸' },
  { key: 'panda', label: 'Panda', glyph: '🐼' },
];

export function PetAvatar({ mood, accessories, species = 'fox', size = 160 }: {
  mood: PetMood;
  accessories: string[];
  species?: PetSpecies;
  size?: number;
}) {
  const { palette, isDark } = useTheme();

  const palettes: Record<PetSpecies, { fur: string; furDark: string; belly: string }> = {
    fox: { fur: isDark ? '#FF8FC4' : '#FF9EC1', furDark: isDark ? '#E0407A' : '#FF5C93', belly: isDark ? '#2A1620' : '#FFF6FA' },
    cat: { fur: isDark ? '#C9B8E8' : '#D9C7F5', furDark: isDark ? '#8B6DBE' : '#A78BFA', belly: isDark ? '#2A2338' : '#FBF6FF' },
    dog: { fur: isDark ? '#E0B589' : '#F2C79B', furDark: isDark ? '#B27C4C' : '#C98A4E', belly: isDark ? '#2E241A' : '#FFF8EE' },
    rabbit: { fur: isDark ? '#D8D6E8' : '#E9E7F7', furDark: isDark ? '#9C98C4' : '#B6B0E0', belly: isDark ? '#26263A' : '#FFFFFF' },
    owl: { fur: isDark ? '#C9A16B' : '#D9AE72', furDark: isDark ? '#8A6438' : '#A9763F', belly: isDark ? '#2E2718' : '#FFF6E8' },
    penguin: { fur: isDark ? '#3A4048' : '#2B2F36', furDark: isDark ? '#20242A' : '#181B1F', belly: isDark ? '#F0F0F0' : '#FFFFFF' },
    frog: { fur: isDark ? '#7ED08A' : '#8CDC98', furDark: isDark ? '#3E9C52' : '#4FB864', belly: isDark ? '#26311F' : '#F1FBEE' },
    panda: { fur: isDark ? '#F0F0F0' : '#FFFFFF', furDark: isDark ? '#1A1A1A' : '#1A0E14', belly: isDark ? '#2A2A2A' : '#FFFFFF' },
  };
  const { fur, furDark, belly } = palettes[species];

  const mouth: Record<PetMood, string> = {
    happy:   'M62 96 Q80 112 98 96',
    content: 'M66 100 Q80 108 94 100',
    low:     'M64 106 Q80 96 96 106',
    neutral: 'M66 102 L94 102',
  };

  function Ears() {
    switch (species) {
      case 'cat':
        return <G><Path d="M42 42 L52 72 L32 68 Z" fill={furDark} /><Path d="M118 42 L108 72 L128 68 Z" fill={furDark} /></G>;
      case 'dog':
        return <G><Ellipse cx={35} cy={62} rx={14} ry={22} fill={furDark} transform="rotate(-15 35 62)" /><Ellipse cx={125} cy={62} rx={14} ry={22} fill={furDark} transform="rotate(15 125 62)" /></G>;
      case 'rabbit':
        return <G><Ellipse cx={62} cy={22} rx={9} ry={30} fill={fur} /><Ellipse cx={62} cy={22} rx={4.5} ry={22} fill={furDark} /><Ellipse cx={98} cy={22} rx={9} ry={30} fill={fur} /><Ellipse cx={98} cy={22} rx={4.5} ry={22} fill={furDark} /></G>;
      case 'owl':
        return <G><Path d="M48 42 L58 58 L40 56 Z" fill={furDark} /><Path d="M112 42 L102 58 L120 56 Z" fill={furDark} /></G>;
      case 'penguin':
        return null;
      case 'frog':
        return null;
      case 'panda':
        return <G><Circle cx={42} cy={45} r={16} fill={furDark} /><Circle cx={118} cy={45} r={16} fill={furDark} /></G>;
      case 'fox':
      default:
        return <G><Path d="M40 40 L55 70 L30 65 Z" fill={furDark} /><Path d="M120 40 L105 70 L130 65 Z" fill={furDark} /></G>;
    }
  }

  const eyesOnTop = species === 'frog';
  const eyeY = eyesOnTop ? 55 : 80;
  const hasEyePatches = species === 'panda';

  return (
    <Svg width={size} height={size} viewBox="0 0 160 160">
      <Ears />
      {/* head */}
      <Circle cx={80} cy={85} r={45} fill={fur} />
      {/* penguin/owl chest, panda eye patches, belly patch */}
      {species === 'penguin' && <Ellipse cx={80} cy={100} rx={26} ry={32} fill={belly} />}
      {species !== 'penguin' && <Ellipse cx={80} cy={95} rx={30} ry={26} fill={belly} />}
      {hasEyePatches && <G><Ellipse cx={66} cy={80} rx={11} ry={14} fill={furDark} /><Ellipse cx={94} cy={80} rx={11} ry={14} fill={furDark} /></G>}
      {species === 'owl' && <G><Circle cx={66} cy={80} r={11} fill="#fff" /><Circle cx={94} cy={80} r={11} fill="#fff" /></G>}

      {/* eyes */}
      {eyesOnTop ? (
        <G>
          <Circle cx={66} cy={eyeY} r={9} fill="#fff" /><Circle cx={94} cy={eyeY} r={9} fill="#fff" />
          <Circle cx={66} cy={eyeY} r={4.5} fill="#1A0E14" /><Circle cx={94} cy={eyeY} r={4.5} fill="#1A0E14" />
        </G>
      ) : (
        <G><Circle cx={66} cy={80} r={5} fill={palette.text} /><Circle cx={94} cy={80} r={5} fill={palette.text} /></G>
      )}

      {/* beak (owl/penguin) or nose */}
      {species === 'owl' || species === 'penguin' ? (
        <Path d="M76 88 L84 88 L80 98 Z" fill="#F2A93B" />
      ) : (
        <Circle cx={80} cy={90} r={4} fill={furDark} />
      )}

      {/* whiskers (cat) */}
      {species === 'cat' && (
        <G stroke={furDark} strokeWidth={1.5} strokeLinecap="round">
          <Path d="M50 92 L30 88 M50 97 L30 97" />
          <Path d="M110 92 L130 88 M110 97 L130 97" />
        </G>
      )}

      {/* mouth */}
      <Path d={mouth[mood]} stroke={palette.text} strokeWidth={2.5} fill="none" strokeLinecap="round" />

      {/* accessories */}
      <G>
        {accessories.includes('pet_bow') && (
          <Path d="M70 128 L80 122 L90 128 L80 134 Z" fill={furDark} />
        )}
        {accessories.includes('pet_glasses') && (
          <G>
            <Circle cx={66} cy={80} r={9} stroke={palette.text} strokeWidth={2} fill="none" />
            <Circle cx={94} cy={80} r={9} stroke={palette.text} strokeWidth={2} fill="none" />
            <Path d="M75 80 L85 80" stroke={palette.text} strokeWidth={2} />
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
