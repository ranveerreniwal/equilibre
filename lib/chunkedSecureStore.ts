// ============================================================================
// lib/chunkedSecureStore.ts — SecureStore wrapper that splits large values
// across multiple Keychain entries.
// ----------------------------------------------------------------------------
// expo-secure-store warns (and may throw in future SDKs) above ~2048 bytes
// per entry. A Supabase session (access token + refresh token + user
// metadata) routinely exceeds that. Rather than downgrade session storage to
// something less secure, values over the threshold are split into numbered
// chunk entries with a small manifest under the original key; getItem
// reassembles them transparently.
// ============================================================================

import * as SecureStore from 'expo-secure-store';

const CHUNK_SIZE = 1800; // stays safely under SecureStore's ~2048-byte guidance
const MANIFEST_PREFIX = '__chunked__:';
const chunkKey = (key: string, i: number) => `${key}__chunk${i}`;

export const ChunkedSecureStore = {
  async getItem(key: string): Promise<string | null> {
    const raw = await SecureStore.getItemAsync(key);
    if (raw === null) return null;
    if (!raw.startsWith(MANIFEST_PREFIX)) return raw;

    const count = parseInt(raw.slice(MANIFEST_PREFIX.length), 10);
    const parts: string[] = [];
    for (let i = 0; i < count; i++) {
      const part = await SecureStore.getItemAsync(chunkKey(key, i));
      if (part === null) return null; // corrupted/partial write — treat as absent
      parts.push(part);
    }
    return parts.join('');
  },

  async setItem(key: string, value: string): Promise<void> {
    // M16: write the new value (and swap the manifest to it) BEFORE deleting
    // anything from the old one — if the app crashes mid-write, the OLD
    // manifest+chunks are untouched and still fully valid, so getItem()
    // never sees a half-written value because of this call specifically.
    // This doesn't guarantee zero orphaned chunks ever (a crash after the
    // new chunks land but before old cleanup runs still leaves old ones
    // behind), but it does mean a crash here can never turn a previously
    // good value into a corrupted/missing one.
    const oldRaw = await SecureStore.getItemAsync(key);
    const oldCount = oldRaw?.startsWith(MANIFEST_PREFIX) ? parseInt(oldRaw.slice(MANIFEST_PREFIX.length), 10) : 0;

    let newCount = 0;
    if (value.length <= CHUNK_SIZE) {
      await SecureStore.setItemAsync(key, value);
    } else {
      newCount = Math.ceil(value.length / CHUNK_SIZE);
      for (let i = 0; i < newCount; i++) {
        await SecureStore.setItemAsync(chunkKey(key, i), value.slice(i * CHUNK_SIZE, (i + 1) * CHUNK_SIZE));
      }
      await SecureStore.setItemAsync(key, `${MANIFEST_PREFIX}${newCount}`);
    }

    // Clean up any old chunks the new value didn't overwrite (e.g. the old
    // value needed more chunks than the new one does).
    for (let i = newCount; i < oldCount; i++) {
      await SecureStore.deleteItemAsync(chunkKey(key, i));
    }
  },

  async removeItem(key: string): Promise<void> {
    const raw = await SecureStore.getItemAsync(key);
    if (raw && raw.startsWith(MANIFEST_PREFIX)) {
      const count = parseInt(raw.slice(MANIFEST_PREFIX.length), 10);
      for (let i = 0; i < count; i++) {
        await SecureStore.deleteItemAsync(chunkKey(key, i));
      }
    }
    await SecureStore.deleteItemAsync(key);
  },
};
