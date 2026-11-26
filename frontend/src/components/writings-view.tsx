import Ionicons from "@react-native-vector-icons/ionicons";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { Image } from "expo-image";
import { useRouter } from "expo-router";
import { useMemo, useState } from "react";
import { FlatList, Pressable, RefreshControl, Text, View } from "react-native";

import { api, Blog, Post } from "@/src/api";
import { Avatar } from "@/src/components/avatar";
import { PostCard } from "@/src/components/post-card";
import { EmptyState, ErrorState, LoadingState } from "@/src/components/state-views";
import { makeStyles, useTheme } from "@/src/theme";

/** "Tulisan" side of the Reels tab: long-form blog articles and community polls. */
export function WritingsView({ topInset, bottomInset }: { topInset: number; bottomInset: number }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const router = useRouter();
  const [section, setSection] = useState<"blog" | "poll">("blog");

  return (
    <View style={[styles.root, { paddingTop: topInset }]} testID="writings-view">
      <View style={styles.chips}>
        {(["blog", "poll"] as const).map((s) => (
          <Pressable key={s} testID={`writings-tab-${s}`} onPress={() => setSection(s)} style={[styles.chip, section === s && styles.chipActive]}>
            <Text style={[styles.chipText, section === s && styles.chipTextActive]}>{s === "blog" ? "Blog" : "Polling"}</Text>
          </Pressable>
        ))}
        <View style={{ flex: 1 }} />
        {section === "blog" && (
          <Pressable testID="writings-create-blog" onPress={() => router.push("/blog-create")} style={styles.create}>
            <Ionicons name="create-outline" size={18} color={colors.onBrandPrimary} />
            <Text style={styles.createText}>Tulis blog</Text>
          </Pressable>
        )}
        {section === "poll" && (
          <Pressable testID="writings-create-poll" onPress={() => router.push("/poll-create")} style={styles.create}>
            <Ionicons name="add" size={18} color={colors.onBrandPrimary} />
            <Text style={styles.createText}>Buat polling</Text>
          </Pressable>
        )}
      </View>
      {section === "blog" ? <BlogList bottomInset={bottomInset} /> : <PollList bottomInset={bottomInset} />}
    </View>
  );
}

function BlogList({ bottomInset }: { bottomInset: number }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const router = useRouter();
  const q = useInfiniteQuery({
    queryKey: ["blogs"],
    initialPageParam: "",
    queryFn: ({ pageParam }) => api<{ blogs: Blog[]; next: string | null }>(`/blogs${pageParam ? `?offset=${pageParam}` : ""}`),
    getNextPageParam: (last) => last.next ?? undefined,
  });
  const blogs = useMemo(() => q.data?.pages.flatMap((p) => p.blogs) ?? [], [q.data]);
  if (q.isLoading) return <LoadingState />;
  if (q.isError) return <ErrorState testID="blogs-error" message={(q.error as Error).message} onRetry={() => q.refetch()} />;
  return (
    <FlatList
      testID="blogs-list"
      data={blogs}
      keyExtractor={(b) => b.id}
      contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: bottomInset + 24 }}
      refreshControl={<RefreshControl refreshing={q.isRefetching && !q.isFetchingNextPage} onRefresh={() => { q.refetch(); }} tintColor={colors.brandPrimary} />}
      onEndReached={() => q.hasNextPage && !q.isFetchingNextPage && q.fetchNextPage()}
      renderItem={({ item, index }) => (
        <Pressable testID={`blog-card-${item.id}`} onPress={() => router.push(`/blog/${item.id}`)} style={({ pressed }) => [index === 0 ? styles.hero : styles.row, pressed && { opacity: 0.85 }]}>
          <Image source={{ uri: item.thumbnail }} style={index === 0 ? styles.heroImg : styles.thumb} contentFit="cover" transition={150} />
          <View style={index === 0 ? styles.heroBody : styles.rowBody}>
            {!!item.category && <Text style={styles.cat}>{item.category.toUpperCase()}</Text>}
            <Text style={index === 0 ? styles.heroTitle : styles.title} numberOfLines={index === 0 ? 3 : 2}>{item.title}</Text>
            {index === 0 && <Text style={styles.desc} numberOfLines={2}>{item.description}</Text>}
            <View style={styles.meta}>
              <Avatar uri={item.author.avatar} name={item.author.name} size={18} />
              <Text style={styles.metaText} numberOfLines={1}>{item.author.name} · {item.views} dibaca</Text>
            </View>
          </View>
        </Pressable>
      )}
      ListEmptyComponent={<EmptyState testID="blogs-empty" icon="newspaper-outline" title="Belum ada artikel" subtitle="Artikel blog dari gankku.sbs akan muncul di sini." />}
    />
  );
}

function PollList({ bottomInset }: { bottomInset: number }) {
  const { colors } = useTheme();
  const q = useQuery({ queryKey: ["polls"], queryFn: () => api<{ polls: Post[] }>("/polls") });
  if (q.isLoading) return <LoadingState />;
  if (q.isError) return <ErrorState testID="polls-error" message={(q.error as Error).message} onRetry={() => q.refetch()} />;
  return (
    <FlatList
      testID="polls-list"
      data={q.data?.polls ?? []}
      keyExtractor={(p) => p.id}
      contentContainerStyle={{ paddingBottom: bottomInset + 24 }}
      refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => { q.refetch(); }} tintColor={colors.brandPrimary} />}
      renderItem={({ item }) => <PostCard post={item} />}
      ListEmptyComponent={<EmptyState testID="polls-empty" icon="stats-chart-outline" title="Belum ada polling" subtitle="Buat polling pertama dan ajak teman memilih." />}
    />
  );
}

const useStyles = makeStyles((c) => ({
  root: { flex: 1, backgroundColor: c.surface },
  chips: { flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 16, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: c.divider },
  chip: { height: 44, paddingHorizontal: 18, borderRadius: 22, borderWidth: 1, borderColor: c.border, justifyContent: "center" },
  chipActive: { backgroundColor: c.onSurface, borderColor: c.onSurface },
  chipText: { fontSize: 14, fontWeight: "600", color: c.onSurface },
  chipTextActive: { color: c.surface },
  create: { flexDirection: "row", alignItems: "center", gap: 4, height: 44, paddingHorizontal: 14, borderRadius: 22, backgroundColor: c.brandPrimary },
  createText: { fontSize: 13, fontWeight: "700", color: c.onBrandPrimary },
  hero: { borderRadius: 16, overflow: "hidden", borderWidth: 1, borderColor: c.divider },
  heroImg: { width: "100%", aspectRatio: 16 / 9, backgroundColor: c.surfaceTertiary },
  heroBody: { padding: 14, gap: 6 },
  heroTitle: { fontSize: 19, fontWeight: "800", color: c.onSurface, lineHeight: 25 },
  desc: { fontSize: 14, color: c.muted, lineHeight: 20 },
  row: { flexDirection: "row", gap: 12 },
  thumb: { width: 96, height: 96, borderRadius: 12, backgroundColor: c.surfaceTertiary },
  rowBody: { flex: 1, gap: 4, justifyContent: "center" },
  cat: { fontSize: 11, fontWeight: "700", color: c.brandPrimary, letterSpacing: 0.5 },
  title: { fontSize: 15, fontWeight: "700", color: c.onSurface, lineHeight: 21 },
  meta: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: 2 },
  metaText: { fontSize: 12, color: c.muted, flexShrink: 1 },
}));
