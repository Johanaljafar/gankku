import Ionicons from "@react-native-vector-icons/ionicons";
import { Image } from "expo-image";
import { useRouter } from "expo-router";
import { Pressable, Text, useWindowDimensions, View } from "react-native";

import { Post } from "@/src/api";
import { makeStyles, useTheme } from "@/src/theme";

export const GRID_GAP = 2;

export function useTileSize() {
  const { width } = useWindowDimensions();
  return Math.floor((Math.min(width, 600) - GRID_GAP * 2) / 3);
}

/** Square Instagram-style grid tile; text-only posts show their text. */
export function PostTile({ post, size }: { post: Post; size: number }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const router = useRouter();
  const thumb = post.images[0] || post.video_thumb;
  return (
    <Pressable
      testID={`post-tile-${post.id}`}
      onPress={() => router.push(`/post/${post.id}`)}
      style={({ pressed }) => [{ width: size, height: size }, styles.tile, pressed && { opacity: 0.8 }]}
    >
      {thumb ? (
        <Image source={{ uri: thumb }} style={styles.img} contentFit="cover" transition={150} />
      ) : post.video ? (
        <View style={styles.videoTile}>
          <Ionicons name="film-outline" size={28} color={colors.onSurfaceInverse} />
        </View>
      ) : (
        <View style={styles.textTile}>
          <Text style={styles.text} numberOfLines={5}>{post.text}</Text>
        </View>
      )}
      {post.images.length > 1 && <Ionicons name="copy" size={16} color={colors.onSurfaceInverse} style={styles.badge} />}
      {!!post.video && <Ionicons name="play" size={18} color={colors.onSurfaceInverse} style={styles.badge} />}
    </Pressable>
  );
}

const useStyles = makeStyles((c) => ({
  tile: { backgroundColor: c.surfaceTertiary, overflow: "hidden" },
  img: { width: "100%", height: "100%" },
  videoTile: { flex: 1, backgroundColor: c.surfaceInverse, alignItems: "center", justifyContent: "center" },
  textTile: { flex: 1, backgroundColor: c.brandTertiary, padding: 10, justifyContent: "center" },
  text: { fontSize: 13, lineHeight: 18, color: c.onBrandTertiary, fontWeight: "600" },
  badge: { position: "absolute", top: 8, right: 8 },
}));
