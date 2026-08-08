// ============================================================================
// lib/ErrorBoundary.tsx — catches render-time errors that would otherwise
// take the whole app down to a blank/red screen with zero recovery.
// ----------------------------------------------------------------------------
// Deliberately uses fixed `colors`/`typography` constants (lib/theme.ts)
// rather than useTheme()'s dynamic palette — a component whose entire job is
// to stay up when something else has broken shouldn't itself depend on
// context providers that might be implicated in that break. Class component
// because componentDidCatch has no hook equivalent.
//
// Logs to console today; wire a real crash reporter's capture call in
// componentDidCatch (see the TODO below) once one is added — every render
// crash in the app funnels through this single point already, so that's the
// one place a future crash-reporting integration needs to touch.
// ============================================================================

import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { Button } from './ui';
import { colors, typography } from './theme';

interface Props { children: React.ReactNode }
interface State { error: Error | null }

export class ErrorBoundary extends React.Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    // TODO: forward to a crash reporter (Sentry/Bugsnag) once one is wired
    // up — this is the single choke point every render crash passes through.
    console.error('[ErrorBoundary] caught a render error', error, info.componentStack);
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <View style={[styles.wrap, { backgroundColor: colors.cream }]}>
        <Text style={{ fontSize: 40, marginBottom: 12 }}>😔</Text>
        <Text style={{ fontFamily: typography.serifSemiBold, fontSize: 22, color: colors.ink, textAlign: 'center', marginBottom: 8 }}>
          Something went wrong
        </Text>
        <Text style={{ fontSize: 14, color: colors.mauve, textAlign: 'center', lineHeight: 20, marginBottom: 24 }}>
          Nothing you did caused this — restarting the screen usually fixes it.
        </Text>
        <Button title="Try again" onPress={() => this.setState({ error: null })} style={{ width: 200 }} fullWidth={false} />
      </View>
    );
  }
}

const styles = StyleSheet.create({
  wrap: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 32 },
});
