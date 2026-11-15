import Ionicons from "@react-native-vector-icons/ionicons";
import * as Haptics from "expo-haptics";
import { Image } from "expo-image";
import { useRouter } from "expo-router";
import { memo, useEffect, useState } from "react";
import { Platform, Pressable, Text, View } from "react-native";

import { api, Post } from "@/src/api";
import { Avatar } from "@/src/components/avatar";
import { useToast } from "@/src/components/toast";
import { makeStyles, useTheme } from "@/src/theme";
import { timeAgo } from "@/src/time";

function PostCardBase({ post, detail = false }: { post: Post; detail?: boolean }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const router = useRouter();
  const toast = useToast();
  const [liked, setLiked] = useState(post.is_reacted);
  const [count, setCount] = useState(post.reactions_count);
  useEffect(() => {
    setLiked(post.is_reacted);
    setCount(post.reactions_count);
  }, [post.is_reacted, post.reactions_count]);

  const toggleLike = async () => {
    if (Platform.OS !== "web") Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    const next = !liked;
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

  const openPost = () => !detail && router.push(`/post/${post.id}`);
  const openUser = () => post.author.id && router.push(`/user/${post.author.id}`);

  return (
    <View style={styles.card} testID={`post-card-${post.id}`}>
      <View style={styles.header}>
        <Pressable onPress={openUser} testID={`post-author-${post.id}`} style={styles.authorRow} hitSlop={4}>
          <Avatar uri={post.author.avatar} name={post.author.name} size={42} />
          <View style={styles.authorText}>
            <View style={styles.nameRow}>
              <Text style={styles.name} numberOfLines={1}>{post.author.name}</Text>
              {post.author.verified && <Ionicons name="checkmark-circle" size={15} color={colors.brandPrimary} />}
            </View>
            <Text style={styles.time}>{timeAgo(post.time, post.time_text)}</Text>
          </View>
        </Pressable>
      </View>

      <Pressable onPress={openPost} disabled={detail} testID={`post-open-${post.id}`}>
        {post.text ? (
          <Text style={[styles.text, detail && styles.textDetail]} numberOfLines={detail ? undefined : 8}>
            {post.text}
          </Text>
        ) : null}
        {post.images.length > 0 && (
          <View style={styles.imageWrap}>
            <Image source={{ uri: post.images[0] }} style={styles.image} contentFit="cover" transition={200} />
            {post.images.length > 1 && (
              <View style={styles.moreBadge}>
                <Ionicons name="images-outline" size={14} color={colors.onSurfaceInverse} />
                <Text style={styles.moreText}>+{post.images.length - 1}</Text>
              </View>
            )}
          </View>
        )}
      </Pressable>

      <View style={styles.actions}>
        <Pressable testID={`post-like-button-${post.id}`} onPress={toggleLike} style={styles.action} hitSlop={6}>
          <Ionicons name={liked ? "heart" : "heart-outline"} size={22} color={liked ? colors.error : colors.muted} />
          <Text style={[styles.actionText, liked && { color: colors.error }]} testID={`post-like-count-${post.id}`}>{count}</Text>
        </Pressable>
        <Pressable testID={`post-comment-button-${post.id}`} onPress={openPost} style={styles.action} hitSlop={6}>
          <Ionicons name="chatbubble-outline" size={20} color={colors.muted} />
          <Text style={styles.actionText}>{post.comments_count}</Text>
        </Pressable>
      </View>
    </View>
  );
}

export const PostCard = memo(PostCardBase);

const useStyles = makeStyles((c) => ({
  card: { backgroundColor: c.surface, paddingVertical: 16, borderBottomWidth: 8, borderBottomColor: c.surfaceSecondary },
  header: { paddingHorizontal: 16, flexDirection: "row", alignItems: "center" },
  authorRow: { flexDirection: "row", alignItems: "center", gap: 12, flex: 1 },
  authorText: { flex: 1 },
  nameRow: { flexDirection: "row", alignItems: "center", gap: 4 },
  name: { fontSize: 15, fontWeight: "600", color: c.onSurface, flexShrink: 1 },
  time: { fontSize: 12, color: c.muted, marginTop: 2 },
  text: { fontSize: 15, lineHeight: 22, color: c.onSurface, paddingHorizontal: 16, marginTop: 12 },
  textDetail: { fontSize: 16, lineHeight: 24 },
  imageWrap: { marginTop: 12 },
  image: { width: "100%", aspectRatio: 4 / 3, backgroundColor: c.surfaceTertiary },
  moreBadge: {
    position: "absolute",
    right: 12,
    bottom: 12,
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: c.surfaceInverse,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 999,
  },
  moreText: { color: c.onSurfaceInverse, fontSize: 12, fontWeight: "600" },
  actions: { flexDirection: "row", paddingHorizontal: 8, marginTop: 8 },
  action: { flexDirection: "row", alignItems: "center", gap: 6, minHeight: 44, paddingHorizontal: 8, marginRight: 8 },
  actionText: { fontSize: 14, color: c.muted, fontWeight: "500" },
}));
