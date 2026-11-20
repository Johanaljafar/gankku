import Ionicons from "@react-native-vector-icons/ionicons";
import { useQueryClient } from "@tanstack/react-query";
import * as Haptics from "expo-haptics";
import { Image } from "expo-image";
import { useVideoPlayer, VideoView } from "expo-video";
import { LinearGradient } from "expo-linear-gradient";
import { useRouter } from "expo-router";
import { memo, useEffect, useMemo, useRef, useState } from "react";
import { Modal, Platform, Pressable, Share, Text, View } from "react-native";
import Animated, { FadeIn, SlideInDown, useAnimatedStyle, useSharedValue, withSequence, withSpring, withTiming } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { api, Post, REACTIONS } from "@/src/api";
import { useAuth } from "@/src/auth";
import { Avatar } from "@/src/components/avatar";
import { EmbedPlayer } from "@/src/components/embed-player";
import { PollCard } from "@/src/components/poll-card";
import { SensitiveCover, useSensitive } from "@/src/components/sensitive";
import { useToast } from "@/src/components/toast";
import { makeStyles, useTheme } from "@/src/theme";
import { timeAgo } from "@/src/time";
import { findEmbed } from "@/src/utils/embeds";

const VERIFIED_BLUE = "#0095F6"; // verified badge, same in every theme
const STORY_GRADIENT = ["#FF8A1F", "#F0284A", "#8E2BB8"] as const; // logo gradient, same in every theme
const WHITE = "#FFFFFF"; // double-tap heart over photos
const tap = () => Platform.OS !== "web" && Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);

function DetailVideo({ uri }: { uri: string }) {
  const player = useVideoPlayer(uri, (p) => {
    p.loop = true;
    p.play();
  });
  return <VideoView player={player} style={{ width: "100%", aspectRatio: 9 / 16, maxHeight: 640, backgroundColor: "#000000" }} contentFit="contain" nativeControls />;
}

