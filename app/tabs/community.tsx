// ============================================================================
// app/tabs/community.tsx — calm feed with threaded replies + ban state.
// ----------------------------------------------------------------------------
// No likes, no followers, no counts (antisocial-UX mandate). Posts with nested
// replies. If the user is community-banned, the composer is disabled/greyed and
// a red banner explains the suspension at the top — matching the server truth
// (RLS blocks their writes regardless).
// ============================================================================

import React, { useCallback, useState } from 'react';
import { ScrollView, View, StyleSheet, Pressable } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { useTheme } from '../../lib/ThemeProvider';
import { Text, Button, Input } from '../../lib/ui';
import { useFeedback } from '../../lib/useFeedback';
import { useProfile } from '../../lib/useProfile';
import { listFeed, createPost, createReply, PostRow, XP } from '../../lib/actions';

export default function Community() {
  const { palette } = useTheme();
  const { show, Feedback } = useFeedback();
  const { profile, refresh } = useProfile();

  const [feed, setFeed] = useState<PostRow[]>([]);
  const [body, setBody] = useState('');
  const [replyTo, setReplyTo] = useState<string | null>(null);
  const [replyBody, setReplyBody] = useState('');
  const [busy, setBusy] = useState(false);

  const banned = profile?.communityBanned ?? false;

  const load = useCallback(async () => {
    const res = await listFeed();
    if (res.ok) setFeed(res.data);
    refresh();
  }, [refresh]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  async function post() {
    if (!body.trim()) return;
    setBusy(true);
    const res = await createPost(body.trim());
    setBusy(false);
    if (!res.ok) return show(res.error, 'error');
    setBody('');
    show(`+${XP.community_post} XP`, 'success');
    load();
  }

  async function reply(postId: string) {
    if (!replyBody.trim()) return;
    const res = await createReply(postId, replyBody.trim());
    if (!res.ok) return show(res.error, 'error');
    setReplyBody('');
    setReplyTo(null);
    load();
  }

  return (
    <ScrollView style={{ backgroundColor: palette.bg }} contentContainerStyle={styles.wrap}>
      <Feedback />
      <Text variant="title" style={{ marginBottom: 6 }}>Community</Text>
      <Text variant="muted" style={{ marginBottom: 16 }}>
        A quiet space to share. No likes, no scores — just support.
      </Text>

      {/* Ban banner */}
      {banned && (
        <View style={[styles.banBanner, { backgroundColor: palette.danger }]}>
          <Text style={{ color: '#fff', fontWeight: '700' }}>Posting suspended</Text>
          <Text style={{ color: '#fff', fontSize: 12, marginTop: 4 }}>
            {profile?.banReason ?? 'Your account is temporarily restricted from posting in the community.'}
          </Text>
        </View>
      )}

      {/* Composer */}
      <View style={[styles.card, { backgroundColor: palette.surface, borderColor: palette.border, opacity: banned ? 0.6 : 1 }]}>
        <Input
          placeholder={banned ? 'Posting is disabled' : "What's on your heart today?"}
          value={body}
          onChangeText={setBody}
          editable={!banned}
          multiline
          style={{ height: 70, textAlignVertical: 'top' }}
        />
        <Button title="Share" onPress={post} loading={busy} disabled={banned} style={{ marginTop: 8 }} />
      </View>

      {/* Feed */}
      {feed.map((p) => (
        <View key={p.id} style={[styles.card, { backgroundColor: palette.surface, borderColor: palette.border }]}>
          <Text style={{ fontWeight: '700', color: palette.text, fontSize: 13 }}>
            {p.author?.display_name ?? 'Someone'}
          </Text>
          <Text style={{ color: palette.text, marginTop: 4, lineHeight: 20 }}>{p.body}</Text>
          <Text variant="muted" style={{ fontSize: 11, marginTop: 4 }}>
            {new Date(p.created_at).toLocaleDateString()}
          </Text>

          {/* Replies (threaded) */}
          {p.replies && p.replies.length > 0 && (
            <View style={{ marginTop: 10, paddingLeft: 12, borderLeftWidth: 2, borderLeftColor: palette.border }}>
              {p.replies.map((r) => (
                <View key={r.id} style={{ marginBottom: 8 }}>
                  <Text style={{ fontWeight: '600', fontSize: 12, color: palette.text }}>
                    {r.author?.display_name ?? 'Someone'}
                  </Text>
                  <Text style={{ color: palette.text, fontSize: 13 }}>{r.body}</Text>
                </View>
              ))}
            </View>
          )}

          {/* Reply composer */}
          {!banned && (
            replyTo === p.id ? (
              <View style={{ marginTop: 10 }}>
                <Input placeholder="Write a kind reply..." value={replyBody} onChangeText={setReplyBody} />
                <View style={{ flexDirection: 'row', gap: 8, marginTop: 6 }}>
                  <Button title="Reply" onPress={() => reply(p.id)} style={{ flex: 1 }} />
                  <Button title="Cancel" variant="ghost" onPress={() => { setReplyTo(null); setReplyBody(''); }} style={{ flex: 1 }} />
                </View>
              </View>
            ) : (
              <Pressable onPress={() => { setReplyTo(p.id); setReplyBody(''); }} style={{ marginTop: 10 }}>
                <Text style={{ color: palette.accent, fontSize: 13, fontWeight: '600' }}>Reply</Text>
              </Pressable>
            )
          )}
        </View>
      ))}

      {feed.length === 0 && (
        <Text variant="muted" style={{ textAlign: 'center', marginTop: 20 }}>
          No posts yet. Be the first to share something kind.
        </Text>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  wrap: { padding: 20, paddingTop: 60, paddingBottom: 40 },
  card: { borderWidth: 1, borderRadius: 16, padding: 16, marginBottom: 12 },
  banBanner: { borderRadius: 12, padding: 14, marginBottom: 12 },
});
