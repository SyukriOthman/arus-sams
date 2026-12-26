import * as SecureStore from 'expo-secure-store';

// Supabase stores its session as one JSON string, which can be larger than
// SecureStore is designed to hold in a single entry. This adapter splits the
// value into chunks so the whole session stays in the iOS Keychain / Android
// Keystore (report MNFR16: session tokens in SecureStore, not plain storage).

const CHUNK_SIZE = 1800;

// SecureStore keys may only contain letters, numbers, ".", "-" and "_".
const safeKey = (key: string) => key.replace(/[^A-Za-z0-9._-]/g, '_');
const countKey = (key: string) => `${safeKey(key)}__count`;
const chunkKey = (key: string, i: number) => `${safeKey(key)}__${i}`;

async function removeChunks(key: string) {
  const countStr = await SecureStore.getItemAsync(countKey(key));
  const count = countStr ? parseInt(countStr, 10) : 0;
  for (let i = 0; i < count; i++) {
    await SecureStore.deleteItemAsync(chunkKey(key, i));
  }
  await SecureStore.deleteItemAsync(countKey(key));
}

export const secureStorage = {
  async getItem(key: string): Promise<string | null> {
    const countStr = await SecureStore.getItemAsync(countKey(key));
    if (!countStr) return null;
    const count = parseInt(countStr, 10);
    let value = '';
    for (let i = 0; i < count; i++) {
      const part = await SecureStore.getItemAsync(chunkKey(key, i));
      if (part == null) return null;
      value += part;
    }
    return value;
  },

  async setItem(key: string, value: string): Promise<void> {
    await removeChunks(key);
    const count = Math.ceil(value.length / CHUNK_SIZE) || 1;
    for (let i = 0; i < count; i++) {
      await SecureStore.setItemAsync(
        chunkKey(key, i),
        value.slice(i * CHUNK_SIZE, (i + 1) * CHUNK_SIZE),
      );
    }
    await SecureStore.setItemAsync(countKey(key), String(count));
  },

  async removeItem(key: string): Promise<void> {
    await removeChunks(key);
  },
};
