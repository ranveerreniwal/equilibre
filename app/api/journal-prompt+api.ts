// Logic lives in backend/routes/journal-prompt.ts, shared between Expo
// Router's dev server (this file) and the standalone Vercel function
// (api/journal-prompt.ts) — see backend/routes/journal-prompt.ts's header
// for why neither imports the other directly.
export { GET, OPTIONS } from '../../backend/routes/journal-prompt';
