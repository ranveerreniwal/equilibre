// ============================================================================
// lib/legal/LegalScreen.tsx — renders a legal document (Privacy Policy,
// Terms) from a plain markdown-ish string.
// ----------------------------------------------------------------------------
// A tiny hand-rolled renderer, not a markdown library — there's no markdown
// dependency in this project, and these two documents only ever use a fixed,
// small set of constructs (#/##  headers, **bold**, [text](url) links, "- "
// bullets, a single _italic_ line for the "last updated" date). Handles
// exactly that, nothing more general.
// ============================================================================

import React from 'react';
import { ScrollView, View, Linking, StyleSheet } from 'react-native';
import { useRouter } from 'expo-router';
import { useTheme } from '../ThemeProvider';
import { Text, BackButton } from '../ui';
import { typography } from '../theme';
import { ScreenEnter } from '../ScreenEnter';

const INLINE_RE = /(\*\*(.+?)\*\*)|(\[(.+?)\]\((.+?)\))/g;

function renderInline(line: string, keyPrefix: string, textColor: string, linkColor: string): React.ReactNode[] {
  const parts: React.ReactNode[] = [];
  let lastIndex = 0;
  let i = 0;
  let match: RegExpExecArray | null;
  INLINE_RE.lastIndex = 0;
  while ((match = INLINE_RE.exec(line))) {
    if (match.index > lastIndex) parts.push(line.slice(lastIndex, match.index));
    if (match[1]) {
      parts.push(<Text key={`${keyPrefix}-${i++}`} style={{ fontWeight: '700', color: textColor }}>{match[2]}</Text>);
    } else if (match[3]) {
      const url = match[5];
      parts.push(
        <Text
          key={`${keyPrefix}-${i++}`}
          style={{ color: linkColor, textDecorationLine: 'underline' }}
          onPress={() => Linking.openURL(url)}
        >
          {match[4]}
        </Text>,
      );
    }
    lastIndex = INLINE_RE.lastIndex;
  }
  if (lastIndex < line.length) parts.push(line.slice(lastIndex));
  return parts;
}

// A whole-paragraph placeholder still waiting on a real legal/business
// decision — e.g. "[Fill in — depends on where your company is based...]".
// Distinguished from inline bracketed asides (there are none currently) by
// being the ENTIRE trimmed line, so real bracketed text mid-sentence (if any
// gets added later) doesn't get mis-flagged.
function isPlaceholderLine(line: string): boolean {
  const t = line.trim();
  return t.startsWith('[') && t.endsWith(']');
}

export function LegalScreen({ title, content }: { title: string; content: string }) {
  const { palette } = useTheme();
  const router = useRouter();
  const lines = content.trim().split('\n');
  const isDraft = /\(DRAFT\)/i.test(lines[0] ?? '');

  return (
    <ScreenEnter style={{ backgroundColor: palette.bg }}>
    <ScrollView style={{ backgroundColor: palette.bg }} contentContainerStyle={styles.wrap}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 20 }}>
        <BackButton onPress={() => router.back()} />
        <Text style={{ fontFamily: typography.serifMedium, fontSize: 24, color: palette.text }}>{title}</Text>
      </View>

      {isDraft && (
        <View style={{ backgroundColor: palette.surfaceAlt, borderColor: palette.danger, borderWidth: 1, borderRadius: 14, padding: 14, marginBottom: 18 }}>
          <Text style={{ fontWeight: '700', fontSize: 13.5, color: palette.danger }}>
            Not finalized — beta only
          </Text>
          <Text style={{ fontSize: 12.5, lineHeight: 18, color: palette.text, marginTop: 4 }}>
            This document has not been reviewed by a lawyer. Sections highlighted below still need a real
            decision before this app is used outside of beta testing.
          </Text>
        </View>
      )}

      {lines.map((line, idx) => {
        const key = `l${idx}`;
        if (line.startsWith('# ')) return null; // the screen's own header already covers the H1
        if (line.startsWith('## ')) {
          return (
            <Text key={key} style={{ fontFamily: typography.serifMedium, fontSize: 17, color: palette.text, marginTop: 22, marginBottom: 8 }}>
              {line.slice(3)}
            </Text>
          );
        }
        if (line.startsWith('- ')) {
          return (
            <View key={key} style={{ flexDirection: 'row', marginBottom: 6, paddingLeft: 2 }}>
              <Text style={{ color: palette.textMuted, marginRight: 8 }}>•</Text>
              <Text style={{ flex: 1, fontSize: 13.5, lineHeight: 20, color: palette.text }}>
                {renderInline(line.slice(2), key, palette.text, palette.accent)}
              </Text>
            </View>
          );
        }
        if (/^_.+_$/.test(line.trim())) {
          return (
            <Text key={key} variant="muted" style={{ fontSize: 12, marginBottom: 10 }}>
              {line.trim().slice(1, -1)}
            </Text>
          );
        }
        if (line.trim() === '') return null;
        if (isPlaceholderLine(line)) {
          return (
            <View key={key} style={{ backgroundColor: palette.surfaceAlt, borderRadius: 10, padding: 10, marginBottom: 12 }}>
              <Text style={{ fontSize: 13, lineHeight: 19, color: palette.danger, fontStyle: 'italic' }}>
                ⚠ {line.trim().slice(1, -1)}
              </Text>
            </View>
          );
        }
        return (
          <Text key={key} style={{ fontSize: 13.5, lineHeight: 21, color: palette.text, marginBottom: 12 }}>
            {renderInline(line, key, palette.text, palette.accent)}
          </Text>
        );
      })}
    </ScrollView>
    </ScreenEnter>
  );
}

const styles = StyleSheet.create({
  wrap: { padding: 20, paddingTop: 60, paddingBottom: 60 },
});
