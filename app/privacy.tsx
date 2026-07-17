// ============================================================================
// app/privacy.tsx — in-app Privacy Policy. Linked from Settings and from
// signup (see app/settings.tsx and lib/legal's consent checkbox usage).
// Required by Apple Guideline 5.1.1 — a privacy policy in App Store metadata
// alone isn't enough, it must also be reachable inside the app itself.
// ============================================================================

import React from 'react';
import { LegalScreen } from '../lib/legal/LegalScreen';
import { PRIVACY_TEXT } from '../lib/legal/privacyText';

export default function PrivacyScreen() {
  return <LegalScreen title="Privacy Policy" content={PRIVACY_TEXT} />;
}