function PostCardBase({ post, detail = false }: { post: Post; detail?: boolean }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const toast = useToast();
  const qc = useQueryClient();
  const { userId } = useAuth();
  const [reaction, setReaction] = useState(post.is_reacted ? post.reaction_type || "1" : "");
  const [count, setCount] = useState(post.reactions_count);
  const [saved, setSaved] = useState(post.is_saved);
  const [picker, setPicker] = useState(false);
  const [sheet, setSheet] = useState<null | "share" | "menu" | "confirm">(null);
  const [shares, setShares] = useState(post.shares_count);
  const [expanded, setExpanded] = useState(detail);
  const [slide, setSlide] = useState(0);
  const [width, setWidth] = useState(0);
  const lastTap = useRef(0);
  const heart = useSharedValue(0);
  const heartStyle = useAnimatedStyle(() => ({ opacity: heart.value, transform: [{ scale: 0.6 + heart.value * 0.6 }] }));

  useEffect(() => {
    setReaction(post.is_reacted ? post.reaction_type || "1" : "");
    setCount(post.reactions_count);
    setSaved(post.is_saved);
  }, [post.is_reacted, post.reaction_type, post.reactions_count, post.is_saved]);

  const react = async (type: string) => {
    tap();
    setPicker(false);
    const prev = reaction;
    const prevCount = count;
    const next = prev === type ? "" : type;
    setReaction(next);
    setCount(Math.max(0, prevCount + (next && !prev ? 1 : !next && prev ? -1 : 0)));
    try {
      await api(`/posts/${post.id}/react`, { method: "POST", body: { reaction: next || null } });
    } catch (e: any) {
      setReaction(prev);
      setCount(prevCount);
      toast(e.message, "error");
    }
  };

  const onMediaPress = () => {
    const now = Date.now();
    if (now - lastTap.current < 300) {
      heart.value = withSequence(withSpring(1, { damping: 8 }), withTiming(1, { duration: 350 }), withTiming(0, { duration: 200 }));
      if (!reaction) react("1");
      else tap();
    }
    lastTap.current = now;
  };

  const toggleSave = async () => {
    tap();
    const next = !saved;
    setSaved(next);
    try {
      await api(`/posts/${post.id}/save`, { method: "POST" });
      qc.invalidateQueries({ queryKey: ["saved"] });
      toast(next ? "Disimpan ke koleksi" : "Dihapus dari koleksi", "info");
    } catch (e: any) {
      setSaved(!next);
      toast(e.message, "error");
    }
  };

  const shareTimeline = async () => {
    setSheet(null);
    try {
      await api(`/posts/${post.id}/share`, { method: "POST", body: {} });
      setShares((s) => s + 1);
      qc.invalidateQueries({ queryKey: ["feed"] });
      qc.invalidateQueries({ queryKey: ["user-posts"] });
      toast("Dibagikan ke linimasa Anda", "success");
    } catch (e: any) {
      toast(e.message, "error");
    }
  };

  const shareLink = async () => {
    setSheet(null);
    const url = post.url || `https://gankku.sbs/post/${post.id}`;
    try {
      await Share.share({ message: post.text ? `${post.text.slice(0, 120)}\n${url}` : url, url });
    } catch {
      // dismissed
    }
  };

  const remove = async () => {
    setSheet(null);
    try {
      await api(`/posts/${post.id}`, { method: "DELETE" });
      toast("Post dihapus", "success");
      qc.invalidateQueries({ queryKey: ["feed"] });
      qc.invalidateQueries({ queryKey: ["user-posts"] });
      qc.invalidateQueries({ queryKey: ["explore"] });
      if (detail) router.back();
    } catch (e: any) {
      toast(e.message, "error");
    }
  };

  const current = REACTIONS.find((r) => r.id === reaction);
  const openPost = () => !detail && router.push(`/post/${post.id}`);
  const openUser = () => post.author.id && router.push(`/user/${post.author.id}`);
  const isMine = post.author.id === userId;
  const hasMedia = post.images.length > 0 || !!post.video_thumb || !!post.video;
  const longText = post.text.length > 120;
  const embed = useMemo(() => (hasMedia ? null : findEmbed(post.text)), [hasMedia, post.text]);
  const sensitive = useSensitive(hasMedia ? [...post.images, post.video_thumb || post.video] : []);
  const [hidden, setHidden] = useState(false);

  const hide = async (next: boolean) => {
    setSheet(null);
    setHidden(next);
    try {
      await api(`/posts/${post.id}/hide`, { method: next ? "POST" : "DELETE" });
      if (next) toast("Postingan disembunyikan", "info");
    } catch (e: any) {
      setHidden(!next);
      toast(e.message, "error");
    }
  };

  if (hidden) {
    return (
      <View style={styles.hiddenRow} testID={`post-hidden-${post.id}`}>
        <Ionicons name="eye-off-outline" size={20} color={colors.muted} />
        <Text style={styles.hiddenText}>Postingan disembunyikan. Anda tidak akan melihatnya lagi.</Text>
        <Pressable testID={`post-unhide-${post.id}`} onPress={() => hide(false)} hitSlop={8} style={styles.undo}>
          <Text style={styles.undoText}>Urungkan</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <View style={styles.card} testID={`post-card-${post.id}`}>
      <View style={styles.header}>
        <Pressable onPress={openUser} testID={`post-author-${post.id}`} style={styles.authorRow} hitSlop={4}>
          <LinearGradient colors={STORY_GRADIENT} style={styles.ring} start={{ x: 0, y: 1 }} end={{ x: 1, y: 0 }}>
            <View style={styles.ringInner}>
              <Avatar uri={post.author.avatar} name={post.author.name} size={30} />
            </View>
          </LinearGradient>
          <Text style={styles.name} numberOfLines={1}>{post.author.username || post.author.name}</Text>
          {post.author.verified && <Ionicons name="checkmark-circle" size={14} color={VERIFIED_BLUE} />}
        </Pressable>
        <Pressable testID={`post-menu-button-${post.id}`} onPress={() => setSheet("menu")} style={styles.menuBtn} hitSlop={6}>
          <Ionicons name="ellipsis-horizontal" size={20} color={colors.onSurface} />
        </Pressable>
      </View>

      <SensitiveCover sensitive={sensitive} thumb={post.images[0] || post.video_thumb} testID={`post-sensitive-${post.id}`}>
      {post.video && detail ? (
        <DetailVideo uri={post.video} />
      ) : post.video && !post.images.length ? (
        <Pressable onPress={openPost} testID={`post-video-${post.id}`} style={styles.videoBox}>
          {post.video_thumb ? <Image source={{ uri: post.video_thumb }} style={styles.media} contentFit="cover" /> : null}
          <View style={styles.videoPlay}>
            <Ionicons name="play" size={40} color={WHITE} />
          </View>
        </Pressable>
      ) : hasMedia ? (
        <Pressable onPress={onMediaPress} testID={`post-media-${post.id}`} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
          {post.images.length > 1 && width > 0 ? (
            <Animated.ScrollView
              horizontal
              pagingEnabled
              showsHorizontalScrollIndicator={false}
              onMomentumScrollEnd={(e) => setSlide(Math.round(e.nativeEvent.contentOffset.x / width))}
            >
              {post.images.map((uri) => (
                <Image key={uri} source={{ uri }} style={[styles.media, { width }]} contentFit="cover" transition={200} />
              ))}
            </Animated.ScrollView>
          ) : (
            <Image source={{ uri: post.images[0] || post.video_thumb }} style={styles.media} contentFit="cover" transition={200} />
          )}
          {!!post.video && (
            <View style={styles.playBadge}>
              <Ionicons name="play" size={18} color={WHITE} />
            </View>
          )}
          {post.images.length > 1 && (
            <View style={styles.counter}>
              <Text style={styles.counterText}>{slide + 1}/{post.images.length}</Text>
            </View>
          )}
          <Animated.View pointerEvents="none" style={[styles.bigHeart, heartStyle]}>
            <Ionicons name="heart" size={96} color={WHITE} />
          </Animated.View>
        </Pressable>
      ) : null}
      </SensitiveCover>
      {embed && <EmbedPlayer embed={embed} maxHeight={detail ? 640 : 440} testID={`post-embed-${post.id}`} />}

      <View style={styles.actions}>
        <Pressable
          testID={`post-like-button-${post.id}`}
          onPress={() => react(reaction || "1")}
          onLongPress={() => {
            tap();
            setPicker(true);
          }}
          delayLongPress={250}
          style={styles.iconBtn}
          hitSlop={4}
        >
          {current && current.id !== "2" && current.id !== "1" ? (
            <Text style={styles.emoji}>{current.emoji}</Text>
          ) : (
            <Ionicons name={current ? "heart" : "heart-outline"} size={27} color={current ? colors.error : colors.onSurface} />
          )}
        </Pressable>
        <Pressable testID={`post-comment-button-${post.id}`} onPress={openPost} style={styles.iconBtn} hitSlop={4}>
          <Ionicons name="chatbubble-outline" size={24} color={colors.onSurface} style={styles.flipX} />
        </Pressable>
        <Pressable testID={`post-share-button-${post.id}`} onPress={() => setSheet("share")} style={styles.iconBtn} hitSlop={4}>
          <Ionicons name="paper-plane-outline" size={24} color={colors.onSurface} />
        </Pressable>
        <Pressable testID={`post-react-picker-button-${post.id}`} onPress={() => setPicker(true)} style={styles.iconBtn} hitSlop={4}>
          <Ionicons name="happy-outline" size={24} color={colors.onSurface} />
        </Pressable>
        <View style={styles.flex} />
        <Pressable testID={`post-save-button-${post.id}`} onPress={toggleSave} style={styles.iconBtn} hitSlop={4}>
          <Ionicons name={saved ? "bookmark" : "bookmark-outline"} size={24} color={colors.onSurface} />
        </Pressable>
      </View>

      <View style={styles.body}>
        {count > 0 && (
          <Text style={styles.likes} testID={`post-like-count-${post.id}`}>
            {count} suka{current ? ` · ${current.emoji} ${current.label}` : ""}
          </Text>
        )}
        {post.text ? (
          <Pressable onPress={() => (longText && !expanded ? setExpanded(true) : openPost())} testID={`post-caption-${post.id}`}>
            <Text style={[styles.caption, !hasMedia && styles.captionLarge]} numberOfLines={expanded ? undefined : hasMedia ? 2 : 6}>
              {hasMedia && <Text style={styles.bold}>{post.author.username || post.author.name} </Text>}
              {post.text}
            </Text>
            {longText && !expanded && <Text style={styles.muted}>selengkapnya</Text>}
          </Pressable>
        ) : null}
        {post.poll && <View style={styles.pollWrap}><PollCard poll={post.poll} postId={post.id} /></View>}
        {post.comments_count > 0 && !detail && (
          <Pressable onPress={openPost} testID={`post-view-comments-${post.id}`}>
            <Text style={styles.muted}>Lihat semua {post.comments_count} komentar</Text>
          </Pressable>
        )}
        <Text style={styles.time}>
          {timeAgo(post.time, post.time_text)}
          {shares > 0 ? ` · ${shares} dibagikan` : ""}
        </Text>
      </View>

      <Modal visible={picker} transparent animationType="none" onRequestClose={() => setPicker(false)}>
        <Pressable style={styles.backdrop} onPress={() => setPicker(false)} testID="reaction-picker-backdrop">
          <Animated.View entering={FadeIn.duration(150)} style={styles.picker} testID="reaction-picker">
            {REACTIONS.map((r) => (
              <Pressable key={r.id} testID={`reaction-option-${r.id}`} onPress={() => react(r.id)} style={[styles.reactBtn, reaction === r.id && styles.reactActive]}>
                <Text style={styles.reactEmoji}>{r.emoji}</Text>
                <Text style={styles.reactLabel}>{r.label}</Text>
              </Pressable>
            ))}
          </Animated.View>
        </Pressable>
      </Modal>

      <Modal visible={sheet !== null} transparent animationType="none" onRequestClose={() => setSheet(null)}>
        <Pressable style={[styles.backdrop, styles.sheetBackdrop]} onPress={() => setSheet(null)} testID="post-sheet-backdrop">
          <Animated.View entering={SlideInDown.duration(220)} style={[styles.sheet, { paddingBottom: insets.bottom + 16 }]} testID={sheet === "menu" ? "post-menu-sheet" : sheet === "confirm" ? "delete-confirm-sheet" : "share-sheet"}>
            <View style={styles.handle} />
            {sheet === "confirm" ? (
              <>
                <Text style={styles.sheetTitle}>Hapus post ini?</Text>
                <Text style={styles.confirmText}>Post akan dihapus dari Gankku dan tidak bisa dikembalikan.</Text>
                <SheetRow icon="trash-outline" label="Ya, hapus" onPress={remove} testID="confirm-delete-option" danger />
                <SheetRow icon="close-outline" label="Batal" onPress={() => setSheet(null)} testID="cancel-delete-option" />
              </>
            ) : sheet === "share" ? (
              <>
                <Text style={styles.sheetTitle}>Bagikan</Text>
                <SheetRow icon="repeat-outline" label="Bagikan ke linimasa saya" onPress={shareTimeline} testID="share-timeline-option" />
                <SheetRow icon="share-social-outline" label="Kirim tautan ke aplikasi lain" onPress={shareLink} testID="share-link-option" />
              </>
            ) : (
              <>
                <SheetRow icon={saved ? "bookmark" : "bookmark-outline"} label={saved ? "Hapus dari koleksi" : "Simpan"} onPress={() => { setSheet(null); toggleSave(); }} testID="menu-save-option" />
                <SheetRow icon="link-outline" label="Bagikan tautan" onPress={shareLink} testID="menu-link-option" />
                {!detail && <SheetRow icon="open-outline" label="Buka post" onPress={() => { setSheet(null); openPost(); }} testID="menu-open-option" />}
                {!isMine && <SheetRow icon="eye-off-outline" label="Sembunyikan postingan" onPress={() => hide(true)} testID="menu-hide-option" />}
                {isMine && <SheetRow icon="trash-outline" label="Hapus post" onPress={() => setSheet("confirm")} testID="menu-delete-option" danger />}
              </>
            )}
          </Animated.View>
        </Pressable>
      </Modal>
    </View>
  );
}

function SheetRow({ icon, label, onPress, testID, danger }: { icon: React.ComponentProps<typeof Ionicons>["name"]; label: string; onPress: () => void; testID: string; danger?: boolean }) {
  const styles = useStyles();
  const { colors } = useTheme();
  return (
    <Pressable testID={testID} onPress={onPress} style={({ pressed }) => [styles.sheetRow, pressed && { opacity: 0.6 }]}>
      <Ionicons name={icon} size={22} color={danger ? colors.error : colors.onSurface} />
      <Text style={[styles.sheetText, danger && { color: colors.error }]}>{label}</Text>
    </Pressable>
  );
}

export const PostCard = memo(PostCardBase);

const useStyles = makeStyles((c) => ({
  card: { backgroundColor: c.surface, paddingBottom: 16 },
  flex: { flex: 1 },
  header: { flexDirection: "row", alignItems: "center", paddingLeft: 12, paddingRight: 4, height: 56 },
  authorRow: { flexDirection: "row", alignItems: "center", gap: 10, flex: 1 },
  ring: { width: 38, height: 38, borderRadius: 19, alignItems: "center", justifyContent: "center" },
  ringInner: { width: 35, height: 35, borderRadius: 18, backgroundColor: c.surface, alignItems: "center", justifyContent: "center" },
  name: { fontSize: 14, fontWeight: "700", color: c.onSurface, flexShrink: 1 },
  menuBtn: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  media: { width: "100%", aspectRatio: 1, backgroundColor: c.surfaceTertiary },
  videoBox: { width: "100%", aspectRatio: 1, backgroundColor: "#000000", alignItems: "center", justifyContent: "center" },
  videoPlay: { position: "absolute", width: 72, height: 72, borderRadius: 36, backgroundColor: "rgba(0,0,0,0.45)", alignItems: "center", justifyContent: "center" },
  playBadge: { position: "absolute", top: 12, right: 12 },
  counter: { position: "absolute", top: 12, right: 12, backgroundColor: "rgba(0,0,0,0.6)", paddingHorizontal: 10, paddingVertical: 4, borderRadius: 12 },
  counterText: { color: WHITE, fontSize: 12, fontWeight: "600" },
  bigHeart: { position: "absolute", left: 0, right: 0, top: 0, bottom: 0, alignItems: "center", justifyContent: "center" },
  actions: { flexDirection: "row", alignItems: "center", paddingHorizontal: 4, height: 48 },
  iconBtn: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  flipX: { transform: [{ scaleX: -1 }] },
  emoji: { fontSize: 24 },
  body: { paddingHorizontal: 14, gap: 4 },
  likes: { fontSize: 14, fontWeight: "700", color: c.onSurface },
  caption: { fontSize: 14, lineHeight: 20, color: c.onSurface },
  captionLarge: { fontSize: 16, lineHeight: 23 },
  bold: { fontWeight: "700" },
  muted: { fontSize: 14, color: c.muted },
  time: { fontSize: 12, color: c.muted, marginTop: 2 },
  backdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.35)", alignItems: "center", justifyContent: "center", padding: 16 },
  sheetBackdrop: { justifyContent: "flex-end", padding: 0 },
  picker: { flexDirection: "row", backgroundColor: c.surface, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 8, gap: 2 },
  reactBtn: { alignItems: "center", width: 52, paddingVertical: 4, borderRadius: 16 },
  reactActive: { backgroundColor: c.brandTertiary },
  reactEmoji: { fontSize: 28 },
  reactLabel: { fontSize: 10, color: c.muted, marginTop: 2 },
  sheet: { alignSelf: "stretch", backgroundColor: c.surface, borderTopLeftRadius: 20, borderTopRightRadius: 20, paddingHorizontal: 16, paddingTop: 8 },
  handle: { alignSelf: "center", width: 40, height: 4, borderRadius: 2, backgroundColor: c.border, marginBottom: 12 },
  sheetTitle: { fontSize: 17, fontWeight: "700", color: c.onSurface, marginBottom: 8, textAlign: "center" },
  confirmText: { fontSize: 14, color: c.muted, textAlign: "center", marginBottom: 8 },
  sheetRow: { flexDirection: "row", alignItems: "center", gap: 14, minHeight: 52 },
  sheetText: { fontSize: 15, color: c.onSurface },
  pollWrap: { marginHorizontal: -14, marginTop: 4 },
  hiddenRow: { flexDirection: "row", alignItems: "center", gap: 10, padding: 16, backgroundColor: c.surfaceSecondary, marginVertical: 4 },
  hiddenText: { flex: 1, fontSize: 13, color: c.muted },
  undo: { minHeight: 44, justifyContent: "center" },
  undoText: { fontSize: 14, fontWeight: "700", color: c.brandPrimary },
}));
