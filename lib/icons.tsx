// ============================================================================
// lib/icons.tsx — the app's icon set, ported 1:1 from ORIGINAL.html's inline
// SVGs (data-ic="..." spans and the five tab icons). One <Icon name="..." />
// covers every icon used across screens so paths live in exactly one place.
// ============================================================================

import React from 'react';
import Svg, { Path, Circle, Rect, Line, Ellipse, G } from 'react-native-svg';

export type IconName =
  | 'home' | 'mind' | 'study' | 'community' | 'you'
  | 'flame' | 'sparkle' | 'trend' | 'check' | 'check-sm' | 'breathe' | 'heart'
  | 'chat' | 'lifering' | 'camera' | 'leaf' | 'lock' | 'coffee' | 'bus' | 'school'
  | 'walk' | 'dice' | 'pencil' | 'globe' | 'moon' | 'book' | 'trophy' | 'gem'
  | 'wave' | 'star' | 'owl' | 'no-smoke' | 'wellbeing' | 'mood-low' | 'mood-meh'
  | 'mood-good' | 'mood-great' | 'starface' | 'person1' | 'person2' | 'clapper'
  | 'camera2' | 'play' | 'pause' | 'pin' | 'shield' | 'clock-circle' | 'arrow-up'
  | 'check-circle' | 'petal' | 'tobacco' | 'alcohol' | 'vape' | 'academics' | 'screen' | 'search' | 'headphones' | 'keyboard' | 'paw';

