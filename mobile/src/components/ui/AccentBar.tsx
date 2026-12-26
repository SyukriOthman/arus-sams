import { StyleProp, ViewStyle } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { accentGradient } from '@/theme/colors';

// Port of the PWA .glass-accent-bar (index.css): 4px teal → emerald → cyan strip.
export default function AccentBar({ style }: { style?: StyleProp<ViewStyle> }) {
  return (
    <LinearGradient
      colors={accentGradient}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 0 }}
      style={[{ height: 4, width: '100%' }, style]}
    />
  );
}
