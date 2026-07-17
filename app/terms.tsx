// ============================================================================
// app/terms.tsx — in-app Terms of Service. Linked from Settings and from
// signup, same reasoning as app/privacy.tsx.
// ============================================================================

import React from 'react';
import { LegalScreen } from '../lib/legal/LegalScreen';
import { TERMS_TEXT } from '../lib/legal/termsText';

export default function TermsScreen() {
  return <LegalScreen title="Terms of Service" content={TERMS_TEXT} />;
}
