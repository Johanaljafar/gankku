import Ionicons from "@react-native-vector-icons/ionicons";
import { useInfiniteQuery, useQuery, useQueryClient } from "@tanstack/react-query";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { useState } from "react";
import { ActivityIndicator, FlatList, Pressable, RefreshControl, Text, View } from "react-native";

import { api, Post, User } from "@/src/api";
import { Avatar } from "@/src/components/avatar";
import { PostCard } from "@/src/components/post-card";
import { EmptyState, ErrorState, LoadingState } from "@/src/components/state-views";
import { useToast } from "@/src/components/toast";
import { makeStyles, useTheme } from "@/src/theme";

type Props = {
  userId: string;
  isMe: boolean;
  topInset: number;
  bottomPad: number;
  onBack?: () => void;
  onLogout?: () => void;
};

export function ProfileView({ userId, isMe, topInset, bottomPad, onBack, onLogout }: Props) {
  const styles = useStyles();
  const { colors } = useTheme();
  const qc = useQueryClient();
  const toast = useToast();
  const [following, setFollowing] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);

  const userQ = useQuery({ queryKey: ["user", userId], queryFn: () => api<User>(`/users/${userId}`) });
  const postsQ = useInfiniteQuery({
    queryKey: ["user-posts", userId],
    initialPageParam: "",
    queryFn: ({ pageParam }) =>
      api<{ posts: Post[] }>(`/users/${userId}/posts${pageParam ? `?after_post_id=${pageParam}` : ""}`),
    getNextPageParam: (last) => (last.posts.length > 0 ? last.posts[last.posts.length - 1].id : undefined),
  });
  const posts = postsQ.data?.pages.flatMap((p) => p.posts) ?? [];
  const user = userQ.data;
  const isFollowing = following ?? user?.is_following ?? 0;
  const baseFollowing = user?.is_following === 1 ? 1 : 0;
  const followers = Math.max(0, (user?.followers_count ?? 0) - baseFollowing + (isFollowing === 1 ? 1 : 0));

  const toggleFollow = async () => {
    setBusy(true);
    try {
      const r = await api<{ follow_status: string }>(`/users/${userId}/follow`, { method: "POST" });
      const s = r.follow_status;
      setFollowing(s === "followed" ? 1 : s === "requested" ? 2 : 0);
      qc.invalidateQueries({ queryKey: ["feed"] });
    } catch (e: any) {
      toast(e.message, "error");
    } finally {
      setBusy(false);
    }
  };

  const refresh = () => {
    userQ.refetch();
    postsQ.refetch();
  };

  if (userQ.isLoading) {
    return (
      <View style={[styles.flex, { paddingTop: topInset }]}>
        <LoadingState />
      </View>
    );
  }
  if (userQ.isError || !user) {
    return (
      <View style={[styles.flex, { paddingTop: topInset }]}>
        <ErrorState testID="profile-error" message={(userQ.error as Error)?.message ?? ""} onRetry={refresh} />
      </View>
    );
  }

  const header = (
    <View testID="profile-header">
      <View style={[styles.cover, { height: 140 + topInset }]}>
        {user.cover ? <Image source={{ uri: user.cover }} style={styles.coverImg} contentFit="cover" /> : null}
        <LinearGradient colors={["transparent", "rgba(28,28,30,0.45)"]} style={styles.coverImg} />
        <View style={[styles.topBar, { top: topInset + 8 }]}>
          {onBack ? (
            <Pressable testID="profile-back-button" onPress={onBack} style={styles.circleBtn} hitSlop={6}>
              <Ionicons name="chevron-back" size={22} color={colors.onSurface} />
            </Pressable>
          ) : (
            <View />
          )}
          {isMe && onLogout ? (
            <Pressable testID="logout-button" onPress={onLogout} style={styles.circleBtn} hitSlop={6}>
              <Ionicons name="log-out-outline" size={20} color={colors.onSurface} />
            </Pressable>
          ) : null}
        </View>
      </View>
      <View style={styles.info}>
        <View style={styles.avatarRing}>
          <Avatar uri={user.avatar} name={user.name} size={88} testID="profile-avatar" />
        </View>
        <View style={styles.nameRow}>
          <Text style={styles.name} testID="profile-name">{user.name}</Text>
          {user.verified && <Ionicons name="checkmark-circle" size={18} color={colors.brandPrimary} />}
        </View>
        <Text style={styles.handle}>@{user.username}</Text>
        {user.about ? <Text style={styles.about}>{user.about}</Text> : null}

        <View style={styles.stats}>
          <Stat label="Post" value={user.post_count} testID="stat-posts" />
          <Stat label="Pengikut" value={followers} testID="stat-followers" />
          <Stat label="Mengikuti" value={user.following_count} testID="stat-following" />
        </View>

        {!isMe && (
          <Pressable
            testID="follow-button"
            onPress={toggleFollow}
            disabled={busy}
            style={({ pressed }) => [styles.followBtn, isFollowing ? styles.followingBtn : null, pressed && { opacity: 0.85 }]}
          >
            {busy ? (
              <ActivityIndicator color={isFollowing ? colors.onSurface : colors.onBrandPrimary} />
            ) : (
              <Text style={[styles.followText, isFollowing ? { color: colors.onSurface } : null]}>
                {isFollowing === 1 ? "Mengikuti" : isFollowing === 2 ? "Diminta" : "Ikuti"}
              </Text>
            )}
          </Pressable>
        )}
      </View>
      <View style={styles.sectionHead}>
        <Text style={styles.sectionTitle}>Postingan</Text>
      </View>
    </View>
  );

  return (
    <FlatList
      testID="profile-posts-list"
      style={styles.flex}
      data={posts}
      keyExtractor={(p) => p.id}
      renderItem={({ item }) => <PostCard post={item} />}
      ListHeaderComponent={header}
      contentContainerStyle={{ paddingBottom: bottomPad }}
      refreshControl={<RefreshControl refreshing={userQ.isRefetching} onRefresh={refresh} tintColor={colors.brandPrimary} />}
      onEndReached={() => postsQ.hasNextPage && !postsQ.isFetchingNextPage && postsQ.fetchNextPage()}
      onEndReachedThreshold={0.4}
      ListEmptyComponent={
        postsQ.isLoading ? <LoadingState /> : <EmptyState icon="document-text-outline" title="Belum ada postingan" testID="profile-empty" />
      }
      ListFooterComponent={postsQ.isFetchingNextPage ? <ActivityIndicator style={{ margin: 16 }} color={colors.brandPrimary} /> : undefined}
    />
  );
}

