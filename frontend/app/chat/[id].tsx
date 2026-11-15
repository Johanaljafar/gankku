import Ionicons from "@react-native-vector-icons/ionicons";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Image } from "expo-image";
import { useLocalSearchParams, useRouter } from "expo-router";
import * as ImagePicker from "expo-image-picker";
import { useRef, useState } from "react";
import { FlatList, Keyboard, Modal, Pressable, Text, TextInput, View } from "react-native";
import { KeyboardAvoidingView } from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { api, Message, upload, User } from "@/src/api";
import { StickerPanel } from "@/src/components/sticker-panel";
import { SwipeToReply } from "@/src/components/swipe-to-reply";
import { VoiceBubble } from "@/src/components/voice-bubble";
import { MicBlockedBar, MicButton, RecordingBar, useVoiceRecorder } from "@/src/components/voice-recorder";
import { Avatar } from "@/src/components/avatar";
import { EmptyState, ErrorState, LoadingState } from "@/src/components/state-views";
import { useToast } from "@/src/components/toast";
import { makeStyles, useTheme } from "@/src/theme";
import dayjs from "dayjs";

function snippet(m: { text: string; media: string; sticker: string; audio?: string }) {
  return m.text || (m.sticker ? "Stiker" : m.audio ? "Pesan suara" : m.media ? "Foto" : "Lampiran");
}

