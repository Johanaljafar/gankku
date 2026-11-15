import Ionicons from "@react-native-vector-icons/ionicons";
import { useInfiniteQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { ActivityIndicator, FlatList, Pressable, RefreshControl, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { api, Post } from "@/src/api";
import { PopularReels } from "@/src/components/popular-reels";
import { GRID_GAP, PostTile, useTileSize } from "@/src/components/post-grid";
import { EmptyState, ErrorState, LoadingState } from "@/src/components/state-views";
import { usesNativeTabs } from "@/src/navigation";
import { makeStyles, useTheme } from "@/src/theme";

export default function Explore() {
  const styles = useStyles();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const size = useTileSize();
  const qc = useQueryClient();
  const bottomChrome = usesNativeTabs ? insets.bottom : 0;

  const q = useInfiniteQuery({
    queryKey: ["explore"],
    initialPageParam: "",
    queryFn: ({ pageParam }) => api<{ posts: Post[] }>(`/feed?limit=30${pageParam ? `&after_post_id=${pageParam}` : ""}`),
    getNextPageParam: (last) => (last.posts.length > 0 ? last.posts[last.posts.length - 1].id : undefined),
  });
  const all = q.data?.pages.flatMap((p) => p.posts) ?? [];
  // Photos first, like an explore grid; text posts follow.
  const posts = [...all.filter((p) => p.images.length || p.video_thumb), ...all.filter((p) => !p.images.length && !p.video_thumb)];

  return (
    <View style={styles.root} testID="explore-screen">
      <View style={[styles.header, { paddingTop: insets.top + 8 }]}>
        <Pressable testID="explore-search-bar" onPress={() => router.push("/search")} style={styles.search}>
          <Ionicons name="search" size={18} color={colors.muted} />
          <Text style={styles.searchText}>Cari</Text>
        </Pressable>
        <Pressable testID="explore-communities-button" onPress={() => router.push("/communities")} style={styles.iconBtn} hitSlop={4}>
          <Ionicons name="people-outline" size={24} color={colors.onSurface} />
        </Pressable>
      </View>
      {q.isLoading ? (
        <LoadingState />
      ) : q.isError ? (
        <ErrorState testID="explore-error" message={(q.error as Error).message} onRetry={() => q.refetch()} />
      ) : (
        <FlatList
          testID="explore-grid"
          data={posts}
          numColumns={3}
          keyExtractor={(p) => p.id}
          columnWrapperStyle={{ gap: GRID_GAP }}
          contentContainerStyle={{ gap: GRID_GAP, paddingBottom: bottomChrome + 24 }}
          renderItem={({ item }) => <PostTile post={item} size={size} />}
          ListHeaderComponent={<PopularReels />}
          refreshControl={<RefreshControl refreshing={q.isRefetching && !q.isFetchingNextPage} onRefresh={() => { q.refetch(); qc.invalidateQueries({ queryKey: ["popular-reels"] }); }} tintColor={colors.onSurface} />}
          onEndReached={() => q.hasNextPage && !q.isFetchingNextPage && q.fetchNextPage()}
          onEndReachedThreshold={0.5}
          ListEmptyComponent={<EmptyState testID="explore-empty" icon="images-outline" title="Belum ada konten" subtitle="Ikuti teman untuk melihat foto mereka di sini." />}
          ListFooterComponent={q.isFetchingNextPage ? <ActivityIndicator style={{ margin: 16 }} color={colors.onSurface} /> : undefined}
        />
      )}
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  root: { flex: 1, backgroundColor: c.surface },
  header: { flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 16, paddingBottom: 10 },
  search: { flex: 1, flexDirection: "row", alignItems: "center", gap: 8, height: 40, borderRadius: 12, backgroundColor: c.surfaceTertiary, paddingHorizontal: 12 },
  searchText: { color: c.muted, fontSize: 15 },
  iconBtn: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
}));
