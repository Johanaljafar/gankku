import { openLegal, PRIVACY_URL, TERMS_URL } from "@/src/components/legal-links";
import Ionicons from "@react-native-vector-icons/ionicons";
import { useInfiniteQuery, useQuery, useQueryClient } from "@tanstack/react-query";
import { LinearGradient } from "expo-linear-gradient";
import { useRouter } from "expo-router";
import { useState } from "react";
import { ActivityIndicator, FlatList, Modal, Pressable, RefreshControl, Share, Text, View } from "react-native";
import Animated, { SlideInDown } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { api, Post, StoryGroup, User } from "@/src/api";
import { Avatar } from "@/src/components/avatar";
import { GRID_GAP, PostTile, useTileSize } from "@/src/components/post-grid";
import { EmptyState, ErrorState, LoadingState } from "@/src/components/state-views";
import { useToast } from "@/src/components/toast";
import { makeStyles, useTheme } from "@/src/theme";

const VERIFIED_BLUE = "#0095F6"; // verified badge, same in every theme
const STORY_GRADIENT = ["#FF8A1F", "#F0284A", "#8E2BB8"] as const; // logo gradient, same in every theme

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
  const insets = useSafeAreaInsets();
  const qc = useQueryClient();
  const router = useRouter();
  const toast = useToast();
  const size = useTileSize();
  const [following, setFollowing] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [tab, setTab] = useState<"posts" | "saved">("posts");
  const [menu, setMenu] = useState(false);

  const userQ = useQuery({ queryKey: ["user", userId], queryFn: () => api<User>(`/users/${userId}`) });
  const storiesQ = useQuery({ queryKey: ["stories"], queryFn: () => api<{ stories: StoryGroup[] }>("/stories") });
  const postsQ = useInfiniteQuery({
    queryKey: ["user-posts", userId],
    initialPageParam: "",
    queryFn: ({ pageParam }) => api<{ posts: Post[] }>(`/users/${userId}/posts?limit=30${pageParam ? `&after_post_id=${pageParam}` : ""}`),
    getNextPageParam: (last) => (last.posts.length > 0 ? last.posts[last.posts.length - 1].id : undefined),
  });
  const savedQ = useQuery({ queryKey: ["saved"], queryFn: () => api<{ posts: Post[] }>("/saved"), enabled: isMe && tab === "saved" });

  const user = userQ.data;
  const hasStory = (storiesQ.data?.stories ?? []).some((g) => g.user.id === userId);
  const posts = tab === "saved" ? savedQ.data?.posts ?? [] : postsQ.data?.pages.flatMap((p) => p.posts) ?? [];
  const listLoading = tab === "saved" ? savedQ.isLoading : postsQ.isLoading;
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
    if (isMe) savedQ.refetch();
  };

  const shareProfile = async () => {
    if (!user) return;
    const url = `https://gankku.sbs/${user.username}`;
    try {
      await Share.share({ message: `Lihat profil ${user.name} di Gankku: ${url}`, url });
    } catch {
      // dismissed
    }
  };

  const topBar = (
    <View style={[styles.topBar, { paddingTop: topInset + 4 }]}>
      {onBack ? (
        <Pressable testID="profile-back-button" onPress={onBack} style={styles.iconBtn} hitSlop={6}>
          <Ionicons name="chevron-back" size={26} color={colors.onSurface} />
        </Pressable>
      ) : null}
      <Text style={[styles.username, !onBack && { paddingLeft: 8 }]} numberOfLines={1} testID="profile-username">
        {user?.username ?? ""}
      </Text>
      {user?.verified && <Ionicons name="checkmark-circle" size={16} color={VERIFIED_BLUE} />}
      <View style={styles.flex} />
      {isMe ? (
        <>
          <Pressable testID="profile-create-button" onPress={() => router.push("/create")} style={styles.iconBtn} hitSlop={4}>
            <Ionicons name="add-circle-outline" size={27} color={colors.onSurface} />
          </Pressable>
          <Pressable testID="profile-menu-button" onPress={() => setMenu(true)} style={styles.iconBtn} hitSlop={4}>
            <Ionicons name="menu" size={27} color={colors.onSurface} />
          </Pressable>
        </>
      ) : null}
    </View>
  );

  if (userQ.isLoading) {
    return (
      <View style={styles.flexBg}>
        {topBar}
        <LoadingState />
      </View>
    );
  }
  if (userQ.isError || !user) {
    return (
      <View style={styles.flexBg}>
        {topBar}
        <ErrorState testID="profile-error" message={(userQ.error as Error)?.message ?? ""} onRetry={refresh} />
      </View>
    );
  }

  const header = (
    <View testID="profile-header">
      <View style={styles.infoRow}>
        <Pressable testID="profile-avatar-button" onPress={() => hasStory && router.push(`/story/${userId}`)} disabled={!hasStory}>
          {hasStory ? (
            <LinearGradient colors={STORY_GRADIENT} style={styles.ring} start={{ x: 0, y: 1 }} end={{ x: 1, y: 0 }}>
              <View style={styles.ringInner}>
                <Avatar uri={user.avatar} name={user.name} size={80} testID="profile-avatar" />
              </View>
            </LinearGradient>
          ) : (
            <View style={styles.noRing}>
              <Avatar uri={user.avatar} name={user.name} size={86} testID="profile-avatar" />
            </View>
          )}
        </Pressable>
        <View style={styles.stats}>
          <Stat label="postingan" value={user.post_count} testID="stat-posts" />
          <Stat label="pengikut" value={followers} testID="stat-followers" />
          <Stat label="mengikuti" value={user.following_count} testID="stat-following" />
        </View>
      </View>
      <View style={styles.bio}>
        <Text style={styles.name} testID="profile-name">{user.name}</Text>
        {user.about ? <Text style={styles.about}>{user.about}</Text> : null}
      </View>

      <View style={styles.actionRow}>
        {isMe ? (
          <>
            <Pressable testID="edit-profile-button" onPress={() => router.push("/edit-profile")} style={({ pressed }) => [styles.btn, pressed && styles.pressed]}>
              <Text style={styles.btnText}>Edit profil</Text>
            </Pressable>
            <Pressable testID="share-profile-button" onPress={shareProfile} style={({ pressed }) => [styles.btn, pressed && styles.pressed]}>
              <Text style={styles.btnText}>Bagikan profil</Text>
            </Pressable>
          </>
        ) : (
          <>
            <Pressable
              testID="follow-button"
              onPress={toggleFollow}
              disabled={busy}
              style={({ pressed }) => [styles.btn, !isFollowing && styles.btnPrimary, pressed && styles.pressed]}
            >
              {busy ? (
                <ActivityIndicator color={isFollowing ? colors.onSurface : colors.onBrandPrimary} />
              ) : (
                <Text style={[styles.btnText, !isFollowing && { color: colors.onBrandPrimary }]}>
                  {isFollowing === 1 ? "Mengikuti" : isFollowing === 2 ? "Diminta" : "Ikuti"}
                </Text>
              )}
            </Pressable>
            <Pressable
              testID="message-button"
              onPress={() => router.push({ pathname: "/chat/[id]", params: { id: user.id, name: user.name, avatar: user.avatar } })}
              style={({ pressed }) => [styles.btn, pressed && styles.pressed]}
            >
              <Text style={styles.btnText}>Kirim pesan</Text>
            </Pressable>
          </>
        )}
      </View>

      <View style={styles.tabs}>
        <Pressable testID="profile-tab-posts" onPress={() => setTab("posts")} style={[styles.tab, tab === "posts" && styles.tabActive]}>
          <Ionicons name="grid-outline" size={22} color={tab === "posts" ? colors.onSurface : colors.muted} />
        </Pressable>
        {isMe && (
          <Pressable testID="profile-tab-saved" onPress={() => setTab("saved")} style={[styles.tab, tab === "saved" && styles.tabActive]}>
            <Ionicons name="bookmark-outline" size={22} color={tab === "saved" ? colors.onSurface : colors.muted} />
          </Pressable>
        )}
      </View>
    </View>
  );

  return (
    <View style={styles.flexBg}>
      {topBar}
      <FlatList
        testID="profile-posts-list"
        key={tab}
        style={styles.flex}
        data={posts}
        numColumns={3}
        keyExtractor={(p) => p.id}
        columnWrapperStyle={{ gap: GRID_GAP }}
        renderItem={({ item }) => <PostTile post={item} size={size} />}
        ListHeaderComponent={header}
        contentContainerStyle={{ gap: GRID_GAP, paddingBottom: bottomPad }}
        refreshControl={<RefreshControl refreshing={userQ.isRefetching} onRefresh={refresh} tintColor={colors.onSurface} />}
        onEndReached={() => tab === "posts" && postsQ.hasNextPage && !postsQ.isFetchingNextPage && postsQ.fetchNextPage()}
        onEndReachedThreshold={0.4}
        ListEmptyComponent={
          listLoading ? (
            <LoadingState />
          ) : tab === "saved" ? (
            <EmptyState icon="bookmark-outline" title="Belum ada yang disimpan" subtitle="Ketuk ikon simpan pada post untuk mengoleksinya." testID="saved-empty" />
          ) : (
            <EmptyState icon="camera-outline" title="Belum ada postingan" testID="profile-empty" />
          )
        }
      />

      <Modal visible={menu} transparent animationType="none" onRequestClose={() => setMenu(false)}>
        <Pressable style={styles.backdrop} onPress={() => setMenu(false)} testID="profile-menu-backdrop">
          <Animated.View entering={SlideInDown.duration(220)} style={[styles.sheet, { paddingBottom: insets.bottom + 16 }]} testID="profile-menu-sheet">
            <View style={styles.handle} />
            <MenuRow icon="people-outline" label="Grup & Halaman" testID="menu-communities" onPress={() => { setMenu(false); router.push("/communities"); }} />
            <MenuRow icon="calendar-outline" label="Acara" testID="menu-events" onPress={() => { setMenu(false); router.push("/events"); }} />
            <MenuRow icon="heart-outline" label="Penggalangan dana" testID="menu-funding" onPress={() => { setMenu(false); router.push("/funding"); }} />
            <MenuRow icon="paper-plane-outline" label="Pesan" testID="menu-chats" onPress={() => { setMenu(false); router.push("/chats"); }} />
            <MenuRow icon="checkmark-circle-outline" label={user?.verified ? "Akun terverifikasi" : "Verifikasi akun"} testID="menu-verification" onPress={() => { setMenu(false); router.push("/verification"); }} />
            <MenuRow icon="bookmark-outline" label="Tersimpan" testID="menu-saved" onPress={() => { setMenu(false); setTab("saved"); }} />
            <MenuRow icon="shield-checkmark-outline" label="Kebijakan Privasi" testID="menu-privacy" onPress={() => { setMenu(false); openLegal(PRIVACY_URL); }} />
            <MenuRow icon="document-text-outline" label="Ketentuan Layanan" testID="menu-terms" onPress={() => { setMenu(false); openLegal(TERMS_URL); }} />
            {onLogout && <MenuRow icon="log-out-outline" label="Keluar" testID="logout-button" danger onPress={() => { setMenu(false); onLogout(); }} />}
            {onLogout && <MenuRow icon="trash-outline" label="Hapus akun" testID="menu-delete-account" danger onPress={() => { setMenu(false); router.push("/delete-account"); }} />}
          </Animated.View>
        </Pressable>
      </Modal>
    </View>
  );
}

