import Ionicons from "@react-native-vector-icons/ionicons";
import { useQuery } from "@tanstack/react-query";
import * as ImagePicker from "expo-image-picker";
import { LinearGradient } from "expo-linear-gradient";
import { useRouter } from "expo-router";
import { useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, Text, View } from "react-native";

import { api, StoryGroup, upload, User } from "@/src/api";
import { useAuth } from "@/src/auth";
import { Avatar } from "@/src/components/avatar";
import { useToast } from "@/src/components/toast";
import { makeStyles, useTheme } from "@/src/theme";

export const STORY_GRADIENT = ["#FF8A1F", "#F0284A", "#8E2BB8"] as const; // logo gradient, same in every theme

export function StoriesBar() {
  const styles = useStyles();
  const { colors } = useTheme();
  const router = useRouter();
  const toast = useToast();
  const { userId } = useAuth();
  const [uploading, setUploading] = useState(false);
  const q = useQuery({ queryKey: ["stories"], queryFn: () => api<{ stories: StoryGroup[] }>("/stories") });
  const meQ = useQuery({ queryKey: ["user", userId], queryFn: () => api<User>(`/users/${userId}`), enabled: !!userId });
  const groups = q.data?.stories ?? [];
  const mine = groups.find((g) => g.user.id === userId);
  const others = groups.filter((g) => g.user.id !== userId);

  const addStory = async () => {
    const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images", "videos"], quality: 0.8, videoMaxDuration: 30 });
    if (res.canceled || !res.assets[0]) return;
    const a = res.assets[0];
    const isVideo = a.type === "video";
    setUploading(true);
    try {
      await upload("/stories", {}, {
        file: { uri: a.uri, name: a.fileName || (isVideo ? "story.mp4" : "story.jpg"), mimeType: a.mimeType || (isVideo ? "video/mp4" : "image/jpeg") },
      });
      toast("Story dibagikan", "success");
      q.refetch();
    } catch (e: any) {
      toast(e.message, "error");
    } finally {
      setUploading(false);
    }
  };

  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row} style={styles.bar} testID="stories-bar">
      <View style={styles.item}>
        <Pressable
          testID="story-add-button"
          onPress={() => (mine ? router.push(`/story/${userId}`) : addStory())}
          onLongPress={addStory}
          style={styles.ringWrap}
        >
          {mine ? (
            <LinearGradient colors={STORY_GRADIENT} style={styles.ring} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }}>
              <View style={styles.inner}>
                <Avatar uri={meQ.data?.avatar} name={meQ.data?.name} size={60} />
              </View>
            </LinearGradient>
          ) : (
            <View style={[styles.ring, styles.addRing]}>
              <View style={styles.inner}>
                {meQ.data ? <Avatar uri={meQ.data.avatar} name={meQ.data.name} size={60} /> : <Ionicons name="person" size={28} color={colors.muted} />}
              </View>
            </View>
          )}
          {uploading && (
            <View style={styles.loading}>
              <ActivityIndicator color={colors.onBrandPrimary} />
            </View>
          )}
          {(
            <Pressable testID="story-add-more-button" onPress={addStory} style={styles.plus} hitSlop={6}>
              <Ionicons name="add" size={14} color={colors.onBrandPrimary} />
            </Pressable>
          )}
        </Pressable>
        <Text style={styles.label} numberOfLines={1}>Story Anda</Text>
      </View>

      {others.map((g) => (
        <Pressable key={g.user.id} testID={`story-user-${g.user.id}`} onPress={() => router.push(`/story/${g.user.id}`)} style={styles.item}>
          <LinearGradient colors={STORY_GRADIENT} style={styles.ring} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }}>
            <View style={styles.inner}>
              <Avatar uri={g.user.avatar} name={g.user.name} size={60} />
            </View>
          </LinearGradient>
          <Text style={styles.label} numberOfLines={1}>{g.user.name}</Text>
        </Pressable>
      ))}
    </ScrollView>
  );
}

const useStyles = makeStyles((c) => ({
  bar: { borderBottomWidth: 1, borderBottomColor: c.divider, backgroundColor: c.surface },
  row: { paddingHorizontal: 12, paddingVertical: 12, gap: 12 },
  item: { width: 72, alignItems: "center", flexShrink: 0 },
  ringWrap: {},
  ring: { width: 70, height: 70, borderRadius: 35, padding: 3, alignItems: "center", justifyContent: "center" },
  addRing: { padding: 2 },
  inner: { width: 62, height: 62, borderRadius: 31, backgroundColor: c.surface, alignItems: "center", justifyContent: "center", overflow: "hidden", borderWidth: 2, borderColor: c.surface },
  thumb: { width: "100%", height: "100%" },
  loading: { position: "absolute", left: 0, top: 0, right: 0, bottom: 0, borderRadius: 35, backgroundColor: c.surfaceInverse, opacity: 0.7, alignItems: "center", justifyContent: "center" },
  plus: { position: "absolute", right: 0, bottom: 0, width: 22, height: 22, borderRadius: 11, backgroundColor: c.brandPrimary, alignItems: "center", justifyContent: "center", borderWidth: 2, borderColor: c.surface },
  label: { fontSize: 12, color: c.onSurface, marginTop: 6, maxWidth: 72 },
}));
