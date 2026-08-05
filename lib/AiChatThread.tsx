// ============================================================================
// lib/AiChatThread.tsx — shared chat-bubble list for the two multi-turn AI
// features (Conversational Journaling, Relationship Lab), so the visual
// language doesn't drift between them.
// ============================================================================

import React from 'react';
import { View, ActivityIndicator } from 'react-native';
import { useTheme } from './ThemeProvider';
import { Text, Mini } from './ui';

// Deliberately a local type, not imported from backend/lib/ai.ts's
// ChatMessage — this is a client (lib/) file and shouldn't pull in any
// server-only module, even just for a type. Shape is identical by
// convention, not by import.
export interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
}

export function ChatBubble({ message }: { message: ChatMessage }) {
  const { palette } = useTheme();
  const isUser = message.role === 'user';
  return (
    <View style={{ flexDirection: 'row', justifyContent: isUser ? 'flex-end' : 'flex-start', marginBottom: 10 }}>
      <View
        style={{
          maxWidth: '82%',
          backgroundColor: isUser ? palette.accent : palette.surface,
          borderWidth: isUser ? 0 : 1,
          borderColor: palette.border,
          borderRadius: 16,
          borderBottomRightRadius: isUser ? 4 : 16,
          borderBottomLeftRadius: isUser ? 16 : 4,
          paddingVertical: 10,
          paddingHorizontal: 14,
        }}
      >
        <Text style={{ fontSize: 14, lineHeight: 20, color: isUser ? palette.accentInk : palette.text }}>
          {message.content}
        </Text>
      </View>
    </View>
  );
}

export function ChatTypingBubble() {
  const { palette } = useTheme();
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'flex-start', marginBottom: 10 }}>
      <View
        style={{
          backgroundColor: palette.surface, borderWidth: 1, borderColor: palette.border,
          borderRadius: 16, borderBottomLeftRadius: 4, paddingVertical: 12, paddingHorizontal: 16,
        }}
      >
        <ActivityIndicator size="small" color={palette.textMuted} />
      </View>
    </View>
  );
}

export function ChatSourceNote({ source }: { source: 'ai' | 'template' | null }) {
  if (source !== 'template') return null;
  return (
    <Mini style={{ textAlign: 'center', marginBottom: 8 }}>
      Using the offline version right now — still real, just not AI-generated.
    </Mini>
  );
}
