import Ionicons from "@react-native-vector-icons/ionicons";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import { ActivityIndicator, FlatList, Pressable, Text, TextInput, View } from "react-native";
import { KeyboardStickyView } from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { api, Comment, Post } from "@/src/api";
import { Avatar } from "@/src/components/avatar";
import { PostCard } from "@/src/components/post-card";
import { EmptyState, ErrorState, LoadingState } from "@/src/components/state-views";
import { useToast } from "@/src/components/toast";
import { makeStyles, useTheme } from "@/src/theme";
import { timeAgo } from "@/src/time";

export default function PostDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const styles = useStyles();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const toast = useToast();
  const qc = useQueryClient();
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);

  const postQ = useQuery({ queryKey: ["post", id], queryFn: () => api<Post>(`/posts/${id}`) });
  const commentsQ = useQuery({ queryKey: ["comments", id], queryFn: () => api<{ comments: Comment[] }>(`/posts/${id}/comments`) });

  const send = async () => {
    if (!text.trim()) return;
    setSending(true);
    try {
      await api(`/posts/${id}/comments`, { method: "POST", body: { text: text.trim() } });
      setText("");
      commentsQ.refetch();
      postQ.refetch();
      qc.invalidateQueries({ queryKey: ["feed"] });
    } catch (e: any) {
      toast(e.message, "error");
    } finally {
      setSending(false);
    }
  };

  return (
    <View style={styles.root} testID="post-detail-screen">
      <View style={[styles.header, { paddingTop: insets.top + 4 }]}>
        <Pressable testID="post-detail-back-button" onPress={() => (router.canGoBack() ? router.back() : router.replace("/(tabs)"))} style={styles.back} hitSlop={6}>
          <Ionicons name="chevron-back" size={26} color={colors.onSurface} />
        </Pressable>
        <Text style={styles.headerTitle}>Post</Text>
        <View style={styles.back} />
      </View>

      {postQ.isLoading ? (
        <LoadingState />
      ) : postQ.isError || !postQ.data ? (
        <ErrorState testID="post-detail-error" message={(postQ.error as Error)?.message ?? ""} onRetry={() => postQ.refetch()} />
      ) : (
        <FlatList
          testID="comments-list"
          data={commentsQ.data?.comments ?? []}
          keyExtractor={(c) => c.id}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ paddingBottom: 24 }}
          ListHeaderComponent={
            <View>
              <PostCard post={postQ.data} detail />
              <Text style={styles.sectionTitle}>Komentar</Text>
            </View>
          }
          renderItem={({ item }) => (
            <View style={styles.comment} testID={`comment-item-${item.id}`}>
              <Pressable onPress={() => item.author.id && router.push(`/user/${item.author.id}`)}>
                <Avatar uri={item.author.avatar} name={item.author.name} size={34} />
              </Pressable>
              <View style={styles.bubbleWrap}>
                <View style={styles.bubble}>
                  <Text style={styles.cName}>{item.author.name}</Text>
                  <Text style={styles.cText}>{item.text}</Text>
                </View>
                <Text style={styles.cTime}>{timeAgo(item.time)}</Text>
              </View>
            </View>
          )}
          ListEmptyComponent={
            commentsQ.isLoading ? <LoadingState /> : <EmptyState testID="comments-empty" icon="chatbubbles-outline" title="Belum ada komentar" subtitle="Jadilah yang pertama berkomentar." />
          }
        />
      )}

      <KeyboardStickyView offset={{ closed: 0, opened: insets.bottom }}>
        <View style={[styles.inputBar, { paddingBottom: insets.bottom + 8 }]}>
          <TextInput
            testID="comment-input"
            value={text}
            onChangeText={setText}
            placeholder="Tulis komentar..."
            placeholderTextColor={colors.muted}
            style={styles.input}
            multiline
          />
          <Pressable testID="comment-send-button" onPress={send} disabled={sending || !text.trim()} style={[styles.send, (!text.trim() || sending) && { opacity: 0.5 }]}>
            {sending ? <ActivityIndicator color={colors.onBrandPrimary} size="small" /> : <Ionicons name="send" size={18} color={colors.onBrandPrimary} />}
          </Pressable>
        </View>
      </KeyboardStickyView>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  root: { flex: 1, backgroundColor: c.surface },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 8, paddingBottom: 8, borderBottomWidth: 1, borderBottomColor: c.divider },
  back: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  headerTitle: { fontSize: 17, fontWeight: "600", color: c.onSurface },
  sectionTitle: { fontSize: 16, fontWeight: "700", color: c.onSurface, paddingHorizontal: 16, paddingTop: 16, paddingBottom: 8 },
  comment: { flexDirection: "row", gap: 10, paddingHorizontal: 16, paddingVertical: 6 },
  bubbleWrap: { flex: 1 },
  bubble: { backgroundColor: c.surfaceSecondary, borderRadius: 16, paddingHorizontal: 12, paddingVertical: 8, alignSelf: "flex-start", maxWidth: "100%" },
  cName: { fontSize: 13, fontWeight: "700", color: c.onSurface },
  cText: { fontSize: 14, color: c.onSurface, marginTop: 2, lineHeight: 20 },
  cTime: { fontSize: 11, color: c.muted, marginTop: 4, marginLeft: 12 },
  inputBar: { flexDirection: "row", alignItems: "flex-end", gap: 8, paddingHorizontal: 12, paddingTop: 8, borderTopWidth: 1, borderTopColor: c.divider, backgroundColor: c.surface },
  input: { flex: 1, minHeight: 44, maxHeight: 120, backgroundColor: c.surfaceSecondary, borderRadius: 22, paddingHorizontal: 16, paddingTop: 12, paddingBottom: 12, fontSize: 15, color: c.onSurface },
  send: { width: 44, height: 44, borderRadius: 22, backgroundColor: c.brandPrimary, alignItems: "center", justifyContent: "center" },
}));
