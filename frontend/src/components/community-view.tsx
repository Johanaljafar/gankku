import Ionicons from "@react-native-vector-icons/ionicons";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { useRouter } from "expo-router";
import { useState } from "react";
import { ActivityIndicator, FlatList, Pressable, RefreshControl, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { api, Group, Page, Post } from "@/src/api";
import { Avatar } from "@/src/components/avatar";
import { PostCard } from "@/src/components/post-card";
import { EmptyState, ErrorState, LoadingState } from "@/src/components/state-views";
import { useToast } from "@/src/components/toast";
import { makeStyles, useTheme } from "@/src/theme";

/** Detail screen shared by groups and pages: header, join/like button, posts, write-post entry. */
export function CommunityView({ kind, id }: { kind: "group" | "page"; id: string }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const toast = useToast();
  const base = kind === "group" ? `/groups/${id}` : `/pages/${id}`;
  const [member, setMember] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);

  const infoQ = useQuery({ queryKey: [kind, id], queryFn: () => api<Group & Page>(base) });
  const postsQ = useInfiniteQuery({
    queryKey: [`${kind}-posts`, id],
    initialPageParam: "",
    queryFn: ({ pageParam }) => api<{ posts: Post[] }>(`${base}/posts${pageParam ? `?after_post_id=${pageParam}` : ""}`),
    getNextPageParam: (last) => (last.posts.length > 0 ? last.posts[last.posts.length - 1].id : undefined),
  });
  const info = infoQ.data;
  const posts = postsQ.data?.pages.flatMap((p) => p.posts) ?? [];
  const isMember = member ?? (kind === "group" ? !!info?.is_joined : !!info?.is_liked);

  const toggle = async () => {
    setBusy(true);
    try {
      if (kind === "group") {
        const r = await api<{ join_status: string }>(`${base}/join`, { method: "POST" });
        setMember(r.join_status === "joined" || r.join_status === "requested");
        if (r.join_status === "requested") toast("Permintaan bergabung dikirim", "info");
      } else {
        const r = await api<{ like_status: string }>(`${base}/like`, { method: "POST" });
        setMember(r.like_status === "liked");
      }
    } catch (e: any) {
      toast(e.message, "error");
    } finally {
      setBusy(false);
    }
  };

  const back = () => (router.canGoBack() ? router.back() : router.replace("/(tabs)"));

  if (infoQ.isLoading) return <View style={[styles.root, { paddingTop: insets.top }]}><LoadingState /></View>;
  if (infoQ.isError || !info || !info.id) {
    return (
      <View style={[styles.root, { paddingTop: insets.top }]}>
        <ErrorState testID={`${kind}-error`} message={(infoQ.error as Error)?.message ?? "Tidak ditemukan"} onRetry={() => infoQ.refetch()} />
      </View>
    );
  }

  const header = (
    <View>
      <View style={[styles.cover, { height: 150 + insets.top }]}>
        {info.cover ? <Image source={{ uri: info.cover }} style={styles.abs} contentFit="cover" /> : null}
        <LinearGradient colors={["transparent", "rgba(28,28,30,0.45)"]} style={styles.abs} />
        <Pressable testID={`${kind}-back-button`} onPress={back} style={[styles.circleBtn, { top: insets.top + 8 }]} hitSlop={6}>
          <Ionicons name="chevron-back" size={22} color={colors.onSurface} />
        </Pressable>
      </View>
      <View style={styles.info}>
        <View style={styles.avatarRing}>
          <Avatar uri={info.avatar} name={info.title} size={80} />
        </View>
        <Text style={styles.title} testID={`${kind}-title`}>{info.title}</Text>
        <Text style={styles.meta}>
          {kind === "group" ? `${info.members} anggota` : `${info.likes} suka`}
          {info.category ? ` · ${info.category}` : ""}
        </Text>
        {info.about ? <Text style={styles.about}>{info.about}</Text> : null}
        <View style={styles.actions}>
          {!info.is_owner && (
            <Pressable testID={`${kind}-member-button`} onPress={toggle} disabled={busy} style={[styles.btn, isMember && styles.btnMuted]}>
              {busy ? (
                <ActivityIndicator color={isMember ? colors.onSurface : colors.onBrandPrimary} />
              ) : (
                <Text style={[styles.btnText, isMember && { color: colors.onSurface }]}>
                  {kind === "group" ? (isMember ? "Sudah bergabung" : "Gabung grup") : isMember ? "Disukai" : "Suka halaman"}
                </Text>
              )}
            </Pressable>
          )}
          {(isMember || info.is_owner) && (
            <Pressable
              testID={`${kind}-write-post-button`}
              onPress={() => router.push({ pathname: "/create", params: kind === "group" ? { group_id: id, target: info.title } : { page_id: id, target: info.title } })}
              style={[styles.btn, styles.btnMuted]}
            >
              <Ionicons name="create-outline" size={18} color={colors.onSurface} />
              <Text style={[styles.btnText, { color: colors.onSurface }]}>Tulis post</Text>
            </Pressable>
          )}
        </View>
      </View>
      <Text style={styles.section}>Postingan</Text>
    </View>
  );

  return (
    <FlatList
      testID={`${kind}-posts-list`}
      style={styles.root}
      data={posts}
      keyExtractor={(p) => p.id}
      renderItem={({ item }) => <PostCard post={item} />}
      ListHeaderComponent={header}
      contentContainerStyle={{ paddingBottom: insets.bottom + 24 }}
      refreshControl={<RefreshControl refreshing={infoQ.isRefetching} onRefresh={() => { infoQ.refetch(); postsQ.refetch(); }} tintColor={colors.brandPrimary} />}
      onEndReached={() => postsQ.hasNextPage && !postsQ.isFetchingNextPage && postsQ.fetchNextPage()}
      ListEmptyComponent={postsQ.isLoading ? <LoadingState /> : <EmptyState icon="document-text-outline" title="Belum ada postingan" testID={`${kind}-empty`} />}
    />
  );
}

const useStyles = makeStyles((c) => ({
  root: { flex: 1, backgroundColor: c.surface },
  cover: { backgroundColor: c.brandSecondary },
  abs: { position: "absolute", left: 0, right: 0, top: 0, bottom: 0 },
  circleBtn: { position: "absolute", left: 16, width: 40, height: 40, borderRadius: 20, backgroundColor: c.surface, alignItems: "center", justifyContent: "center", opacity: 0.92 },
  info: { paddingHorizontal: 16, marginTop: -40 },
  avatarRing: { alignSelf: "flex-start", padding: 4, borderRadius: 999, backgroundColor: c.surface },
  title: { fontSize: 22, fontWeight: "700", color: c.onSurface, marginTop: 8 },
  meta: { fontSize: 14, color: c.muted, marginTop: 2 },
  about: { fontSize: 14, color: c.onSurface, marginTop: 8, lineHeight: 20 },
  actions: { flexDirection: "row", gap: 8, marginTop: 16 },
  btn: { flex: 1, flexDirection: "row", gap: 6, height: 44, borderRadius: 999, backgroundColor: c.brandPrimary, alignItems: "center", justifyContent: "center" },
  btnMuted: { backgroundColor: c.surfaceTertiary },
  btnText: { color: c.onBrandPrimary, fontWeight: "600", fontSize: 15 },
  section: { fontSize: 16, fontWeight: "700", color: c.onSurface, paddingHorizontal: 16, paddingTop: 24, paddingBottom: 8, borderBottomWidth: 1, borderBottomColor: c.divider },
}));
