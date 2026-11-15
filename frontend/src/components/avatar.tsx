import { Image } from "expo-image";
import { Text, View } from "react-native";

import { makeStyles } from "@/src/theme";

export function Avatar({ uri, name, size = 40, testID }: { uri?: string; name?: string; size?: number; testID?: string }) {
  const styles = useStyles();
  const dim = { width: size, height: size, borderRadius: size / 2 };
  if (uri) {
    return <Image testID={testID} source={{ uri }} style={[styles.base, dim]} contentFit="cover" transition={150} />;
  }
  return (
    <View testID={testID} style={[styles.base, styles.fallback, dim]}>
      <Text style={[styles.initial, { fontSize: size * 0.4 }]}>{(name || "?").charAt(0).toUpperCase()}</Text>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  base: { backgroundColor: c.surfaceTertiary },
  fallback: { alignItems: "center", justifyContent: "center", backgroundColor: c.brandTertiary },
  initial: { color: c.onBrandTertiary, fontWeight: "700" },
}));
