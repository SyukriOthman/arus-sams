import { createContext, useContext } from 'react';
import { StyleSheet, Text as RNText, type TextProps, type TextStyle } from 'react-native';
import { fontFamily, type FontKind } from '@/theme/typography';

type Props = TextProps & {
  /** Force the heading (Sora) or body (DM Sans) font. Default: headings are text >= 18pt and bold. */
  font?: FontKind;
};

type Parent = { kind: FontKind; weight: TextStyle['fontWeight']; italic: boolean } | null;
const ParentFont = createContext<Parent>(null);

// App-wide Text. Applies the PWA's fonts (index.css): DM Sans for body text and Sora for
// headings (h1/h2/h3 and .font-display). The weight in the style picks the font file.
// Nested Text inherits the parent's font unless it sets its own weight or style.
// React 19: `ref` arrives as a normal prop and is passed straight through.
export default function Text({ style, font, ...props }: Props) {
  const parent = useContext(ParentFont);
  const flat = (StyleSheet.flatten(style) ?? {}) as TextStyle;
  if (flat.fontFamily) {
    return <RNText style={style} {...props} />;
  }

  const weight = flat.fontWeight ?? parent?.weight ?? '400';
  const italic = flat.fontStyle ? flat.fontStyle === 'italic' : !!parent?.italic;
  const numericWeight = weight === 'bold' ? 700 : parseInt(String(weight), 10) || 400;
  const kind: FontKind =
    font ?? parent?.kind ?? ((flat.fontSize ?? 14) >= 18 && numericWeight >= 700 ? 'display' : 'sans');

  return (
    <ParentFont.Provider value={{ kind, weight, italic }}>
      <RNText style={[style, { fontFamily: fontFamily(weight, kind, italic), fontWeight: undefined }]} {...props} />
    </ParentFont.Provider>
  );
}
