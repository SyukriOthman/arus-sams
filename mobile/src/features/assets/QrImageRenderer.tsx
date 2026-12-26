import { useEffect, useRef } from 'react';
import { View } from 'react-native';
import QRCode from 'react-native-qrcode-svg';
import { qrToBase64, type QrSvgRef } from './qrImage';

/**
 * Renders a QR code off-screen and returns it as a base64 PNG.
 * Used by "Generate QR" because the browser canvas the PWA relied on (qrcode.toDataURL)
 * does not exist in React Native.
 */
export default function QrImageRenderer({
  value,
  onReady,
  onError,
}: {
  value: string;
  onReady: (base64: string) => void;
  onError: (e: Error) => void;
}) {
  const ref = useRef<QrSvgRef>(null);

  useEffect(() => {
    const t = setTimeout(() => {
      qrToBase64(ref.current).then(onReady).catch(onError);
    }, 150);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);

  return (
    <View style={{ position: 'absolute', left: -1000, top: -1000, opacity: 0 }} pointerEvents="none">
      <QRCode
        value={value}
        size={400}
        quietZone={16}
        color="#000000"
        backgroundColor="#ffffff"
        getRef={(c) => {
          ref.current = c;
        }}
      />
    </View>
  );
}
