import Ionicons from "@react-native-vector-icons/ionicons";
import { useInfiniteQuery, useQuery, useQueryClient } from "@tanstack/react-query";
import * as Haptics from "expo-haptics";
import * as ImagePicker from "expo-image-picker";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { useVideoPlayer, VideoView } from "expo-video";
import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, FlatList, Platform, Pressable, Share, Text, View } from "react-native";
import Animated, { useAnimatedStyle, useSharedValue, withSequence, withSpring, withTiming } from "react-native-reanimated";
import { LinearGradient } from "expo-linear-gradient";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { api, Post, upload } from "@/src/api";
import { Avatar } from "@/src/components/avatar";
import { ReelCreateSheet } from "@/src/components/reel-create-sheet";
import { useSensitive } from "@/src/components/sensitive";
import { WritingsView } from "@/src/components/writings-view";
import { BlurView } from "expo-blur";
import { useTheme } from "@/src/theme";
import { useToast } from "@/src/components/toast";
import { usesNativeTabs } from "@/src/navigation";

// Reels are always shown on black, like Instagram, in light and dark themes.
const BLACK = "#000000";
const WHITE = "#FFFFFF";
const LIKE_RED = "#FF3040";

type ReelPage = { reels: Post[]; next: string | null };

const ReelItem = memo(function ReelItem({ post, active, height, muted, onToggleMute, bottomPad }: {
  post: Post; active: boolean; height: number; muted: boolean; onToggleMute: () => void; bottomPad: number;
}) {
  const router = useRouter();
  const toast = useToast();
  const [liked, setLiked] = useState(post.is_reacted);
  const [count, setCount] = useState(post.reactions_count);
  const [paused, setPaused] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const lastTap = useRef(0);
  const singleTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const heart = useSharedValue(0);
  const heartStyle = useAnimatedStyle(() => ({ opacity: heart.value, transform: [{ scale: 0.6 + heart.value * 0.6 }] }));

  const player = useVideoPlayer(post.video, (p) => {
    p.loop = true;
  });
  const flagged = useSensitive([post.video_thumb || post.video]);
  const [revealed, setRevealed] = useState(false);
  const covered = flagged && !revealed;

  useEffect(() => {
    player.muted = muted;
  }, [muted, player]);

  useEffect(() => {
    if (active && !paused && !covered) player.play();
    else player.pause();
  }, [active, paused, covered, player]);

  useEffect(() => {
    if (!active) setPaused(false);
  }, [active]);

  const like = async (force?: boolean) => {
    if (Platform.OS !== "web") Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    const next = force ? true : !liked;
    if (next === liked) return;
    setLiked(next);
    setCount((c) => Math.max(0, c + (next ? 1 : -1)));
    try {
      await api(`/posts/${post.id}/react`, { method: "POST", body: { reaction: next ? "1" : null } });
    } catch (e: any) {
      setLiked(!next);
      setCount((c) => Math.max(0, c + (next ? -1 : 1)));
      toast(e.message, "error");
    }
  };

  const onPress = () => {
    const now = Date.now();
    if (now - lastTap.current < 280) {
      if (singleTimer.current) clearTimeout(singleTimer.current);
      heart.value = withSequence(withSpring(1, { damping: 8 }), withTiming(1, { duration: 350 }), withTiming(0, { duration: 200 }));
      like(true);
    } else {
      singleTimer.current = setTimeout(() => setPaused((p) => !p), 280);
    }
    lastTap.current = now;
  };

  const share = async () => {
    const url = post.url || `https://gankku.sbs/post/${post.id}`;
    try {
      await Share.share({ message: url, url });
    } catch {
      // dismissed
    }
  };

  return (
    <View style={{ height, backgroundColor: BLACK }} testID={`reel-${post.id}`}>
      <VideoView player={player} style={{ position: "absolute", left: 0, right: 0, top: 0, bottom: 0 }} contentFit="cover" nativeControls={false} />
      <Pressable style={{ position: "absolute", left: 0, right: 0, top: 0, bottom: 0, alignItems: "center", justifyContent: "center" }} onPress={onPress} testID={`reel-tap-${post.id}`}>
        {paused && <Ionicons name="play" size={72} color="rgba(255,255,255,0.85)" />}
        <Animated.View pointerEvents="none" style={[{ position: "absolute" }, heartStyle]}>
          <Ionicons name="heart" size={110} color={WHITE} />
        </Animated.View>
      </Pressable>

      <LinearGradient pointerEvents="none" colors={["transparent", "rgba(0,0,0,0.55)"]} style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: 260 }} />
      <LinearGradient pointerEvents="none" colors={["rgba(0,0,0,0.4)", "transparent"]} style={{ position: "absolute", left: 0, right: 0, top: 0, height: 120 }} />
      <View style={{ position: "absolute", right: 8, bottom: bottomPad + 16, alignItems: "center", gap: 18 }}>
        <Pressable testID={`reel-like-${post.id}`} onPress={() => like()} style={styles.side} hitSlop={6}>
          <Ionicons name={liked ? "heart" : "heart-outline"} size={32} color={liked ? LIKE_RED : WHITE} />
          <Text style={styles.sideText}>{count}</Text>
        </Pressable>
        <Pressable testID={`reel-comment-${post.id}`} onPress={() => router.push(`/post/${post.id}`)} style={styles.side} hitSlop={6}>
          <Ionicons name="chatbubble-outline" size={29} color={WHITE} style={{ transform: [{ scaleX: -1 }] }} />
          <Text style={styles.sideText}>{post.comments_count}</Text>
        </Pressable>
        <Pressable testID={`reel-share-${post.id}`} onPress={share} style={styles.side} hitSlop={6}>
          <Ionicons name="paper-plane-outline" size={28} color={WHITE} />
        </Pressable>
        <Pressable testID={`reel-mute-${post.id}`} onPress={onToggleMute} style={styles.side} hitSlop={6}>
          <Ionicons name={muted ? "volume-mute" : "volume-high"} size={26} color={WHITE} />
        </Pressable>
      </View>

      {covered && (
        <BlurView intensity={95} tint="dark" style={{ position: "absolute", left: 0, right: 0, top: 0, bottom: 0, alignItems: "center", justifyContent: "center", gap: 8, padding: 32 }} testID={`reel-sensitive-${post.id}`}>
          <Ionicons name="eye-off-outline" size={40} color={WHITE} />
          <Text style={{ color: WHITE, fontSize: 17, fontWeight: "700" }}>Konten sensitif</Text>
          <Text style={{ color: WHITE, opacity: 0.85, fontSize: 13, textAlign: "center" }}>Video ini mungkin berisi konten yang tidak pantas.</Text>
          <Pressable testID={`reel-sensitive-reveal-${post.id}`} onPress={() => setRevealed(true)} style={{ marginTop: 8, height: 44, paddingHorizontal: 22, borderRadius: 22, borderWidth: 1, borderColor: WHITE, justifyContent: "center" }}>
            <Text style={{ color: WHITE, fontWeight: "700" }}>Tetap lihat</Text>
          </Pressable>
        </BlurView>
      )}

      <View style={{ position: "absolute", left: 14, right: 72, bottom: bottomPad + 20, gap: 8 }}>
        <Pressable testID={`reel-author-${post.id}`} onPress={() => router.push(`/user/${post.author.id}`)} style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
          <Avatar uri={post.author.avatar} name={post.author.name} size={34} />
          <Text style={{ color: WHITE, fontWeight: "700", fontSize: 15 }}>{post.author.username || post.author.name}</Text>
        </Pressable>
        {post.text ? (
          <Pressable onPress={() => setExpanded((e) => !e)}>
            <Text style={{ color: WHITE, fontSize: 14, lineHeight: 20 }} numberOfLines={expanded ? 8 : 2}>{post.text}</Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
});

const styles = {
  side: { alignItems: "center" as const, minWidth: 44, minHeight: 44, justifyContent: "center" as const },
  sideText: { color: WHITE, fontSize: 13, fontWeight: "600" as const, marginTop: 4, textShadowColor: "rgba(0,0,0,0.6)", textShadowRadius: 4 },
};

export default function Reels() {
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const qc = useQueryClient();
  const [focused, setFocused] = useState(false);
  useFocusEffect(
    useCallback(() => {
      setFocused(true);
      return () => setFocused(false);
    }, []),
  );
  const [height, setHeight] = useState(0);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [muted, setMuted] = useState(Platform.OS === "web");
  const [uploading, setUploading] = useState(false);
  const [sheet, setSheet] = useState(false);
  const [mode, setMode] = useState<"reels" | "writings">("reels");
  const { colors } = useTheme();
  const { start, t } = useLocalSearchParams<{ start?: string; t?: string }>();
  const listRef = useRef<FlatList<Post>>(null);
  const startQ = useQuery({ queryKey: ["post", start], queryFn: () => api<Post>(`/posts/${start}`), enabled: !!start });
  const bottomChrome = usesNativeTabs ? insets.bottom : 0;

  const q = useInfiniteQuery({
    queryKey: ["reels"],
    initialPageParam: "",
    queryFn: ({ pageParam }) => api<ReelPage>(`/reels${pageParam ? `?after_post_id=${pageParam}` : ""}`),
    getNextPageParam: (last) => last.next ?? undefined,
  });
  const reels = useMemo(() => {
    const seen = new Set<string>();
    // A reel opened from Jelajah (?start=id) plays first.
    const first = startQ.data?.video ? [startQ.data] : [];
    return [...first, ...(q.data?.pages.flatMap((p) => p.reels) ?? [])].filter((r) => !seen.has(r.id) && !!seen.add(r.id));
  }, [q.data, startQ.data]);

  useEffect(() => {
    if (start && startQ.data?.video) {
      setActiveId(start);
      listRef.current?.scrollToOffset({ offset: 0, animated: false });
    }
  }, [start, t, startQ.data]);

  const onViewable = useRef(({ viewableItems }: { viewableItems: { item: unknown; isViewable: boolean }[] }) => {
    const first = viewableItems.find((v) => v.isViewable);
    if (first) setActiveId((first.item as Post).id);
  }).current;

  useEffect(() => {
    if (!activeId && reels.length && !(start && startQ.isLoading)) setActiveId(reels[0].id);
  }, [reels, activeId, start, startQ.isLoading]);

  const toggleMute = useCallback(() => setMuted((m) => !m), []);

  const uploadReel = () => setSheet(true);

  const uploadAsset = async (a: ImagePicker.ImagePickerAsset) => {
    setUploading(true);
    toast("Mengunggah reel...", "info");
    try {
      await upload("/posts", { text: "", privacy: "0" }, { video: { uri: a.uri, name: a.fileName || (a.mimeType === "video/quicktime" || a.uri.toLowerCase().endsWith(".mov") ? "reel.mov" : "reel.mp4"), mimeType: a.mimeType || (a.uri.toLowerCase().endsWith(".mov") ? "video/quicktime" : "video/mp4") } });
      toast("Reel dibagikan", "success");
      qc.invalidateQueries({ queryKey: ["reels"] });
      qc.invalidateQueries({ queryKey: ["feed"] });
      qc.invalidateQueries({ queryKey: ["popular-reels"] });
    } catch (e: any) {
      toast(e.message, "error");
    } finally {
      setUploading(false);
    }
  };

  if (mode === "writings") {
    return (
      <View style={{ flex: 1, backgroundColor: colors.surface }} testID="reels-screen">
        <View style={{ paddingTop: insets.top + 6, paddingHorizontal: 16, paddingBottom: 4, flexDirection: "row", alignItems: "center", gap: 18, backgroundColor: colors.surface }}>
          <ModeTab label="Reels" active={false} color={colors.onSurface} onPress={() => setMode("reels")} testID="reels-mode-reels" />
          <ModeTab label="Tulisan" active color={colors.onSurface} onPress={() => setMode("writings")} testID="reels-mode-writings" />
        </View>
        <WritingsView topInset={0} bottomInset={bottomChrome} />
      </View>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: BLACK }} testID="reels-screen" onLayout={(e) => setHeight(e.nativeEvent.layout.height)}>
      {q.isLoading || height === 0 ? (
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
          <ActivityIndicator color={WHITE} />
        </View>
      ) : q.isError ? (
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center", gap: 12, padding: 32 }} testID="reels-error">
          <Text style={{ color: WHITE, fontSize: 16, fontWeight: "600" }}>Gagal memuat reels</Text>
          <Pressable testID="reels-retry" onPress={() => q.refetch()} style={{ height: 44, paddingHorizontal: 24, borderRadius: 22, borderWidth: 1, borderColor: WHITE, justifyContent: "center" }}>
            <Text style={{ color: WHITE, fontWeight: "600" }}>Coba lagi</Text>
          </Pressable>
        </View>
      ) : reels.length === 0 ? (
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center", gap: 10, padding: 32 }} testID="reels-empty">
          <Ionicons name="film-outline" size={56} color={WHITE} />
          <Text style={{ color: WHITE, fontSize: 18, fontWeight: "700" }}>Belum ada reels</Text>
          <Text style={{ color: "rgba(255,255,255,0.7)", fontSize: 14, textAlign: "center" }}>Jadilah yang pertama membagikan video pendek di Gankku.</Text>
          <Pressable testID="reels-empty-upload" onPress={uploadReel} style={{ marginTop: 8, height: 44, paddingHorizontal: 24, borderRadius: 22, backgroundColor: WHITE, justifyContent: "center" }}>
            <Text style={{ color: BLACK, fontWeight: "700" }}>Unggah reel</Text>
          </Pressable>
        </View>
      ) : (
        <FlatList
          ref={listRef}
          testID="reels-list"
          data={reels}
          keyExtractor={(p) => p.id}
          renderItem={({ item }) => (
            <ReelItem post={item} active={focused && item.id === activeId} height={height} muted={muted} onToggleMute={toggleMute} bottomPad={bottomChrome} />
          )}
          pagingEnabled
          snapToInterval={height}
          decelerationRate="fast"
          showsVerticalScrollIndicator={false}
          getItemLayout={(_, index) => ({ length: height, offset: height * index, index })}
          onViewableItemsChanged={onViewable}
          viewabilityConfig={{ itemVisiblePercentThreshold: 60 }}
          windowSize={3}
          initialNumToRender={1}
          maxToRenderPerBatch={2}
          removeClippedSubviews
          onEndReached={() => q.hasNextPage && !q.isFetchingNextPage && q.fetchNextPage()}
          onEndReachedThreshold={1}
          onRefresh={() => { q.refetch(); }}
          refreshing={q.isRefetching && !q.isFetchingNextPage}
        />
      )}

      <View style={{ position: "absolute", left: 16, right: 8, top: insets.top + 6, flexDirection: "row", alignItems: "center" }} pointerEvents="box-none">
        <View style={{ flex: 1, flexDirection: "row", alignItems: "center", gap: 18 }}>
          <ModeTab label="Reels" active color={WHITE} onPress={() => setMode("reels")} testID="reels-mode-reels" />
          <ModeTab label="Tulisan" active={false} color={WHITE} onPress={() => setMode("writings")} testID="reels-mode-writings" />
        </View>
        <Pressable testID="reels-upload-button" onPress={uploadReel} disabled={uploading} style={{ width: 44, height: 44, alignItems: "center", justifyContent: "center" }} hitSlop={4}>
          {uploading ? <ActivityIndicator color={WHITE} /> : <Ionicons name="camera-outline" size={28} color={WHITE} />}
        </Pressable>
      </View>
      <ReelCreateSheet visible={sheet} onClose={() => setSheet(false)} onPicked={uploadAsset} />
    </View>
  );
}

function ModeTab({ label, active, color, onPress, testID }: { label: string; active: boolean; color: string; onPress: () => void; testID: string }) {
  return (
    <Pressable testID={testID} onPress={onPress} hitSlop={8} style={{ minHeight: 44, justifyContent: "center" }}>
      <Text style={{ color, opacity: active ? 1 : 0.55, fontSize: 22, fontWeight: "800" }}>{label}</Text>
      <View style={{ height: 3, borderRadius: 2, marginTop: 2, backgroundColor: active ? color : "transparent" }} />
    </Pressable>
  );
}
