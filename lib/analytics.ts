// ============================================================================
// lib/analytics.ts — funnel-only product analytics via a self-hosted PostHog
// instance you control.
// ----------------------------------------------------------------------------
// EXPO_PUBLIC_POSTHOG_HOST / EXPO_PUBLIC_POSTHOG_KEY point at YOUR OWN
// PostHog deployment (self-hosted, not PostHog Cloud), so this app's
// substance-use/mood/journal-adjacent usage data never leaves infrastructure
// you control. Same "safely no-ops when not configured" pattern as
// backend/lib/ai.ts's missing GROQ_API_KEY — analytics is additive, never
// something a screen depends on to function, and never blocks or throws if
// the network call fails.
//
// Scope, deliberately conservative for an app that can have minor users
// (explicit product decision, not a default): events are funnel MILESTONES
// (signup, onboarding steps, first check-in, notification opt-in, egg
// hatched, etc.), optionally tagged with which focus area(s) they relate to
// (tobacco/alcohol/vaping/mind/study/screen) — NEVER raw content: no mood
// scores, no journal/post/reflection text, no relapse counts, no dates or
// locations. Autocapture and session replay are both explicitly off —
// only the named track() calls below ever send anything, so visiting a
// sensitive screen (Support, a specific tracker) is never itself logged as
// data just by rendering. People are identified by their Supabase user id
// (already an opaque UUID) — never email or display name.
// ============================================================================

import PostHog from 'posthog-react-native';

const HOST = process.env.EXPO_PUBLIC_POSTHOG_HOST;
const KEY = process.env.EXPO_PUBLIC_POSTHOG_KEY;

// Raw client, not wrapped in <PostHogProvider>/navigation autocapture — no
// screen-view or touch autocapture ever fires; captureNativeAppLifecycleEvents
// already defaults to false. The only things ever sent are the explicit
// track() calls below.
const client: PostHog | null = HOST && KEY ? new PostHog(KEY, { host: HOST }) : null;

export type FocusAreaTag = 'tobacco' | 'alcohol' | 'vaping' | 'mind' | 'study' | 'screen';

// Supabase's own user id — opaque, already how every other table in this
// schema references the person. Never their email or display_name.
export function identifyUser(userId: string): void {
  client?.identify(userId);
}

export function resetAnalyticsIdentity(): void {
  client?.reset();
}

interface EventProps {
  focusArea?: FocusAreaTag;
  focusAreas?: FocusAreaTag[];
  step?: number;
  granted?: boolean;
  source?: string;
  worldKey?: string;
}

// The one, explicit event vocabulary for this app — add new named events
// here (not ad hoc client.capture() calls from screens) so this file stays
// the single place that documents everything this app ever sends.
export type AnalyticsEvent =
  | 'signup_completed'
  | 'onboarding_step_viewed'
  | 'onboarding_completed'
  | 'notification_permission_result'
  | 'checkin_completed'
  | 'mood_logged'
  | 'challenge_completed'
  | 'starter_egg_granted'
  | 'egg_hatched'
  | 'pet_fed'
  | 'world_unlocked'
  | 'community_post_created'
  | 'badge_earned';

export function track(event: AnalyticsEvent, properties?: EventProps): void {
  try {
    // PostHog's capture() now types its properties argument against a
    // recursive JSON type rather than a plain object — our EventProps above
    // is already a fixed, documented vocabulary of primitive fields, so this
    // is a type-shape formality, not a real runtime concern.
    client?.capture(event, properties as Record<string, string | number | boolean | null> | undefined);
  } catch {
    // Best-effort, always — a broken analytics call must never affect the
    // feature the user is actually using.
  }
}
