import { ReactNode, useEffect, useRef } from 'react';
import { Animated, StyleProp, ViewStyle } from 'react-native';

// Tailwind animate-pulse / animate-ping equivalent: fades the children in and out forever.
export default function PulsingView({ children, style, min = 0.4 }: { children?: ReactNode; style?: StyleProp<ViewStyle>; min?: number }) {
  const opacity = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(opacity, { toValue: min, duration: 1000, useNativeDriver: true }),
        Animated.timing(opacity, { toValue: 1, duration: 1000, useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [opacity, min]);
  return <Animated.View style={[style, { opacity }]}>{children}</Animated.View>;
}
