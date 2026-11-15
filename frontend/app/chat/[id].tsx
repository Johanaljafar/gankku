import Ionicons from "@react-native-vector-icons/ionicons";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Image } from "expo-image";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import { FlatList, Pressable, Text, TextInput, View } from "react-native";
import { KeyboardAvoidingView } from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { api, Message, User } from "@/src/api";
import { Avatar } from "@/src/components/avatar";
import { EmptyState, ErrorState, LoadingState } from "@/src/components/state-views";
import { useToast } from "@/src/components/toast";
import { makeStyles, useTheme } from "@/src/theme";
import dayjs from "dayjs";

export default function ChatRoom() {
  const { id, name, avatar } = useLocalSearchParams<{ id: string; name?: string; avatar?: string }>();
  const styles = useStyles();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const toast = useToast();
  const qc = useQueryClient();
  const [text, setText] = useState("");
  const [pending, setPending] = useState<Message[]>([]);

  const userQ = useQuery({ queryKey: ["user", id], queryFn: () => api<User>(`/users/${id}`), enabled: !name });
  const title = name || userQ.data?.name;
  const photo = avatar || userQ.data?.avatar;
  const q = useQuery({
    queryKey: ["messages", id],
    queryFn: () => api<{ messages: Message[]; typing: boolean }>(`/chats/${id}/messages`),
    refetchInterval: 4000,
  });

  const send = async () => {
    const body = text.trim();
    if (!body) return;
    const temp: Message = { id: `tmp-${Date.now()}`, text: body, time: Math.floor(Date.now() / 1000), from_me: true, seen: false, media: "", has_attachment: false, story: null, pending: true };
    setPending((p) => [...p, temp]);
    setText("");
    try {
      await api(`/chats/${id}/messages`, { method: "POST", body: { text: body, hash_id: temp.id } });
      await q.refetch();
      qc.invalidateQueries({ queryKey: ["chats"] });
    } catch (e: any) {
      setText(body);
      toast(e.message, "error");
    } finally {
      setPending((p) => p.filter((m) => m.id !== temp.id));
    }
  };

  // Newest first for the inverted list.
  const messages = [...(q.data?.messages ?? []), ...pending].reverse();

  return (
    <View style={styles.root} testID="chat-room-screen">
      <View style={[styles.header, { paddingTop: insets.top + 4 }]}>
        <Pressable testID="chat-back-button" onPress={() => (router.canGoBack() ? router.back() : router.replace("/chats"))} style={styles.back} hitSlop={6}>
          <Ionicons name="chevron-back" size={26} color={colors.onSurface} />
        </Pressable>
        <Pressable testID="chat-header-user" onPress={() => router.push(`/user/${id}`)} style={styles.headerUser}>
          <Avatar uri={photo} name={title} size={36} />
          <View style={styles.flex}>
            <Text style={styles.headerName} numberOfLines={1}>{title || "Chat"}</Text>
            {q.data?.typing ? <Text style={styles.typing}>sedang mengetik...</Text> : null}
          </View>
        </Pressable>
      </View>

      <KeyboardAvoidingView behavior="padding" style={styles.flex}>
        {q.isLoading ? (
          <LoadingState />
        ) : q.isError ? (
          <ErrorState testID="chat-error" message={(q.error as Error).message} onRetry={() => q.refetch()} />
        ) : messages.length === 0 ? (
          <View style={styles.flex}>
            <EmptyState testID="chat-empty" icon="hand-left-outline" title="Mulai percakapan" subtitle={`Kirim pesan pertama ke ${title || "teman"}.`} />
          </View>
        ) : (
          <FlatList
            testID="messages-list"
            inverted
            data={messages}
            keyExtractor={(m) => m.id}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={styles.listContent}
            renderItem={({ item }) => (
              <View style={[styles.msgRow, item.from_me ? styles.right : styles.left]} testID={`message-${item.id}`}>
                {item.story ? (
                  <View style={[styles.storyRef, item.from_me && { alignItems: "flex-end" }]} testID={`message-story-${item.id}`}>
                    <Text style={styles.storyLabel}>{item.from_me ? "Anda membalas story" : "Membalas story Anda"}</Text>
                    {item.story.thumbnail ? <Image source={{ uri: item.story.thumbnail }} style={styles.storyThumb} contentFit="cover" /> : null}
                  </View>
                ) : null}
                <View style={[styles.bubble, item.from_me ? styles.mine : styles.theirs, item.pending && { opacity: 0.6 }]}>
                  {item.media ? <Image source={{ uri: item.media }} style={styles.media} contentFit="cover" /> : null}
                  {item.text ? <Text style={[styles.msgText, item.from_me && styles.mineText]}>{item.text}</Text> : null}
                  {!item.text && !item.media && item.has_attachment ? (
                    <Text style={[styles.msgText, item.from_me && styles.mineText]}>Lampiran (buka di situs)</Text>
                  ) : null}
                </View>
                <Text style={styles.meta}>
                  {dayjs.unix(item.time).format("HH:mm")}
                  {item.from_me ? (item.pending ? " · mengirim" : item.seen ? " · dibaca" : "") : ""}
                </Text>
              </View>
            )}
          />
        )}

        <View style={[styles.inputBar, { paddingBottom: insets.bottom + 8 }]}>
          <TextInput
            testID="chat-message-input"
            value={text}
            onChangeText={setText}
            placeholder="Tulis pesan..."
            placeholderTextColor={colors.muted}
            style={styles.input}
            multiline
          />
          <Pressable testID="chat-send-button" onPress={send} disabled={!text.trim()} style={[styles.send, !text.trim() && { opacity: 0.5 }]}>
            <Ionicons name="send" size={18} color={colors.onBrandPrimary} />
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  root: { flex: 1, backgroundColor: c.surface },
  flex: { flex: 1 },
  header: { flexDirection: "row", alignItems: "center", paddingHorizontal: 8, paddingBottom: 8, borderBottomWidth: 1, borderBottomColor: c.divider, gap: 4 },
  back: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  headerUser: { flex: 1, flexDirection: "row", alignItems: "center", gap: 10, minHeight: 44 },
  headerName: { fontSize: 16, fontWeight: "600", color: c.onSurface },
  typing: { fontSize: 12, color: c.brandPrimary },
  listContent: { paddingHorizontal: 12, paddingVertical: 12 },
  msgRow: { marginVertical: 3, maxWidth: "80%" },
  left: { alignSelf: "flex-start" },
  right: { alignSelf: "flex-end", alignItems: "flex-end" },
  bubble: { borderRadius: 18, paddingHorizontal: 14, paddingVertical: 9, overflow: "hidden" },
  mine: { backgroundColor: c.brandPrimary, borderBottomRightRadius: 6 },
  theirs: { backgroundColor: c.surfaceSecondary, borderBottomLeftRadius: 6 },
  msgText: { fontSize: 15, lineHeight: 21, color: c.onSurface },
  mineText: { color: c.onBrandPrimary },
  storyRef: { marginBottom: 4, gap: 4 },
  storyLabel: { fontSize: 12, color: c.muted },
  storyThumb: { width: 96, height: 160, borderRadius: 12, backgroundColor: c.surfaceTertiary },
  media: { width: 200, height: 200, borderRadius: 12, marginBottom: 4 },
  meta: { fontSize: 11, color: c.muted, marginTop: 2, marginHorizontal: 6 },
  inputBar: { flexDirection: "row", alignItems: "flex-end", gap: 8, paddingHorizontal: 12, paddingTop: 8, borderTopWidth: 1, borderTopColor: c.divider, backgroundColor: c.surface },
  input: { flex: 1, minHeight: 44, maxHeight: 120, backgroundColor: c.surfaceSecondary, borderRadius: 22, paddingHorizontal: 16, paddingTop: 12, paddingBottom: 12, fontSize: 15, color: c.onSurface },
  send: { width: 44, height: 44, borderRadius: 22, backgroundColor: c.brandPrimary, alignItems: "center", justifyContent: "center" },
}));
