import Ionicons from "@react-native-vector-icons/ionicons";
import { useRouter } from "expo-router";
import { Pressable, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { makeStyles, useTheme } from "@/src/theme";

type IconName = React.ComponentProps<typeof Ionicons>["name"];

/** Back button + centred title, with an optional right action. Falls back to `fallback` when there is no history. */
export function ScreenHeader({ title, testID, fallback = "/(tabs)/profile", action }: {
  title: string;
  testID: string;
  fallback?: string;
  action?: { icon: IconName; onPress: () => void; testID: string };
}) {
  const styles = useStyles();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  return (
    <View style={[styles.header, { paddingTop: insets.top + 4 }]}>
      <Pressable testID={`${testID}-back-button`} onPress={() => (router.canGoBack() ? router.back() : router.replace(fallback as any))} style={styles.btn} hitSlop={6}>
        <Ionicons name="chevron-back" size={26} color={colors.onSurface} />
      </Pressable>
      <Text style={styles.title} numberOfLines={1}>{title}</Text>
      {action ? (
        <Pressable testID={action.testID} onPress={action.onPress} style={styles.btn} hitSlop={6}>
          <Ionicons name={action.icon} size={26} color={colors.onSurface} />
        </Pressable>
      ) : (
        <View style={styles.btn} />
      )}
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 8, paddingBottom: 4, backgroundColor: c.surface, borderBottomWidth: 1, borderBottomColor: c.divider },
  btn: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  title: { flex: 1, textAlign: "center", fontSize: 17, fontWeight: "700", color: c.onSurface },
}));
