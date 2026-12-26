import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';

/** react-native-qrcode-svg exposes the underlying Svg ref, which can export a PNG as base64. */
export type QrSvgRef = { toDataURL: (cb: (base64: string) => void) => void } | null;

export function qrToBase64(ref: QrSvgRef): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!ref) {
      reject(new Error('QR image is not ready yet.'));
      return;
    }
    ref.toDataURL((data) => resolve(data.replace(/^data:image\/png;base64,/, '')));
  });
}

/**
 * Mobile replacement for the PWA's "Download PNG" button: saves the QR image to the
 * app's private cache, opens the share sheet (save to Files, WhatsApp, email, print shop),
 * then deletes the temporary file.
 */
export async function shareQrPng(base64: string, qrId: string) {
  if (!(await Sharing.isAvailableAsync())) throw new Error('Sharing is not available on this device.');
  const file = new File(Paths.cache, `${qrId.replace(/[^A-Za-z0-9-_]/g, '_')}.png`);
  if (file.exists) file.delete();
  file.create();
  file.write(base64, { encoding: 'base64' });
  try {
    await Sharing.shareAsync(file.uri, { mimeType: 'image/png', dialogTitle: `QR label ${qrId}`, UTI: 'public.png' });
  } finally {
    try {
      file.delete();
    } catch {
      // The OS may still hold the file briefly; it lives in the cache and is cleared automatically.
    }
  }
}