function Stat({ label, value, testID }: { label: string; value: number; testID: string }) {
  const styles = useStyles();
  return (
    <View style={styles.stat} testID={testID}>
      <Text style={styles.statValue}>{value}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  flex: { flex: 1, backgroundColor: c.surface },
  cover: { backgroundColor: c.brandSecondary },
  coverImg: { position: "absolute", left: 0, right: 0, top: 0, bottom: 0 },
  topBar: { position: "absolute", left: 16, right: 16, flexDirection: "row", justifyContent: "space-between" },
  circleBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: c.surface,
    alignItems: "center",
    justifyContent: "center",
    opacity: 0.92,
  },
  info: { paddingHorizontal: 16, marginTop: -44 },
  avatarRing: { alignSelf: "flex-start", padding: 4, borderRadius: 999, backgroundColor: c.surface },
  nameRow: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: 8 },
  name: { fontSize: 22, fontWeight: "700", color: c.onSurface },
  handle: { fontSize: 14, color: c.muted, marginTop: 2 },
  about: { fontSize: 14, color: c.onSurface, marginTop: 8, lineHeight: 20 },
  stats: { flexDirection: "row", marginTop: 16, gap: 24 },
  stat: {},
  statValue: { fontSize: 17, fontWeight: "700", color: c.onSurface },
  statLabel: { fontSize: 12, color: c.muted, marginTop: 2 },
  followBtn: {
    marginTop: 16,
    height: 44,
    borderRadius: 999,
    backgroundColor: c.brandPrimary,
    alignItems: "center",
    justifyContent: "center",
  },
  followingBtn: { backgroundColor: c.surfaceTertiary },
  followText: { color: c.onBrandPrimary, fontWeight: "600", fontSize: 15 },
  sectionHead: { paddingHorizontal: 16, paddingTop: 24, paddingBottom: 8, borderBottomWidth: 1, borderBottomColor: c.divider },
  sectionTitle: { fontSize: 16, fontWeight: "700", color: c.onSurface },
}));
