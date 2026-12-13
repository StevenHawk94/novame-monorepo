import { digest, CryptoDigestAlgorithm } from 'expo-crypto';
import { Directory, File, Paths } from 'expo-file-system';
import { Image } from 'react-native';
import { limitedShopBundle } from './limited-shop-bundles/holiday-2026';

const archiveUrl = /^https:\/\/media\.novameapp\.com\/burrow\/limited-shop\/([a-f0-9]{64})\.webp$/;
const directory = () => new Directory(Paths.cache, 'burrow-limited-shop');
const pending = new Map<string, Promise<string>>();

export function cachedLimitedShopFile(url: string): string | null {
  const hash = archiveUrl.exec(url)?.[1];
  if (!hash) return null;
  const file = new File(directory(), hash + '.webp');
  return file.exists ? file.uri : null;
}

export async function ensureLimitedShopFile(url: string): Promise<string> {
  const hash = archiveUrl.exec(url)?.[1];
  if (!hash) throw new Error('Invalid limited shop asset');
  const previous = pending.get(hash);
  if (previous) return previous;
  const write = async () => {
    const dir = directory();
    dir.create({ intermediates: true, idempotent: true });
    const target = new File(dir, hash + '.webp');
    if (target.exists) return target.uri;
    const partial = new File(dir, hash + '.part');
    try {
      if (partial.exists) partial.delete();
      const module = limitedShopBundle[hash];
      const bundled = typeof module === 'number' ? Image.resolveAssetSource(module)?.uri : null;
      if (bundled?.startsWith('file:') && new File(bundled).exists) {
        new File(bundled).copy(partial);
      } else {
        await File.downloadFileAsync(url, partial);
      }
      const bytes = await partial.bytes();
      const checksum = await digest(CryptoDigestAlgorithm.SHA256, bytes);
      const actual = Array.from(new Uint8Array(checksum), value => value.toString(16).padStart(2, '0')).join('');
      if (actual !== hash) throw new Error('Limited shop asset checksum mismatch');
      partial.move(target);
      return target.uri;
    } finally {
      // move() changes the File object's URI. Remove only the temporary path.
      const leftover = new File(dir, hash + '.part');
      if (leftover.exists) leftover.delete();
    }
  };
  const result = write().finally(() => pending.delete(hash));
  pending.set(hash, result);
  return result;
}
