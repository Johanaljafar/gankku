import Ionicons from "@react-native-vector-icons/ionicons";
import { useQuery } from "@tanstack/react-query";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { useRouter } from "expo-router";
import { Pressable, ScrollView, Text, View } from "react-native";

import { api, Post } from "@/src/api";
import { Avatar } from "@/src/components/avatar";
import { makeStyles, useTheme } from "@/src/theme";

const WHITE = "#FFFFFF"; // text over video thumbnails, same in every theme

/** "Reels Terpopuler" strip for Jelajah: most-liked reels first; tap plays it in the Reels tab. */
export function PopularReels() {
  const styles = useStyles();
  const { colors } = useTheme();
  const router = useRouter();
  const q = useQuery({ queryKey: ["popular-reels"], queryFn: () => api<{ reels: Post[] }>("/reels/popular") });
  const reels = q.data?.reels ?? [];
  if (!q.isLoading && reels.length === 0) return null;

  return (
    <View style={styles.wrap} testID="popular-reels">
      <View style={styles.head}>
        <Ionicons name="flame" size={18} color={colors.brandPrimary} />
        <Text style={styles.title}>Reels Terpopuler</Text>
        <View style={styles.flex} />
        <Pressable testID="popular-reels-see-all" onPress={() => router.push("/(tabs)/reels")} hitSlop={8} style={styles.seeAll}>
          <Text style={styles.seeAllText}>Lihat semua</Text>
        </Pressable>
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
        {q.isLoading
          ? [0, 1, 2].map((i) => <View key={i} style={[styles.card, styles.skeleton]} />)
          : reels.map((r, i) => (
              <Pressable
                key={r.id}
                testID={`popular-reel-${r.id}`}
                onPress={() => router.push({ pathname: "/(tabs)/reels", params: { start: r.id, t: String(Date.now()) } })}
                style={({ pressed }) => [styles.card, pressed && { opacity: 0.85 }]}
              >
                {r.video_thumb ? <Image source={{ uri: r.video_thumb }} style={styles.abs} contentFit="cover" /> : null}
                {!r.video_thumb && (
                  <View style={styles.noThumb}>
                    <Ionicons name="play-circle" size={40} color="rgba(255,255,255,0.8)" />
                  </View>
                )}
                <LinearGradient colors={["transparent", "rgba(0,0,0,0.7)"]} style={styles.abs} />
                <View style={styles.rank}>
                  <Text style={styles.rankText}>#{i + 1}</Text>
                </View>
                <View style={styles.bottom}>
                  <View style={styles.likes}>
                    <Ionicons name="heart" size={14} color={WHITE} />
                    <Text style={styles.white}>{r.reactions_count}</Text>
                  </View>
                  <View style={styles.author}>
                    <Avatar uri={r.author.avatar} name={r.author.name} size={20} />
                    <Text style={styles.white} numberOfLines={1}>{r.author.username || r.author.name}</Text>
                  </View>
                </View>
              </Pressable>
            ))}
      </ScrollView>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  wrap: { paddingBottom: 12 },
  head: { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 16, height: 40 },
  title: { fontSize: 16, fontWeight: "700", color: c.onSurface },
  flex: { flex: 1 },
  seeAll: { minHeight: 44, justifyContent: "center" },
  seeAllText: { fontSize: 14, fontWeight: "600", color: c.brandPrimary },
  row: { paddingHorizontal: 16, gap: 8 },
  card: { width: 118, height: 210, borderRadius: 12, overflow: "hidden", backgroundColor: "#111111", flexShrink: 0 },
  skeleton: { backgroundColor: c.surfaceTertiary },
  abs: { position: "absolute", left: 0, right: 0, top: 0, bottom: 0 },
  noThumb: { flex: 1, alignItems: "center", justifyContent: "center" },
  rank: { position: "absolute", top: 8, left: 8, backgroundColor: "rgba(0,0,0,0.55)", paddingHorizontal: 8, paddingVertical: 2, borderRadius: 10 },
  rankText: { color: WHITE, fontSize: 12, fontWeight: "800" },
  bottom: { position: "absolute", left: 8, right: 8, bottom: 8, gap: 6 },
  likes: { flexDirection: "row", alignItems: "center", gap: 4 },
  author: { flexDirection: "row", alignItems: "center", gap: 6 },
  white: { color: WHITE, fontSize: 12, fontWeight: "700", flexShrink: 1 },
}));
