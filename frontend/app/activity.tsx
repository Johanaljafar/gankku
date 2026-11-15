import Ionicons from "@react-native-vector-icons/ionicons";
import { useQuery } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { FlatList, Pressable, RefreshControl, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { api, Notification } from "@/src/api";
import { Avatar } from "@/src/components/avatar";
import { EmptyState, ErrorState, LoadingState } from "@/src/components/state-views";
import { makeStyles, useTheme } from "@/src/theme";
import { timeAgo } from "@/src/time";

export default function Notifications() {
  const styles = useStyles();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const q = useQuery({ queryKey: ["notifications"], queryFn: () => api<{ notifications: Notification[] }>("/notifications") });

  const open = (n: Notification) => {
    if (n.post_id) router.push(`/post/${n.post_id}`);
    else if (n.notifier.id) router.push(`/user/${n.notifier.id}`);
  };

  return (
    <View style={styles.root} testID="notifications-screen">
      <View style={[styles.header, { paddingTop: insets.top + 4 }]}>
        <Pressable testID="activity-back-button" onPress={() => (router.canGoBack() ? router.back() : router.replace("/(tabs)"))} style={styles.back} hitSlop={6}>
          <Ionicons name="chevron-back" size={26} color={colors.onSurface} />
        </Pressable>
        <Text style={styles.title}>Aktivitas</Text>
      </View>
      {q.isLoading ? (
        <LoadingState />
      ) : q.isError ? (
        <ErrorState testID="notifications-error" message={(q.error as Error).message} onRetry={() => q.refetch()} />
      ) : (
        <FlatList
          testID="notifications-list"
          data={q.data?.notifications ?? []}
          keyExtractor={(n) => n.id}
          contentContainerStyle={{ paddingBottom: insets.bottom + 24 }}
          refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => { q.refetch(); }} tintColor={colors.brandPrimary} />}
          renderItem={({ item }) => (
            <Pressable
              testID={`notification-item-${item.id}`}
              onPress={() => open(item)}
              style={({ pressed }) => [styles.row, !item.seen && styles.unread, pressed && { opacity: 0.7 }]}
            >
              <Avatar uri={item.notifier.avatar} name={item.notifier.name} size={44} />
              <View style={styles.body}>
                <Text style={styles.text} numberOfLines={3}>
                  <Text style={styles.bold}>{item.notifier.name}</Text> {item.text}
                </Text>
                <Text style={styles.time}>{timeAgo(item.time)}</Text>
              </View>
            </Pressable>
          )}
          ListEmptyComponent={<EmptyState testID="notifications-empty" icon="notifications-outline" title="Belum ada notifikasi" subtitle="Interaksi teman akan muncul di sini." />}
        />
      )}
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  root: { flex: 1, backgroundColor: c.surface },
  header: { flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 8, paddingBottom: 8, borderBottomWidth: 1, borderBottomColor: c.divider, backgroundColor: c.surface },
  back: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  title: { fontSize: 22, fontWeight: "800", color: c.onSurface, letterSpacing: -0.3 },
  row: { flexDirection: "row", gap: 12, paddingHorizontal: 16, paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: c.divider, alignItems: "center" },
  unread: { backgroundColor: c.brandTertiary },
  body: { flex: 1 },
  text: { fontSize: 14, color: c.onSurface, lineHeight: 20 },
  bold: { fontWeight: "700" },
  time: { fontSize: 12, color: c.muted, marginTop: 4 },
}));