function paths(name: IconName): { viewBox: string; el: React.ReactNode } {
  switch (name) {
    case 'home':
      return { viewBox: '0 0 24 24', el: <Path d="M4 11l8-7 8 7v8a1 1 0 01-1 1h-4v-6h-6v6H5a1 1 0 01-1-1z" strokeLinejoin="round" /> };
    case 'mind':
      return { viewBox: '0 0 24 24', el: <Path d="M12 21s-7-4.5-7-10a4 4 0 017-2.5A4 4 0 0119 11c0 5.5-7 10-7 10z" strokeLinejoin="round" /> };
    case 'study':
      return { viewBox: '0 0 24 24', el: <G><Path d="M4 5h16v12H4z" /><Path d="M4 9h16M9 17v3M15 17v3" /></G> };
    case 'community':
      return {
        viewBox: '0 0 24 24',
        el: (
          <G>
            <Circle cx={9} cy={8} r={3} />
            <Circle cx={16} cy={10} r={2.3} />
            <Path d="M3 19c0-3 2.7-5 6-5s6 2 6 5M15 18c0-2 1.5-3.5 4-3.5s4 1.5 4 3.5" strokeLinecap="round" />
          </G>
        ),
      };
    case 'you':
      return { viewBox: '0 0 24 24', el: <G><Circle cx={12} cy={8} r={4} /><Path d="M4 20c0-4 3.6-6 8-6s8 2 8 6" strokeLinecap="round" /></G> };
    case 'flame':
      return { viewBox: '0 0 24 24', el: <Path d="M12 3c1 3-3 4-3 8a3 3 0 006 0c1.5 1 2 3 2 4.5A5 5 0 016 15.5C6 10 12 8 12 3z" strokeLinecap="round" strokeLinejoin="round" /> };
    case 'sparkle':
      return { viewBox: '0 0 24 24', el: <Path d="M12 3l1.6 5.2L19 10l-5.4 1.8L12 17l-1.6-5.2L5 10l5.4-1.8L12 3z" strokeLinecap="round" strokeLinejoin="round" /> };
    case 'trend':
      return { viewBox: '0 0 24 24', el: <G><Path d="M4 17l5-6 4 3 6-8" /><Path d="M15 6h4v4" /></G> };
    case 'check':
      return { viewBox: '0 0 24 24', el: <Path d="M4 12.5l5 5 11-11" strokeLinecap="round" strokeLinejoin="round" /> };
    case 'check-sm':
      return { viewBox: '0 0 14 14', el: <Path d="M2 7l3 3 7-8" strokeLinecap="round" strokeLinejoin="round" /> };
    case 'breathe':
      return {
        viewBox: '0 0 24 24',
        el: (
          <G>
            <Path d="M12 3v8" />
            <Path d="M12 9c-1.5-2-3-2.5-4.5-2-2 .7-3 3-2.5 6 .4 2.6 2 4.5 4 4.5 1.3 0 2-.8 2-2.2V9z" />
            <Path d="M12 9c1.5-2 3-2.5 4.5-2 2 .7 3 3 2.5 6-.4 2.6-2 4.5-4 4.5-1.3 0-2-.8-2-2.2V9z" />
            <Path d="M9.5 8.2L8 6M14.5 8.2L16 6" />
          </G>
        ),
      };
    case 'heart':
      return { viewBox: '0 0 24 24', el: <Path d="M12 20s-7.5-4.7-9.4-9.4C1.4 7.2 3.6 4 7 4c2 0 3.6 1.1 5 3 1.4-1.9 3-3 5-3 3.4 0 5.6 3.2 4.4 6.6C19.5 15.3 12 20 12 20z" /> };
    case 'chat':
      return { viewBox: '0 0 24 24', el: <Path d="M4 5.5h16v10H9.5L5 19v-3.5H4z" /> };
    case 'lifering':
      return { viewBox: '0 0 24 24', el: <G><Circle cx={12} cy={12} r={8} /><Circle cx={12} cy={12} r={3.2} /><Path d="M6.3 6.3l3.6 3.6M17.7 6.3l-3.6 3.6M6.3 17.7l3.6-3.6M17.7 17.7l-3.6-3.6" /></G> };
    case 'camera':
      return { viewBox: '0 0 24 24', el: <G><Rect x={3} y={7} width={18} height={13} rx={2} /><Path d="M8 7l1.5-2.5h5L16 7" /><Circle cx={12} cy={13.5} r={3.2} /></G> };
    case 'camera2':
      return paths('camera');
    case 'leaf':
      return { viewBox: '0 0 24 24', el: <G><Path d="M5 19C3 12 8 4 19 4c1 8-4 14-14 15z" /><Path d="M6 18c3-5 6-8 12-12" /></G> };
    case 'lock':
      return { viewBox: '0 0 24 24', el: <G><Rect x={5} y={10.5} width={14} height={9.5} rx={2} /><Path d="M8 10.5V8a4 4 0 018 0v2.5" /></G> };
    case 'coffee':
      return { viewBox: '0 0 24 24', el: <G><Path d="M5 9h11v5a4 4 0 01-4 4H9a4 4 0 01-4-4V9z" /><Path d="M16 10.5h1.5a2 2 0 010 4H16" /><Path d="M8 5.5c0 1-1 1-1 2M11.5 5.5c0 1-1 1-1 2" /></G> };
    case 'bus':
      return { viewBox: '0 0 24 24', el: <G><Rect x={4} y={5} width={16} height={11} rx={2} /><Line x1={4} y1={10} x2={20} y2={10} /><Circle cx={8} cy={19} r={1.3} /><Circle cx={16} cy={19} r={1.3} /></G> };
    case 'school':
      return { viewBox: '0 0 24 24', el: <G><Path d="M4 21V10l8-5 8 5v11" /><Path d="M9 21v-6h6v6" /></G> };
    case 'walk':
      return { viewBox: '0 0 24 24', el: <G><Circle cx={13} cy={4.5} r={1.6} /><Path d="M11 8l3 2 3-1M14 10l-1 5 3 6M13 15l-4 2-1 4" /></G> };
    case 'dice':
      return {
        viewBox: '0 0 24 24',
        el: (
          <G>
            <Rect x={4} y={4} width={16} height={16} rx={3} />
            <Circle cx={9} cy={9} r={1} fill="currentColor" />
            <Circle cx={15} cy={9} r={1} fill="currentColor" />
            <Circle cx={12} cy={12} r={1} fill="currentColor" />
            <Circle cx={9} cy={15} r={1} fill="currentColor" />
            <Circle cx={15} cy={15} r={1} fill="currentColor" />
          </G>
        ),
      };
    case 'pencil':
      return { viewBox: '0 0 24 24', el: <G><Path d="M4 20l1-4 11-11 3 3-11 11-4 1z" /><Line x1={14} y1={6} x2={17} y2={9} /></G> };
    case 'globe':
      return { viewBox: '0 0 24 24', el: <G><Circle cx={12} cy={12} r={8.5} /><Path d="M3.5 12h17M12 3.5c2.5 2.5 2.5 15.5 0 17M12 3.5c-2.5 2.5-2.5 15.5 0 17" /></G> };
    case 'moon':
      return { viewBox: '0 0 24 24', el: <Path d="M18 13.5A7.5 7.5 0 019 4a7.5 7.5 0 106.5 12 7.4 7.4 0 002.5-2.5z" /> };
    case 'book':
      return { viewBox: '0 0 24 24', el: <G><Path d="M4 5.5A2 2 0 016 4h6v16H6a2 2 0 01-2-1.5z" /><Path d="M20 5.5A2 2 0 0018 4h-6v16h6a2 2 0 002-1.5z" /></G> };
    case 'academics':
      return paths('book');
    case 'trophy':
      return { viewBox: '0 0 24 24', el: <G><Path d="M7 4h10v5a5 5 0 01-10 0V4z" /><Path d="M7 5H4v2a3 3 0 003 3M17 5h3v2a3 3 0 01-3 3" /><Path d="M9 19h6M12 14v5" /></G> };
    case 'gem':
      return { viewBox: '0 0 24 24', el: <G><Path d="M6 4h12l3 5-9 11L3 9l3-5z" /><Path d="M3 9h18M9 4l3 5 3-5" /></G> };
    case 'wave':
      return { viewBox: '0 0 24 24', el: <G><Path d="M3 14c2-2 4-2 6 0s4 2 6 0 4-2 6 0" /><Path d="M3 18c2-2 4-2 6 0s4 2 6 0 4-2 6 0" /></G> };
    case 'star':
      return { viewBox: '0 0 24 24', el: <Path d="M12 4l2.4 5 5.6.6-4.2 3.8 1.1 5.5L12 16.2 6.9 18.9 8 13.4 3.8 9.6l5.6-.6L12 4z" /> };
    case 'owl':
      return { viewBox: '0 0 24 24', el: <G><Path d="M5 10a7 7 0 1114 0v3a7 7 0 01-14 0v-3z" /><Circle cx={9} cy={11} r={1.6} /><Circle cx={15} cy={11} r={1.6} /><Path d="M12 13.5l-1 2h2l-1-2z" /></G> };
    case 'no-smoke':
    case 'tobacco':
      return { viewBox: '0 0 24 24', el: <G><Path d="M3 16h11a3 3 0 100-6" /><Path d="M3 20h13" /><Line x1={4} y1={4} x2={20} y2={20} /></G> };
    case 'alcohol':
      return { viewBox: '0 0 24 24', el: <G><Path d="M7 3h10l-1 6a4 4 0 01-8 0L7 3z" /><Line x1={12} y1={13} x2={12} y2={19} /><Line x1={8} y1={21} x2={16} y2={21} /></G> };
    case 'vape':
      return { viewBox: '0 0 24 24', el: <G><Rect x={9} y={10} width={6} height={12} rx={2} /><Path d="M11 10V7a1 1 0 012 0v3" /><Path d="M6 4c1.1 0 1.1 1.6 2.2 1.6S9.3 4 10.4 4s1.1 1.6 2.2 1.6S13.7 4 14.8 4s1.1 1.6 2.2 1.6" /></G> };
    case 'screen':
      return { viewBox: '0 0 24 24', el: <G><Rect x={6} y={2.5} width={12} height={19} rx={2.4} /><Line x1={10} y1={19} x2={14} y2={19} /></G> };
    case 'wellbeing':
      return paths('mind');
    case 'mood-low':
      return { viewBox: '0 0 24 24', el: <G><Circle cx={12} cy={12} r={8.5} /><Path d="M8.5 15.5c1-1.2 5.5-1.2 6.5 0" /><Circle cx={9} cy={10} r={0.8} fill="currentColor" /><Circle cx={15} cy={10} r={0.8} fill="currentColor" /></G> };
    case 'mood-meh':
      return { viewBox: '0 0 24 24', el: <G><Circle cx={12} cy={12} r={8.5} /><Line x1={8.5} y1={14.8} x2={15.5} y2={14.8} /><Circle cx={9} cy={10} r={0.8} fill="currentColor" /><Circle cx={15} cy={10} r={0.8} fill="currentColor" /></G> };
    case 'mood-good':
      return { viewBox: '0 0 24 24', el: <G><Circle cx={12} cy={12} r={8.5} /><Path d="M8.5 14c1 1.1 5.5 1.1 6.5 0" /><Circle cx={9} cy={10} r={0.8} fill="currentColor" /><Circle cx={15} cy={10} r={0.8} fill="currentColor" /></G> };
    case 'mood-great':
      return { viewBox: '0 0 24 24', el: <G><Circle cx={12} cy={12} r={8.5} /><Path d="M8 13.5c1.3 2 6.7 2 8 0" /><Circle cx={9} cy={9.7} r={0.9} fill="currentColor" /><Circle cx={15} cy={9.7} r={0.9} fill="currentColor" /></G> };
    case 'starface':
      return { viewBox: '0 0 24 24', el: <G><Circle cx={12} cy={12} r={8.5} /><Path d="M9 15c1 1 5 1 6 0" /><Path d="M8.3 10l1.6-.6-1-1.4M15.7 10l-1.6-.6 1-1.4" /></G> };
    case 'person1':
      return { viewBox: '0 0 24 24', el: <G><Circle cx={12} cy={8} r={3.4} /><Path d="M5 20c0-3.6 3-5.5 7-5.5s7 1.9 7 5.5" /></G> };
    case 'person2':
      return { viewBox: '0 0 24 24', el: <G><Circle cx={12} cy={8} r={3.4} /><Path d="M5 20c0-3.6 3-5.5 7-5.5s7 1.9 7 5.5" /><Path d="M9 6.5h6" /></G> };
    case 'clapper':
      return { viewBox: '0 0 24 24', el: <G><Path d="M3 9l1-3 15 3-1 3z" /><Rect x={3} y={9} width={18} height={10} rx={1.5} /><Line x1={7} y1={7} x2={9} y2={10.5} /><Line x1={12} y1={6.2} x2={14} y2={9.7} /></G> };
    case 'play':
      return { viewBox: '0 0 24 24', el: <Path d="M8 5v14l11-7z" fill="currentColor" /> };
    case 'pause':
      return { viewBox: '0 0 24 24', el: <G><Rect x={6} y={5} width={4} height={14} fill="currentColor" /><Rect x={14} y={5} width={4} height={14} fill="currentColor" /></G> };
    case 'pin':
      return { viewBox: '0 0 24 24', el: <G><Path d="M12 21s-7-6-7-11a7 7 0 0114 0c0 5-7 11-7 11z" /><Circle cx={12} cy={10} r={2.5} /></G> };
    case 'shield':
      return { viewBox: '0 0 24 24', el: <Path d="M12 3l8 4v5c0 4.5-3.2 7.8-8 9-4.8-1.2-8-4.5-8-9V7l8-4z" /> };
    case 'clock-circle':
      return { viewBox: '0 0 24 24', el: <G><Circle cx={12} cy={12} r={8} /><Path d="M12 8v4l3 2" /></G> };
    case 'arrow-up':
      return { viewBox: '0 0 24 24', el: <Path d="M12 3v18M6 9l6-6 6 6" /> };
    case 'check-circle':
      return { viewBox: '0 0 24 24', el: <G><Circle cx={12} cy={12} r={9} /><Path d="M8 12l3 3 5-6" /></G> };
    case 'petal':
      return { viewBox: '0 0 24 24', el: <G><Circle cx={12} cy={12} r={3} /><Path d="M12 3a4 4 0 010 6M12 21a4 4 0 010-6M3 12a4 4 0 016 0M21 12a4 4 0 01-6 0" /></G> };
    case 'search':
      return { viewBox: '0 0 24 24', el: <G><Circle cx={11} cy={11} r={7} /><Path d="M16.5 16.5L21 21" strokeLinecap="round" /></G> };
    case 'headphones':
      return {
        viewBox: '0 0 24 24',
        el: (
          <G>
            <Path d="M4 15v-3a8 8 0 0116 0v3" strokeLinecap="round" />
            <Rect x={2.5} y={14} width={4} height={7} rx={2} />
            <Rect x={17.5} y={14} width={4} height={7} rx={2} />
          </G>
        ),
      };
    case 'paw':
      return {
        viewBox: '0 0 24 24',
        el: (
          <G>
            <Circle cx={7} cy={8.5} r={2} />
            <Circle cx={12.5} cy={6.5} r={2} />
            <Circle cx={17.5} cy={8.5} r={2} />
            <Circle cx={20} cy={13} r={1.8} />
            <Path d="M12.5 12c-3.2 0-6.5 2.2-6.5 5.5 0 2 1.6 3 3.4 3 1.2 0 2-.6 3.1-.6s1.9.6 3.1.6c1.8 0 3.4-1 3.4-3 0-3.3-3.3-5.5-6.5-5.5z" />
          </G>
        ),
      };
    case 'keyboard':
      return {
        viewBox: '0 0 24 24',
        el: (
          <G>
            <Rect x={2.5} y={6} width={19} height={13} rx={2} />
            <Line x1={5.5} y1={9.5} x2={5.5} y2={9.5} strokeLinecap="round" strokeWidth={2.4} />
            <Line x1={9} y1={9.5} x2={9} y2={9.5} strokeLinecap="round" strokeWidth={2.4} />
            <Line x1={12.5} y1={9.5} x2={12.5} y2={9.5} strokeLinecap="round" strokeWidth={2.4} />
            <Line x1={16} y1={9.5} x2={16} y2={9.5} strokeLinecap="round" strokeWidth={2.4} />
            <Line x1={19} y1={9.5} x2={19} y2={9.5} strokeLinecap="round" strokeWidth={2.4} />
            <Line x1={7} y1={13} x2={7} y2={13} strokeLinecap="round" strokeWidth={2.4} />
            <Line x1={10.5} y1={13} x2={14} y2={13} strokeLinecap="round" strokeWidth={2.4} />
            <Line x1={17.5} y1={13} x2={17.5} y2={13} strokeLinecap="round" strokeWidth={2.4} />
            <Line x1={7} y1={16} x2={17.5} y2={16} strokeLinecap="round" strokeWidth={2.4} />
          </G>
        ),
      };
    default:
      return { viewBox: '0 0 24 24', el: null };
  }
}

export function Icon({
  name,
  size = 22,
  color = 'currentColor',
  strokeWidth = 1.8,
  filled = false,
}: {
  name: IconName;
  size?: number;
  color?: string;
  strokeWidth?: number;
  filled?: boolean;
}) {
  const { viewBox, el } = paths(name);
  const isSolid = name === 'play' || name === 'pause';
  return (
    <Svg width={size} height={size} viewBox={viewBox} fill={isSolid ? color : filled ? color : 'none'} color={color}>
      <G stroke={isSolid ? 'none' : color} strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" fill={isSolid ? color : filled ? color : 'none'}>
        {el}
      </G>
    </Svg>
  );
}
