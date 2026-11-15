import Ionicons from "@react-native-vector-icons/ionicons";
import { useQuery } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { FlatList, Pressable, RefreshControl, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { api, Chat } from "@/src/api";
import { Avatar } from "@/src/components/avatar";
import { EmptyState, ErrorState, LoadingState } from "@/src/components/state-views";
import { makeStyles, useTheme } from "@/src/theme";
import { timeAgo } from "@/src/time";

export default function Chats() {
  const styles = useStyles();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const q = useQuery({
    queryKey: ["chats"],
    queryFn: () => api<{ chats: Chat[] }>("/chats"),
    refetchInterval: 10000,
  });

  return (
    <View style={styles.root} testID="chats-screen">
      <View style={[styles.header, { paddingTop: insets.top + 4 }]}>
        <Pressable testID="chats-back-button" onPress={() => (router.canGoBack() ? router.back() : router.replace("/(tabs)"))} style={styles.back} hitSlop={6}>
          <Ionicons name="chevron-back" size={26} color={colors.onSurface} />
        </Pressable>
        <Text style={styles.title}>Pesan</Text>
      </View>
      {q.isLoading ? (
        <LoadingState />
      ) : q.isError ? (
        <ErrorState testID="chats-error" message={(q.error as Error).message} onRetry={() => q.refetch()} />
      ) : (
        <FlatList
          testID="chats-list"
          data={q.data?.chats ?? []}
          keyExtractor={(c) => c.user.id}
          contentContainerStyle={{ paddingBottom: insets.bottom + 24 }}
          refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => { q.refetch(); }} tintColor={colors.brandPrimary} />}
          renderItem={({ item }) => {
            const last = item.last_message;
            const preview = last ? (last.text || (last.sticker ? "Stiker" : last.audio ? "Pesan suara" : last.media ? "Foto" : last.has_attachment ? "Lampiran" : "")) : "";
            return (
              <Pressable
                testID={`chat-item-${item.user.id}`}
                onPress={() => router.push({ pathname: "/chat/[id]", params: { id: item.user.id, name: item.user.name, avatar: item.user.avatar } })}
                style={({ pressed }) => [styles.row, pressed && { opacity: 0.7 }]}
              >
                <View>
                  <Avatar uri={item.user.avatar} name={item.user.name} size={52} />
                  {item.online && <View style={styles.dot} />}
                </View>
                <View style={styles.body}>
                  <View style={styles.topLine}>
                    <Text style={styles.name} numberOfLines={1}>{item.user.name}</Text>
                    <Text style={styles.time}>{timeAgo(item.time)}</Text>
                  </View>
                  <View style={styles.topLine}>
                    <Text style={[styles.preview, item.unread > 0 && styles.previewUnread]} numberOfLines={1}>
                      {last?.from_me ? "Anda: " : ""}{preview}
                    </Text>
                    {item.unread > 0 && (
                      <View style={styles.badge} testID={`chat-unread-${item.user.id}`}>
                        <Text style={styles.badgeText}>{item.unread}</Text>
                      </View>
                    )}
                  </View>
                </View>
              </Pressable>
            );
          }}
          ListEmptyComponent={
            <EmptyState testID="chats-empty" icon="chatbubbles-outline" title="Belum ada percakapan" subtitle="Buka profil teman lalu ketuk Pesan untuk mulai mengobrol." />
          }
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
  row: { flexDirection: "row", gap: 12, paddingHorizontal: 16, paddingVertical: 12, alignItems: "center" },
  dot: { position: "absolute", right: 1, bottom: 1, width: 14, height: 14, borderRadius: 7, backgroundColor: c.success, borderWidth: 2, borderColor: c.surface },
  body: { flex: 1, gap: 4, borderBottomWidth: 1, borderBottomColor: c.divider, paddingBottom: 12 },
  topLine: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  name: { fontSize: 16, fontWeight: "600", color: c.onSurface, flex: 1 },
  time: { fontSize: 12, color: c.muted },
  preview: { fontSize: 14, color: c.muted, flex: 1 },
  previewUnread: { color: c.onSurface, fontWeight: "600" },
  badge: { minWidth: 22, height: 22, borderRadius: 11, backgroundColor: c.brandPrimary, alignItems: "center", justifyContent: "center", paddingHorizontal: 6 },
  badgeText: { color: c.onBrandPrimary, fontSize: 12, fontWeight: "700" },
}));