function quote(m: Message | null): Message["reply"] {
  return m ? { id: m.id, text: m.text, from_me: m.from_me, media: m.media, sticker: m.sticker, audio: m.audio } : null;
}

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
  const [stickers, setStickers] = useState(false);
  const [viewer, setViewer] = useState<string | null>(null);
  const [replyTo, setReplyTo] = useState<Message | null>(null);
  const listRef = useRef<FlatList<Message>>(null);
  const toBottom = () => listRef.current?.scrollToOffset({ offset: 0, animated: true });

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
    const temp: Message = { id: `tmp-${Date.now()}`, text: body, time: Math.floor(Date.now() / 1000), from_me: true, seen: false, media: "", sticker: "", audio: "", has_attachment: false, story: null, reply: quote(replyTo), pending: true };
    const replyId = replyTo?.id;
    setReplyTo(null);
    setPending((p) => [...p, temp]);
    setText("");
    toBottom();
    try {
      await api(`/chats/${id}/messages`, { method: "POST", body: { text: body, hash_id: temp.id, reply_id: replyId } });
      await q.refetch();
      qc.invalidateQueries({ queryKey: ["chats"] });
    } catch (e: any) {
      setText(body);
      toast(e.message, "error");
    } finally {
      setPending((p) => p.filter((m) => m.id !== temp.id));
    }
  };

  const sendMedia = async (kind: "photo" | "sticker" | "voice", value: string, file?: ImagePicker.ImagePickerAsset, mime = "audio/mp4") => {
    const temp: Message = {
      id: `tmp-${Date.now()}`, text: "", time: Math.floor(Date.now() / 1000), from_me: true, seen: false,
      media: kind === "photo" ? value : "", sticker: kind === "sticker" ? value : "", audio: kind === "voice" ? value : "",
      has_attachment: kind !== "sticker", story: null, reply: quote(replyTo), pending: true,
    };
    const fields: Record<string, string> = { hash_id: temp.id };
    if (replyTo) fields.reply_id = replyTo.id;
    setReplyTo(null);
    setPending((p) => [...p, temp]);
    toBottom();
    try {
      if (kind === "sticker") await upload(`/chats/${id}/media`, { ...fields, gif: value });
      else if (kind === "voice") {
        await upload(`/chats/${id}/media`, fields, { file: { uri: value, name: mime === "audio/wav" ? "voice.wav" : "voice.m4a", mimeType: mime } });
      } else if (file) {
        await upload(`/chats/${id}/media`, fields, {
          file: { uri: file.uri, name: file.fileName || "photo.jpg", mimeType: file.mimeType || "image/jpeg" },
        });
      }
      await q.refetch();
      qc.invalidateQueries({ queryKey: ["chats"] });
    } catch (e: any) {
      toast(e.message, "error");
    } finally {
      setPending((p) => p.filter((m) => m.id !== temp.id));
    }
  };

  const pickPhoto = async (fromCamera: boolean) => {
    setStickers(false);
    if (fromCamera) {
      const perm = await ImagePicker.getCameraPermissionsAsync();
      let granted = perm.granted;
      if (!granted && perm.canAskAgain) granted = (await ImagePicker.requestCameraPermissionsAsync()).granted;
      if (!granted) {
        toast("Izinkan kamera di Pengaturan untuk memotret", "error");
        return;
      }
    }
    const opts: ImagePicker.ImagePickerOptions = { mediaTypes: ["images"], quality: 0.8 };
    const res = fromCamera ? await ImagePicker.launchCameraAsync(opts) : await ImagePicker.launchImageLibraryAsync(opts);
    if (!res.canceled && res.assets[0]) sendMedia("photo", res.assets[0].uri, res.assets[0]);
  };

  const voice = useVoiceRecorder((uri, mime) => sendMedia("voice", uri, undefined, mime), (msg) => toast(msg, "error"));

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
            ref={listRef}
            testID="messages-list"
            inverted
            data={messages}
            keyExtractor={(m) => m.id}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={styles.listContent}
            renderItem={({ item }) => (
              <SwipeToReply onReply={() => !item.pending && setReplyTo(item)} testID={`message-swipe-${item.id}`}>
              <Pressable
                onLongPress={() => !item.pending && setReplyTo(item)}
                delayLongPress={350}
                style={[styles.msgRow, item.from_me ? styles.right : styles.left]}
                testID={`message-${item.id}`}
              >
                {item.reply ? (
                  <View style={[styles.quote, item.from_me && { alignSelf: "flex-end" }]} testID={`message-quote-${item.id}`}>
                    <Text style={styles.quoteWho}>{item.reply.from_me ? "Membalas Anda" : `Membalas ${title || "teman"}`}</Text>
                    <Text style={styles.quoteText} numberOfLines={2}>{snippet(item.reply)}</Text>
                  </View>
                ) : null}
                {item.story ? (
                  <View style={[styles.storyRef, item.from_me && { alignItems: "flex-end" }]} testID={`message-story-${item.id}`}>
                    <Text style={styles.storyLabel}>{item.from_me ? "Anda membalas story" : "Membalas story Anda"}</Text>
                    {item.story.thumbnail ? <Image source={{ uri: item.story.thumbnail }} style={styles.storyThumb} contentFit="cover" /> : null}
                  </View>
                ) : null}
                {item.audio ? (
                  <View style={item.pending && { opacity: 0.6 }}>
                    <VoiceBubble uri={item.audio} mine={item.from_me} testID={`message-voice-${item.id}`} />
                  </View>
                ) : item.sticker ? (
                  <Image source={{ uri: item.sticker }} style={[styles.sticker, item.pending && { opacity: 0.6 }]} contentFit="contain" autoplay testID={`message-sticker-${item.id}`} />
                ) : item.media && !item.text ? (
                  <Pressable onPress={() => setViewer(item.media)} testID={`message-photo-${item.id}`}>
                    <Image source={{ uri: item.media }} style={[styles.photo, item.pending && { opacity: 0.6 }]} contentFit="cover" transition={150} />
                  </Pressable>
                ) : (
                <View style={[styles.bubble, item.from_me ? styles.mine : styles.theirs, item.pending && { opacity: 0.6 }]}>
                  {item.media ? (
                    <Pressable onPress={() => setViewer(item.media)}>
                      <Image source={{ uri: item.media }} style={styles.media} contentFit="cover" />
                    </Pressable>
                  ) : null}
                  {item.text ? <Text style={[styles.msgText, item.from_me && styles.mineText]}>{item.text}</Text> : null}
                  {!item.text && !item.media && !item.has_attachment ? (
                    <Text style={[styles.msgText, item.from_me && styles.mineText, { fontStyle: "italic", opacity: 0.8 }]}>Pesan tidak didukung</Text>
                  ) : null}
                  {!item.text && !item.media && item.has_attachment ? (
                    <Text style={[styles.msgText, item.from_me && styles.mineText]}>Lampiran (buka di situs)</Text>
                  ) : null}
                </View>
                )}
                <Text style={styles.meta}>
                  {dayjs.unix(item.time).format("HH:mm")}
                  {item.from_me ? (item.pending ? " · mengirim" : item.seen ? " · dibaca" : "") : ""}
                </Text>
              </Pressable>
              </SwipeToReply>
            )}
          />
        )}

        {voice.blocked && <MicBlockedBar onClose={() => voice.setBlocked(false)} />}
        {replyTo && (
          <View style={styles.replyBar} testID="reply-preview">
            <Ionicons name="arrow-undo" size={18} color={colors.brandPrimary} />
            <View style={styles.flex}>
              <Text style={styles.replyWho}>{replyTo.from_me ? "Membalas Anda" : `Membalas ${title || "teman"}`}</Text>
              <Text style={styles.replySnippet} numberOfLines={1}>{snippet(replyTo)}</Text>
            </View>
            <Pressable testID="reply-cancel-button" onPress={() => setReplyTo(null)} hitSlop={8} style={styles.tool} accessibilityLabel="Batal membalas">
              <Ionicons name="close" size={20} color={colors.muted} />
            </Pressable>
          </View>
        )}
        <View style={[styles.inputBar, { paddingBottom: stickers ? 8 : insets.bottom + 8 }]}>
          {voice.recording ? (
            <RecordingBar durationMs={voice.durationMs} onCancel={voice.cancel} />
          ) : (
          <>
          {!text.trim() && (
            <>
              <Pressable accessibilityLabel="Ambil foto" testID="chat-camera-button" onPress={() => pickPhoto(true)} style={styles.tool} hitSlop={4}>
                <Ionicons name="camera" size={22} color={colors.brandPrimary} />
              </Pressable>
              <Pressable accessibilityLabel="Kirim foto dari galeri" testID="chat-photo-button" onPress={() => pickPhoto(false)} style={styles.tool} hitSlop={4}>
                <Ionicons name="image-outline" size={24} color={colors.onSurface} />
              </Pressable>
            </>
          )}
          <TextInput
            onFocus={() => setStickers(false)}
            testID="chat-message-input"
            value={text}
            onChangeText={setText}
            placeholder="Tulis pesan..."
            placeholderTextColor={colors.muted}
            style={styles.input}
            multiline
          />
          <Pressable
            testID="chat-sticker-button"
            accessibilityLabel="Stiker"
            onPress={() => {
              Keyboard.dismiss();
              setStickers((v) => !v);
            }}
            style={styles.tool}
            hitSlop={4}
          >
            <Ionicons name={stickers ? "keypad-outline" : "happy-outline"} size={24} color={stickers ? colors.brandPrimary : colors.onSurface} />
          </Pressable>
          </>
          )}
          {!text.trim() ? (
            <MicButton recording={voice.recording} onStart={voice.start} onSend={voice.send} onCancel={voice.cancel} />
          ) : (
          <Pressable testID="chat-send-button" onPress={send} disabled={!text.trim()} style={[styles.send, !text.trim() && { opacity: 0.5 }]}>
            <Ionicons name="send" size={18} color={colors.onBrandPrimary} />
          </Pressable>
          )}
        </View>
        {stickers && (
          <View style={{ paddingBottom: insets.bottom }}>
            <StickerPanel onPick={(url) => sendMedia("sticker", url)} />
          </View>
        )}
      </KeyboardAvoidingView>

      <Modal visible={!!viewer} transparent animationType="fade" onRequestClose={() => setViewer(null)}>
        <View style={styles.viewer} testID="chat-photo-viewer">
          {viewer ? <Image source={{ uri: viewer }} style={styles.viewerImg} contentFit="contain" /> : null}
          <Pressable testID="chat-photo-viewer-close" onPress={() => setViewer(null)} style={[styles.viewerClose, { top: insets.top + 8 }]} hitSlop={8}>
            <Ionicons name="close" size={30} color="#FFFFFF" />
          </Pressable>
        </View>
      </Modal>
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
  sticker: { width: 120, height: 120 },
  quote: { borderLeftWidth: 3, borderLeftColor: c.brandPrimary, backgroundColor: c.surfaceSecondary, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 6, marginBottom: 4, maxWidth: 240 },
  quoteWho: { fontSize: 11, fontWeight: "700", color: c.brandPrimary },
  quoteText: { fontSize: 13, color: c.muted, marginTop: 1 },
  replyBar: { flexDirection: "row", alignItems: "center", gap: 10, paddingLeft: 14, paddingRight: 6, paddingVertical: 6, borderTopWidth: 1, borderTopColor: c.divider, backgroundColor: c.surfaceSecondary },
  replyWho: { fontSize: 12, fontWeight: "700", color: c.brandPrimary },
  replySnippet: { fontSize: 13, color: c.muted },
  photo: { width: 220, height: 260, borderRadius: 16, backgroundColor: c.surfaceTertiary },
  tool: { width: 36, height: 44, alignItems: "center", justifyContent: "center" },
  viewer: { flex: 1, backgroundColor: "#000000", alignItems: "center", justifyContent: "center" },
  viewerImg: { width: "100%", height: "100%" },
  viewerClose: { position: "absolute", right: 16, width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  media: { width: 200, height: 200, borderRadius: 12, marginBottom: 4 },
  meta: { fontSize: 11, color: c.muted, marginTop: 2, marginHorizontal: 6 },
  inputBar: { flexDirection: "row", alignItems: "flex-end", gap: 4, paddingHorizontal: 8, paddingTop: 8, borderTopWidth: 1, borderTopColor: c.divider, backgroundColor: c.surface },
  input: { flex: 1, minHeight: 44, maxHeight: 120, backgroundColor: c.surfaceSecondary, borderRadius: 22, paddingHorizontal: 16, paddingTop: 12, paddingBottom: 12, fontSize: 15, color: c.onSurface },
  send: { width: 44, height: 44, borderRadius: 22, backgroundColor: c.brandPrimary, alignItems: "center", justifyContent: "center" },
}));
