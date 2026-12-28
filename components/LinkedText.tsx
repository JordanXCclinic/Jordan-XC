import { useMemo } from 'react';
import { Linking, StyleSheet, Text, type StyleProp, type TextStyle } from 'react-native';
import * as WebBrowser from 'expo-web-browser';
import { splitLinks } from '../lib/links';
import { type Palette } from '../lib/theme';
import { useThemedStyles } from '../lib/appearance';

function open(url: string) {
  WebBrowser.openBrowserAsync(url).catch(() => Linking.openURL(url).catch(() => undefined));
}

/**
 * A message the coach wrote, with any web address in it tappable: pasting a
 * link into an announcement is how one is attached. Everything else is drawn
 * exactly as plain text in `style` would be.
 */
export function LinkedText({ text, style }: { text: string; style?: StyleProp<TextStyle> }) {
  const styles = useThemedStyles(makeStyles);
  const parts = useMemo(() => splitLinks(text), [text]);

  return (
    <Text style={style}>
      {parts.map((part, i) =>
        part.url ? (
          <Text
            key={i}
            accessibilityRole="link"
            accessibilityHint="Opens in the browser"
            onPress={() => open(part.url!)}
            style={styles.link}
          >
            {part.text}
          </Text>
        ) : (
          part.text
        ),
      )}
    </Text>
  );
}

const makeStyles = (c: Palette) =>
  StyleSheet.create({
    link: { color: c.primary, textDecorationLine: 'underline' },
  });
