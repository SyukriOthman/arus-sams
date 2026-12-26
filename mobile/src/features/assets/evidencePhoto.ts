import { File } from 'expo-file-system';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { deleteLocalPhoto } from '@/features/audit/api';
import { MAX_EVIDENCE_BYTES } from './disposal';

const MAX_WIDTH = 1024;
// 0.65 is the PWA's quality. The lower one is only used if the file is still over the bucket limit.
const QUALITIES = [0.65, 0.4];

/** Port of compressImageFile in PWA AssetMasterList.jsx: a JPEG at most 1024 px wide, within the bucket limit. */
export async function compressEvidencePhoto(uri: string): Promise<ArrayBuffer> {
  const context = ImageManipulator.manipulate(uri);
  let image = await context.renderAsync();
  if (image.width > MAX_WIDTH) image = await context.resize({ width: MAX_WIDTH }).renderAsync();

  for (const compress of QUALITIES) {
    const saved = await image.saveAsync({ format: SaveFormat.JPEG, compress });
    try {
      const bytes = await new File(saved.uri).arrayBuffer();
      if (bytes.byteLength <= MAX_EVIDENCE_BYTES) return bytes;
    } finally {
      deleteLocalPhoto(saved.uri);
    }
  }
  throw new Error('The photo is too large, even after shrinking it. Try another photo.');
}
