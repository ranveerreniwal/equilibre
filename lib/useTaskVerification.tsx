// ============================================================================
// lib/useTaskVerification.tsx — the task-verification questionnaire modal.
// ----------------------------------------------------------------------------
// Same hook shape as usePrompt/useConfirm: call verify(taskText, subjects,
// onSubmit) to open it, render <TaskVerificationModal/> once near the top of
// the screen. onSubmit receives a ReflectionPayload, or null if the user
// backed out entirely (task stays incomplete) — distinct from "Skip
// questions," which still resolves a (skipped) payload so the task still
// completes and still earns XP. That distinction is the whole point: answering
// is the default path, but nobody gets stuck or penalized for not answering.
//
// Questions come from POST /api/verification-questions (AI-or-template,
// resolved server-side). If that request itself fails (offline, route
// unreachable), this falls back to the same templateQuestionsFor() the
// server uses, computed locally — so the questionnaire never just hangs or
// blocks completion because of a network hiccup.
// ============================================================================

import React, { useCallback, useEffect, useState } from 'react';
import { Modal, View, StyleSheet, KeyboardAvoidingView, Platform } from 'react-native';
import { useTheme } from './ThemeProvider';
import { Text, Button, Input, Pill, Mini } from './ui';
import { CrisisAccess } from './CrisisAccess';
import { apiPost } from './api';
import { useConfirm } from './useConfirm';
import { ensureAiConsent } from './aiConsent';
import { VerificationQuestion, ReflectionPayload, VerificationAnswer, templateQuestionsFor } from '../backend/lib/verificationTemplates';

interface VerifyState {
  taskText: string;
  subjects?: string[];
  onSubmit: (payload: ReflectionPayload | null) => void;
}

