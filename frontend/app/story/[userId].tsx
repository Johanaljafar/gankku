import Ionicons from "@react-native-vector-icons/ionicons";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Image } from "expo-image";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useVideoPlayer, VideoView } from "expo-video";
import { useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Pressable, Text, View } from "react-native";
import Animated, { cancelAnimation, Easing, runOnJS, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { api, Story, StoryGroup } from "@/src/api";
import { useAuth } from "@/src/auth";
import { Avatar } from "@/src/components/avatar";
import { useToast } from "@/src/components/toast";
import { makeStyles } from "@/src/theme";
import { timeAgo } from "@/src/time";

const IMAGE_MS = 5000;
const VIDEO_MS = 15000;
const WHITE = "#FFFFFF"; // story viewer is always dark, text stays white

function StoryVideo({ uri }: { uri: string }) {
  const player = useVideoPlayer(uri, (p) => {
    p.play();
  });
  const styles = useStyles();
  return <VideoView player={player} style={styles.media} contentFit="contain" nativeControls={false} />;
}

export default function StoryViewer() {
  const { userId: storyUserId } = useLocalSearchParams<{ userId: string }>();
  const styles = useStyles();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const toast = useToast();
  const qc = useQueryClient();
  const { userId } = useAuth();
  const q = useQuery({ queryKey: ["stories"], queryFn: () => api<{ stories: StoryGroup[] }>("/stories") });
  const groups = useMemo(() => q.data?.stories ?? [], [q.data]);
  const [groupIdx, setGroupIdx] = useState<number | null>(null);
  const [idx, setIdx] = useState(0);
  const [loaded, setLoaded] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const progress = useSharedValue(0);
  const paused = useRef(false);

  useEffect(() => {
    if (groupIdx === null && groups.length) {
      const i = groups.findIndex((g) => g.user.id === storyUserId);
      setGroupIdx(i >= 0 ? i : 0);
    }
  }, [groups, groupIdx, storyUserId]);

  const close = () => (router.canGoBack() ? router.back() : router.replace("/(tabs)"));
  const group = groupIdx !== null ? groups[groupIdx] : undefined;
  const story: Story | undefined = group?.stories[idx];

  const next = () => {
    if (!group || groupIdx === null) return;
    if (idx < group.stories.length - 1) setIdx(idx + 1);
    else if (groupIdx < groups.length - 1) {
      setGroupIdx(groupIdx + 1);
      setIdx(0);
    } else close();
  };
  const prev = () => {
    if (groupIdx === null) return;
    if (idx > 0) setIdx(idx - 1);
    else if (groupIdx > 0) {
      setGroupIdx(groupIdx - 1);
      setIdx(0);
    }
  };

  useEffect(() => {
    setLoaded(false);
    progress.value = 0;
  }, [story?.id, progress]);

  useEffect(() => {
    if (!story || (story.type === "image" && !loaded) || confirm) return;
    const total = story.type === "video" ? VIDEO_MS : IMAGE_MS;
    progress.value = withTiming(1, { duration: Math.max(0, (1 - progress.value) * total), easing: Easing.linear }, (done) => {
      if (done) runOnJS(next)();
    });
    return () => cancelAnimation(progress);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [story?.id, loaded, confirm]);

  const bar = useAnimatedStyle(() => ({ width: `${progress.value * 100}%` }));

  const remove = async () => {
    if (!story) return;
    try {
      await api(`/stories/${story.id}`, { method: "DELETE" });
      toast("Story dihapus", "success");
      await qc.invalidateQueries({ queryKey: ["stories"] });
      close();
    } catch (e: any) {
      toast(e.message, "error");
    }
  };

  if (!group || !story) {
    return (
      <View style={[styles.root, styles.center]} testID="story-viewer-screen">
        <Text style={styles.white}>{q.isLoading ? "Memuat..." : "Story tidak tersedia"}</Text>
        <Pressable testID="story-close-button" onPress={close} style={[styles.close, { top: insets.top + 12 }]}>
          <Ionicons name="close" size={28} color={WHITE} />
        </Pressable>
      </View>
    );
  }

  return (
    <View style={styles.root} testID="story-viewer-screen">
      {story.type === "video" ? (
        <StoryVideo key={story.id} uri={story.media} />
      ) : (
        <>
          {!loaded && <ActivityIndicator style={styles.spinner} color={WHITE} size="large" />}
        <Image source={{ uri: story.media }} style={styles.media} contentFit="contain" transition={150} onLoad={() => setLoaded(true)} onError={() => setLoaded(true)} />
        </>
      )}

      <View style={styles.tapRow}>
        <Pressable testID="story-prev" style={styles.flex} onPress={prev} />
        <Pressable
          testID="story-next"
          style={styles.flex}
          onPress={next}
          onLongPress={() => {
            paused.current = true;
            cancelAnimation(progress);
          }}
          onPressOut={() => {
            if (paused.current) {
              paused.current = false;
              const remaining = (1 - progress.value) * (story.type === "video" ? VIDEO_MS : IMAGE_MS);
              progress.value = withTiming(1, { duration: remaining, easing: Easing.linear }, (done) => {
                if (done) runOnJS(next)();
              });
            }
          }}
        />
      </View>

      <View style={[styles.top, { paddingTop: insets.top + 8 }]} pointerEvents="box-none">
        <View style={styles.bars}>
          {group.stories.map((s, i) => (
            <View key={s.id} style={styles.track}>
              {i < idx ? <View style={[styles.fill, { width: "100%" }]} /> : i === idx ? <Animated.View style={[styles.fill, bar]} /> : null}
            </View>
          ))}
        </View>
        <View style={styles.userRow}>
          <Pressable style={styles.userInfo} onPress={() => router.replace(`/user/${group.user.id}`)} testID="story-user-link">
            <Avatar uri={group.user.avatar} name={group.user.name} size={36} />
            <View>
              <Text style={styles.name}>{group.user.name}</Text>
              <Text style={styles.time}>{timeAgo(story.time)}</Text>
            </View>
          </Pressable>
          {group.user.id === userId && (
            <Pressable testID="story-delete-button" onPress={() => { cancelAnimation(progress); setConfirm(true); }} style={styles.iconBtn} hitSlop={6}>
              <Ionicons name="trash-outline" size={22} color={WHITE} />
            </Pressable>
          )}
          <Pressable testID="story-close-button" onPress={close} style={styles.iconBtn} hitSlop={6}>
            <Ionicons name="close" size={28} color={WHITE} />
          </Pressable>
        </View>
      </View>

      {confirm && (
        <View style={styles.confirmWrap} testID="story-delete-confirm">
          <View style={styles.confirmBox}>
            <Text style={styles.confirmTitle}>Hapus story ini?</Text>
            <View style={styles.confirmRow}>
              <Pressable testID="story-delete-cancel" onPress={() => setConfirm(false)} style={styles.confirmBtn}>
                <Text style={styles.white}>Batal</Text>
              </Pressable>
              <Pressable testID="story-delete-confirm-button" onPress={remove} style={[styles.confirmBtn, styles.confirmDanger]}>
                <Text style={[styles.white, { fontWeight: "700" }]}>Hapus</Text>
              </Pressable>
            </View>
          </View>
        </View>
      )}

      {(story.description || group.user.id === userId) && (
        <View style={[styles.bottom, { paddingBottom: insets.bottom + 16 }]} pointerEvents="none">
          {story.description ? <Text style={styles.caption}>{story.description}</Text> : null}
          {group.user.id === userId ? (
            <View style={styles.views}>
              <Ionicons name="eye-outline" size={16} color={WHITE} />
              <Text style={styles.white}>{story.view_count} dilihat</Text>
            </View>
          ) : null}
        </View>
      )}
    </View>
  );
}

const useStyles = makeStyles(() => ({
  root: { flex: 1, backgroundColor: "#000000" },
  center: { alignItems: "center", justifyContent: "center" },
  flex: { flex: 1 },
  media: { position: "absolute", left: 0, right: 0, top: 0, bottom: 0 },
  tapRow: { position: "absolute", left: 0, right: 0, top: 0, bottom: 0, flexDirection: "row" },
  top: { position: "absolute", left: 0, right: 0, top: 0, paddingHorizontal: 12 },
  bars: { flexDirection: "row", gap: 4 },
  track: { flex: 1, height: 3, borderRadius: 2, backgroundColor: "rgba(255,255,255,0.35)", overflow: "hidden" },
  fill: { height: 3, backgroundColor: WHITE },
  userRow: { flexDirection: "row", alignItems: "center", marginTop: 12, gap: 4 },
  userInfo: { flex: 1, flexDirection: "row", alignItems: "center", gap: 10 },
  name: { color: WHITE, fontWeight: "700", fontSize: 15 },
  time: { color: "rgba(255,255,255,0.8)", fontSize: 12 },
  iconBtn: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  close: { position: "absolute", right: 12, width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  bottom: { position: "absolute", left: 0, right: 0, bottom: 0, paddingHorizontal: 16, gap: 8 },
  caption: { color: WHITE, fontSize: 16, lineHeight: 22, textAlign: "center" },
  views: { flexDirection: "row", alignItems: "center", gap: 6, alignSelf: "center" },
  white: { color: WHITE, fontSize: 14 },
  spinner: { position: "absolute", alignSelf: "center", top: "48%" },
  confirmWrap: { position: "absolute", left: 0, right: 0, top: 0, bottom: 0, backgroundColor: "rgba(0,0,0,0.55)", alignItems: "center", justifyContent: "center", padding: 32 },
  confirmBox: { backgroundColor: "#262626", borderRadius: 16, padding: 20, alignSelf: "stretch", gap: 16 },
  confirmTitle: { color: WHITE, fontSize: 17, fontWeight: "700", textAlign: "center" },
  confirmRow: { flexDirection: "row", gap: 12 },
  confirmBtn: { flex: 1, height: 44, borderRadius: 10, alignItems: "center", justifyContent: "center", backgroundColor: "#3A3A3C" },
  confirmDanger: { backgroundColor: "#FF3B30" },
}));
