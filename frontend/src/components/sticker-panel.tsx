import { Image } from "expo-image";
import { Pressable, ScrollView, View } from "react-native";

import { makeStyles } from "@/src/theme";

const BASE = "https://fonts.gstatic.com/s/e/notoemoji/latest";
// Animated Noto emoji stickers (verified GIFs, family-friendly).
const CODES = [
  "1f600", "1f602", "1f923", "1f60d", "1f970", "1f618", "1f60e", "1f973",
  "1f914", "1f631", "1f62d", "1f621", "1f44d", "1f44f", "1f64f", "1f44b",
  "1f525", "2764_fe0f", "1f389", "1f4af",
];
export const STICKERS = CODES.map((c) => `${BASE}/${c}/512.gif`);
// Light static previews (~3 KB each) in the picker; the animated GIF is what gets sent.
const PREVIEWS = CODES.map((c) => `${BASE}/${c}/emoji.svg`);

export function StickerPanel({ onPick }: { onPick: (url: string) => void }) {
  const styles = useStyles();
  return (
    <View style={styles.panel} testID="sticker-panel">
      <ScrollView contentContainerStyle={styles.grid} keyboardShouldPersistTaps="handled">
        {STICKERS.map((url, i) => (
          <Pressable key={url} accessibilityLabel={`Stiker ${i + 1}`} testID={`sticker-option-${i}`} onPress={() => onPick(url)} style={({ pressed }) => [styles.item, pressed && { transform: [{ scale: 0.9 }] }]}>
            <Image source={{ uri: PREVIEWS[i] }} style={styles.img} contentFit="contain" />
          </Pressable>
        ))}
      </ScrollView>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  panel: { height: 240, borderTopWidth: 1, borderTopColor: c.divider, backgroundColor: c.surface },
  grid: { flexDirection: "row", flexWrap: "wrap", padding: 8 },
  item: { width: "25%", height: 84, alignItems: "center", justifyContent: "center" },
  img: { width: 64, height: 64 },
}));
