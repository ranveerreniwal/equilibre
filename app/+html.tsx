// app/+html.tsx — web-only document shell override (Expo Router convention;
// completely ignored by native builds, see build/getRoutesCore.js's own
// exclusion of this exact filename from route matching).
//
// Mirrors expo-router's default Html shell (node_modules/expo-router/build/
// static/html.js) verbatim, but adds one inline script right after the SSR'd
// app content. That content already includes the root `<View nativeID=
// "eq-root-bg">` from app/_layout.tsx, painted with whatever background the
// SERVER guessed (always 'light', since SSR has no access to the browser's
// prefers-color-scheme — see react-native-web's Appearance.getColorScheme()).
// This script corrects that one element's background synchronously, before
// the browser's first paint, independent of how long the JS bundle takes to
// load — same technique as any SSR dark-mode flash fix, just scoped to this
// app's one full-bleed root element instead of a CSS custom-property swap,
// since the palette system here is React-context/inline-style driven, not
// CSS-variable driven. Mirrors lib/ThemeProvider.tsx's own STORAGE_KEY and
// systemIsDark -> midnight logic exactly, so the two can never disagree.
import React from 'react';
import { ScrollViewStyleReset } from 'expo-router/html';

const THEME_SCRIPT = `
(function () {
  try {
    var BG = {
      light: '#FFF6FA',
      dark: '#0F0A0C',
      sunset: '#FFF3E6',
      midnight: '#0A0E1F',
    };
    var saved = localStorage.getItem('eq_theme_mode');
    var hex;
    if (saved === 'light' || saved === 'dark' || saved === 'sunset' || saved === 'midnight') {
      hex = BG[saved];
    } else {
      var prefersDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
      hex = prefersDark ? BG.midnight : BG.light;
    }
    var el = document.getElementById('eq-root-bg');
    if (el) el.style.backgroundColor = hex;
  } catch (e) {}
})();
`;

export default function Root({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        <meta charSet="utf-8" />
        <meta httpEquiv="X-UA-Compatible" content="IE=edge" />
        <meta name="viewport" content="width=device-width, initial-scale=1, shrink-to-fit=no" />
        <ScrollViewStyleReset />
      </head>
      <body>
        {children}
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </body>
    </html>
  );
}