export function useTaskVerification() {
  const { confirm, Confirm } = useConfirm();
  const [state, setState] = useState<VerifyState | null>(null);
  const [questions, setQuestions] = useState<VerificationQuestion[] | null>(null); // null = still loading
  const [source, setSource] = useState<'ai' | 'template'>('template');
  const [selected, setSelected] = useState<Record<number, string>>({});      // question index -> chosen option (chips/emoji)
  const [otherText, setOtherText] = useState<Record<number, string>>({});    // question index -> typed "Other" text
  const [freeText, setFreeText] = useState<Record<number, string>>({});      // question index -> typed text (type 'text')

  const verify = useCallback((taskText: string, subjects: string[] | undefined, onSubmit: (payload: ReflectionPayload | null) => void) => {
    setState({ taskText, subjects, onSubmit });
    setQuestions(null);
    setSource('template');
    setSelected({});
    setOtherText({});
    setFreeText({});
  }, []);

  useEffect(() => {
    if (!state) return;
    let cancelled = false;
    (async () => {
      // 0055: task text is user-written content sent to Anthropic just like
      // journal entries and weekly summaries — this route previously had no
      // consent ask at all. Same "decided once, remembered" gate as
      // journal.tsx/mind.tsx; the route itself checks the server-recorded
      // choice this triggers, so nothing needs to be threaded into the
      // request below.
      await ensureAiConsent(confirm);
      if (cancelled) return;
      const res = await apiPost<{ questions: VerificationQuestion[]; source: 'ai' | 'template' }>(
        '/api/verification-questions',
        { taskText: state.taskText, subjects: state.subjects },
      );
      if (cancelled) return;
      if (res?.questions?.length) {
        setQuestions(res.questions);
        setSource(res.source);
      } else {
        // The request itself failed (offline, route unreachable) — same
        // fallback logic, computed locally instead of on the server.
        setQuestions(templateQuestionsFor(state.taskText, { subjects: state.subjects }));
        setSource('template');
      }
    })();
    return () => { cancelled = true; };
  }, [state]);

  const close = useCallback(() => setState(null), []);

  const cancel = useCallback(() => {
    state?.onSubmit(null);
    close();
  }, [state, close]);

  const skip = useCallback(() => {
    state?.onSubmit({ version: 1, source: 'skipped', skipped: true, answers: [] });
    close();
  }, [state, close]);

  const submit = useCallback(() => {
    if (!state || !questions) return;
    const answers: VerificationAnswer[] = questions.map((q, i) => {
      if (q.type === 'text') {
        return { question: q.question, type: q.type, answer: (freeText[i] ?? '').trim() };
      }
      const picked = selected[i] ?? '';
      const answer = picked.toLowerCase() === 'other' ? (otherText[i]?.trim() || picked) : picked;
      return { question: q.question, type: q.type, answer };
    });
    state.onSubmit({ version: 1, source, skipped: false, answers });
    close();
  }, [state, questions, selected, otherText, freeText, source, close]);

  // Every non-'text' question needs a real answer before submitting is
  // allowed — 'text' questions never block it, per the "at most one
  // optional short text field" rule.
  const canSubmit = !!questions && questions.every((q, i) => q.type === 'text' || !!selected[i]);

  const TaskVerificationModal = useCallback(() => {
    const { palette } = useTheme();
    if (!state) return null;
    return (
      <Modal transparent visible animationType="fade" onRequestClose={cancel}>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.overlay}>
          <View style={[styles.card, { backgroundColor: palette.surface, borderColor: palette.border }]}>
            <Text style={{ fontWeight: '700', fontSize: 16.5, color: palette.text }}>Nice work</Text>
            <Mini style={{ marginTop: 4, marginBottom: 14 }}>A couple quick questions to lock it in.</Mini>

            {!questions ? (
              <Text variant="muted" style={{ fontSize: 13.5, paddingVertical: 10 }}>Preparing your questions…</Text>
            ) : (
              questions.map((q, i) => (
                <View key={i} style={{ marginBottom: 14 }}>
                  <Text style={{ fontSize: 13.5, fontWeight: '600', color: palette.text, marginBottom: 8 }}>
                    {q.question}{q.type === 'text' ? ' (optional)' : ''}
                  </Text>
                  {q.type === 'text' ? (
                    <Input
                      value={freeText[i] ?? ''}
                      onChangeText={(t) => setFreeText((prev) => ({ ...prev, [i]: t }))}
                      placeholder="Optional"
                    />
                  ) : (
                    <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
                      {(q.options ?? []).map((o) => (
                        <Pill key={o} label={o} active={selected[i] === o} onPress={() => setSelected((prev) => ({ ...prev, [i]: o }))} />
                      ))}
                    </View>
                  )}
                  {q.type === 'chips' && selected[i]?.toLowerCase() === 'other' && (
                    <Input
                      autoFocus
                      value={otherText[i] ?? ''}
                      onChangeText={(t) => setOtherText((prev) => ({ ...prev, [i]: t }))}
                      placeholder="What was it?"
                      style={{ marginTop: 8 }}
                    />
                  )}
                </View>
              ))
            )}

            <View style={styles.row}>
              <Button title="Not now" variant="ghost" fullWidth={false} onPress={cancel} style={{ flex: 1 }} />
              <Button title="Mark done" fullWidth={false} onPress={submit} disabled={!canSubmit} style={{ flex: 1 }} />
            </View>
            <Button title="Skip these questions" variant="ghost" size="sm" onPress={skip} style={{ marginTop: 4 }} />
          </View>
        </KeyboardAvoidingView>
        <CrisisAccess />
        <Confirm />
      </Modal>
    );
  }, [state, questions, selected, otherText, freeText, canSubmit, cancel, submit, skip, Confirm]);

  return { verify, TaskVerificationModal };
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(26,14,20,0.55)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  card: {
    width: '100%',
    maxWidth: 360,
    borderRadius: 20,
    borderWidth: 1,
    padding: 20,
    maxHeight: '85%',
  },
  row: { flexDirection: 'row', gap: 10, marginTop: 6 },
});
