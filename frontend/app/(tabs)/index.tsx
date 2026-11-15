import Ionicons from "@react-native-vector-icons/ionicons";
import { useInfiniteQuery, useQuery, useQueryClient } from "@tanstack/react-query";
import { Image } from "expo-image";
import { useRouter } from "expo-router";
import { ActivityIndicator, FlatList, Pressable, RefreshControl, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { api, Chat, Post } from "@/src/api";
import { LOGO } from "@/src/components/auth-ui";
import { PostCard } from "@/src/components/post-card";
import { StoriesBar } from "@/src/components/stories-bar";
import { EmptyState, ErrorState, LoadingState } from "@/src/components/state-views";
import { usesNativeTabs } from "@/src/navigation";
import { makeStyles, useTheme } from "@/src/theme";

export default function Feed() {
  const styles = useStyles();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const bottomChrome = usesNativeTabs ? insets.bottom : 0;
  const qc = useQueryClient();

  const q = useInfiniteQuery({
    queryKey: ["feed"],
    initialPageParam: "",
    queryFn: ({ pageParam }) => api<{ posts: Post[] }>(`/feed${pageParam ? `?after_post_id=${pageParam}` : ""}`),
    getNextPageParam: (last) => (last.posts.length > 0 ? last.posts[last.posts.length - 1].id : undefined),
  });
  const chatsQ = useQuery({ queryKey: ["chats"], queryFn: () => api<{ chats: Chat[] }>("/chats"), refetchInterval: 15000 });
  const unread = (chatsQ.data?.chats ?? []).reduce((n, c) => n + (c.unread > 0 ? 1 : 0), 0);
  const posts = q.data?.pages.flatMap((p) => p.posts) ?? [];

  return (
    <View style={styles.root} testID="feed-screen">
      <View style={[styles.header, { paddingTop: insets.top + 6 }]}>
        <Image source={LOGO} style={styles.logo} contentFit="contain" />
        <Text style={styles.title}>Gankku</Text>
        <View style={styles.spacer} />
        <Pressable testID="create-post-button" onPress={() => router.push("/create")} style={styles.iconBtn} hitSlop={4}>
          <Ionicons name="add-circle-outline" size={28} color={colors.onSurface} />
        </Pressable>
        <Pressable testID="feed-activity-button" onPress={() => router.push("/activity")} style={styles.iconBtn} hitSlop={4}>
          <Ionicons name="heart-outline" size={26} color={colors.onSurface} />
        </Pressable>
        <Pressable testID="feed-chats-button" onPress={() => router.push("/chats")} style={styles.iconBtn} hitSlop={4}>
          <Ionicons name="paper-plane-outline" size={25} color={colors.onSurface} />
          {unread > 0 && (
            <View style={styles.badge} testID="chats-unread-badge">
              <Text style={styles.badgeText}>{unread}</Text>
            </View>
          )}
        </Pressable>
      </View>

      {q.isLoading ? (
        <LoadingState />
      ) : q.isError ? (
        <ErrorState testID="feed-error" message={(q.error as Error).message} onRetry={() => q.refetch()} />
      ) : (
        <FlatList
          testID="feed-list"
          data={posts}
          keyExtractor={(p) => p.id}
          renderItem={({ item }) => <PostCard post={item} />}
          ListHeaderComponent={<StoriesBar />}
          contentContainerStyle={{ paddingBottom: bottomChrome + 24 }}
          refreshControl={<RefreshControl refreshing={q.isRefetching && !q.isFetchingNextPage} onRefresh={() => { q.refetch(); qc.invalidateQueries({ queryKey: ["stories"] }); }} tintColor={colors.onSurface} />}
          onEndReached={() => q.hasNextPage && !q.isFetchingNextPage && q.fetchNextPage()}
          onEndReachedThreshold={0.4}
          ListEmptyComponent={<EmptyState testID="feed-empty" icon="people-outline" title="Belum ada post" subtitle="Mulai berteman atau bagikan momen pertamamu!" />}
          ListFooterComponent={q.isFetchingNextPage ? <ActivityIndicator style={{ margin: 16 }} color={colors.onSurface} /> : undefined}
        />
      )}
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  root: { flex: 1, backgroundColor: c.surface },
  header: { flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 16, paddingBottom: 8, backgroundColor: c.surface },
  logo: { width: 32, height: 32 },
  title: { fontSize: 26, fontWeight: "800", color: c.onSurface, letterSpacing: -0.8 },
  spacer: { flex: 1 },
  iconBtn: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  badge: { position: "absolute", top: 4, right: 2, minWidth: 18, height: 18, borderRadius: 9, backgroundColor: c.brandPrimary, alignItems: "center", justifyContent: "center", paddingHorizontal: 4, borderWidth: 2, borderColor: c.surface },
  badgeText: { color: c.onBrandPrimary, fontSize: 10, fontWeight: "700" },
}));
