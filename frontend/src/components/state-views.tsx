import Ionicons from "@react-native-vector-icons/ionicons";
import { ActivityIndicator, Pressable, Text, View } from "react-native";

import { makeStyles, useTheme } from "@/src/theme";

type IconName = React.ComponentProps<typeof Ionicons>["name"];

export function EmptyState({ icon, title, subtitle, testID }: { icon: IconName; title: string; subtitle?: string; testID?: string }) {
  const styles = useStyles();
  const { colors } = useTheme();
  return (
    <View style={styles.wrap} testID={testID}>
      <View style={styles.iconCircle}>
        <Ionicons name={icon} size={32} color={colors.brandPrimary} />
      </View>
      <Text style={styles.title}>{title}</Text>
      {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
    </View>
  );
}

export function ErrorState({ message, onRetry, testID }: { message: string; onRetry: () => void; testID?: string }) {
  const styles = useStyles();
  const { colors } = useTheme();
  return (
    <View style={styles.wrap} testID={testID}>
      <View style={styles.iconCircle}>
        <Ionicons name="cloud-offline-outline" size={32} color={colors.error} />
      </View>
      <Text style={styles.title}>Gagal memuat</Text>
      <Text style={styles.subtitle}>{message}</Text>
      <Pressable testID="retry-button" onPress={onRetry} style={({ pressed }) => [styles.retry, pressed && { opacity: 0.8 }]}>
        <Text style={styles.retryText}>Coba lagi</Text>
      </Pressable>
    </View>
  );
}

export function LoadingState() {
  const { colors } = useTheme();
  const styles = useStyles();
  return (
    <View style={styles.wrap}>
      <ActivityIndicator color={colors.brandPrimary} />
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  wrap: { alignItems: "center", justifyContent: "center", paddingVertical: 48, paddingHorizontal: 32, gap: 8 },
  iconCircle: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: c.brandTertiary,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 8,
  },
  title: { fontSize: 17, fontWeight: "600", color: c.onSurface, textAlign: "center" },
  subtitle: { fontSize: 14, color: c.muted, textAlign: "center", lineHeight: 20 },
  retry: { marginTop: 12, backgroundColor: c.brandPrimary, paddingHorizontal: 24, height: 44, borderRadius: 999, justifyContent: "center" },
  retryText: { color: c.onBrandPrimary, fontWeight: "600", fontSize: 15 },
}));