function MenuRow({ icon, label, onPress, testID, danger }: { icon: React.ComponentProps<typeof Ionicons>["name"]; label: string; onPress: () => void; testID: string; danger?: boolean }) {
  const styles = useStyles();
  const { colors } = useTheme();
  return (
    <Pressable testID={testID} onPress={onPress} style={({ pressed }) => [styles.menuRow, pressed && { opacity: 0.6 }]}>
      <Ionicons name={icon} size={22} color={danger ? colors.error : colors.onSurface} />
      <Text style={[styles.menuText, danger && { color: colors.error }]}>{label}</Text>
    </Pressable>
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
  flex: { flex: 1 },
  flexBg: { flex: 1, backgroundColor: c.surface },
  topBar: { flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 8, paddingBottom: 4, backgroundColor: c.surface },
  username: { fontSize: 20, fontWeight: "800", color: c.onSurface, flexShrink: 1 },
  iconBtn: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  infoRow: { flexDirection: "row", alignItems: "center", paddingHorizontal: 16, paddingTop: 8, gap: 16 },
  ring: { width: 92, height: 92, borderRadius: 46, alignItems: "center", justifyContent: "center" },
  ringInner: { width: 86, height: 86, borderRadius: 43, backgroundColor: c.surface, alignItems: "center", justifyContent: "center" },
  noRing: { width: 92, height: 92, alignItems: "center", justifyContent: "center" },
  stats: { flex: 1, flexDirection: "row", justifyContent: "space-around" },
  stat: { alignItems: "center" },
  statValue: { fontSize: 17, fontWeight: "700", color: c.onSurface },
  statLabel: { fontSize: 13, color: c.onSurface, marginTop: 2 },
  bio: { paddingHorizontal: 16, paddingTop: 10, gap: 2 },
  name: { fontSize: 14, fontWeight: "700", color: c.onSurface },
  about: { fontSize: 14, color: c.onSurface, lineHeight: 20 },
  actionRow: { flexDirection: "row", gap: 8, paddingHorizontal: 16, paddingTop: 14 },
  btn: { flex: 1, height: 36, borderRadius: 8, backgroundColor: c.surfaceTertiary, alignItems: "center", justifyContent: "center" },
  btnPrimary: { backgroundColor: c.brandPrimary },
  btnText: { fontSize: 14, fontWeight: "600", color: c.onSurface },
  pressed: { opacity: 0.75 },
  tabs: { flexDirection: "row", marginTop: 16, borderBottomWidth: 1, borderBottomColor: c.divider },
  tab: { flex: 1, height: 44, alignItems: "center", justifyContent: "center", borderBottomWidth: 1.5, borderBottomColor: "transparent" },
  tabActive: { borderBottomColor: c.onSurface },
  backdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.35)", justifyContent: "flex-end" },
  sheet: { backgroundColor: c.surface, borderTopLeftRadius: 20, borderTopRightRadius: 20, paddingHorizontal: 16, paddingTop: 8 },
  handle: { alignSelf: "center", width: 40, height: 4, borderRadius: 2, backgroundColor: c.border, marginBottom: 12 },
  menuRow: { flexDirection: "row", alignItems: "center", gap: 14, minHeight: 52 },
  menuText: { fontSize: 15, color: c.onSurface },
}));
