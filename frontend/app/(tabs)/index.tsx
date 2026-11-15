import Ionicons from "@react-native-vector-icons/ionicons";
import { useInfiniteQuery } from "@tanstack/react-query";
import { Image } from "expo-image";
import { useRouter } from "expo-router";
import { ActivityIndicator, FlatList, Pressable, RefreshControl, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { api, Post } from "@/src/api";
import { LOGO } from "@/src/components/auth-ui";
import { PostCard } from "@/src/components/post-card";
import { EmptyState, ErrorState, LoadingState } from "@/src/components/state-views";
import { usesNativeTabs } from "@/src/navigation";
import { makeStyles, useTheme } from "@/src/theme";

export default function Feed() {
  const styles = useStyles();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const bottomChrome = usesNativeTabs ? insets.bottom : 0;

  const q = useInfiniteQuery({
    queryKey: ["feed"],
    initialPageParam: "",
    queryFn: ({ pageParam }) => api<{ posts: Post[] }>(`/feed${pageParam ? `?after_post_id=${pageParam}` : ""}`),
    getNextPageParam: (last) => (last.posts.length > 0 ? last.posts[last.posts.length - 1].id : undefined),
  });
  const posts = q.data?.pages.flatMap((p) => p.posts) ?? [];

  return (
    <View style={styles.root} testID="feed-screen">
      <View style={[styles.header, { paddingTop: insets.top + 8 }]}>
        <Image source={{ uri: LOGO }} style={styles.logo} contentFit="cover" />
        <Text style={styles.title}>Gankku</Text>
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
          contentContainerStyle={{ paddingBottom: bottomChrome + 96 }}
          refreshControl={<RefreshControl refreshing={q.isRefetching && !q.isFetchingNextPage} onRefresh={() => { q.refetch(); }} tintColor={colors.brandPrimary} />}
          onEndReached={() => q.hasNextPage && !q.isFetchingNextPage && q.fetchNextPage()}
          onEndReachedThreshold={0.4}
          ListEmptyComponent={<EmptyState testID="feed-empty" icon="people-outline" title="Belum ada post" subtitle="Mulai berteman atau bagikan momen pertamamu!" />}
          ListFooterComponent={q.isFetchingNextPage ? <ActivityIndicator style={{ margin: 16 }} color={colors.brandPrimary} /> : undefined}
        />
      )}

      <Pressable
        testID="create-post-fab"
        onPress={() => router.push("/create")}
        style={({ pressed }) => [styles.fabWrap, { bottom: bottomChrome + 16 }, pressed && { transform: [{ scale: 0.95 }] }]}
      >
        <View style={styles.fab}>
          <Ionicons name="add" size={22} color={colors.onBrandPrimary} />
          <Text style={styles.fabText}>Buat Post</Text>
        </View>
      </Pressable>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  root: { flex: 1, backgroundColor: c.surface },
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 16,
    paddingBottom: 12,
    backgroundColor: c.surface,
    borderBottomWidth: 1,
    borderBottomColor: c.divider,
  },
  logo: { width: 32, height: 32, borderRadius: 8 },
  title: { fontSize: 24, fontWeight: "800", color: c.onSurface, letterSpacing: -0.5 },
  fabWrap: {
    position: "absolute",
    right: 16,
    borderRadius: 999,
    overflow: "hidden",
    shadowColor: "#000",
    shadowOpacity: 0.18,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
    elevation: 6,
  },
  fab: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    height: 52,
    paddingHorizontal: 20,
    backgroundColor: c.brandPrimary,
  },
  fabText: { color: c.onBrandPrimary, fontSize: 15, fontWeight: "600" },
}));
