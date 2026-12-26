import { ReactNode } from 'react';
import { StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import AccentBar from './AccentBar';
import { colors, radius } from '@/theme/colors';

// Port of PWA components/ui/Card.jsx (Sarawak_Refactoring): white surface, rounded-2xl,
// soft shadow, slate-200/80 border, optional tri-tone accent bar on top.
export default function Card({
  children,
  style,
  accentBar,
}: {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  accentBar?: boolean;
}) {
  return (
    <View style={[styles.card, style]}>
      {accentBar ? <AccentBar /> : null}
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.white,
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: 'rgba(226,232,240,0.8)',
    overflow: 'hidden',
    shadowColor: colors.slate900,
    shadowOpacity: 0.06,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 2,
  },
});
