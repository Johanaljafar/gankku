import Ionicons from "@react-native-vector-icons/ionicons";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Image } from "expo-image";
import { useLocalSearchParams, useRouter } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, Share, Text, TextInput, View } from "react-native";
import { KeyboardStickyView } from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { api, Blog, BlogBlock, Comment } from "@/src/api";
import { Avatar } from "@/src/components/avatar";
import { EmbedPlayer } from "@/src/components/embed-player";
import { ScreenHeader } from "@/src/components/screen-header";
import { ErrorState, LoadingState } from "@/src/components/state-views";
import { useToast } from "@/src/components/toast";
import { parseEmbed, PROVIDER_LABEL } from "@/src/utils/embeds";
import { makeStyles, useTheme } from "@/src/theme";
import { timeAgo } from "@/src/time";

export default function BlogDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const styles = useStyles();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const toast = useToast();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["blog", id], queryFn: () => api<Blog>(`/blogs/${id}`) });
  const comments = useQuery({ queryKey: ["blog-comments", id], queryFn: () => api<{ comments: Comment[] }>(`/blogs/${id}/comments`) });
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const b = q.data;

  const share = async () => {
    if (!b) return;
    try {
      await Share.share({ message: `${b.title}\n${b.url}`, url: b.url });
    } catch {
      // dismissed
    }
  };

  const send = async () => {
    if (!text.trim() || sending) return;
    setSending(true);
    try {
      await api(`/blogs/${id}/comments`, { method: "POST", body: { text: text.trim() } });
      setText("");
      qc.invalidateQueries({ queryKey: ["blog-comments", id] });
    } catch (e: any) {
      toast(e.message, "error");
    } finally {
      setSending(false);
    }
  };

  return (
    <View style={styles.root} testID="blog-screen">
      <ScreenHeader title="Artikel" testID="blog" fallback="/(tabs)/reels" action={b ? { icon: "share-outline", onPress: share, testID: "blog-share-button" } : undefined} />
      {q.isLoading ? (
        <LoadingState />
      ) : q.isError || !b ? (
        <ErrorState testID="blog-error" message={(q.error as Error)?.message ?? ""} onRetry={() => q.refetch()} />
      ) : (
        <>
          <ScrollView contentContainerStyle={{ paddingBottom: 24 }} keyboardShouldPersistTaps="handled">
            <Image source={{ uri: b.thumbnail }} style={styles.cover} contentFit="cover" testID="blog-cover" />
            <View style={styles.body}>
              {!!b.category && <Text style={styles.cat}>{b.category.toUpperCase()}</Text>}
              <Text style={styles.title} testID="blog-title">{b.title}</Text>
              <Pressable onPress={() => b.author.id && router.push(`/user/${b.author.id}`)} style={styles.author} testID="blog-author">
                <Avatar uri={b.author.avatar} name={b.author.name} size={36} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.authorName}>{b.author.name}</Text>
                  <Text style={styles.meta}>{b.posted} · {b.views} dibaca</Text>
                </View>
              </Pressable>
              {(b.blocks ?? []).map((blk, i) => <Block key={i} block={blk} index={i} />)}
              {!!b.tags?.length && (
                <View style={styles.tags}>
                  {b.tags.map((t) => <Text key={t} style={styles.tag}>#{t}</Text>)}
                </View>
              )}
              <Text style={styles.section}>Komentar</Text>
              {comments.data?.comments.length ? (
                comments.data.comments.map((c) => (
                  <View key={c.id} style={styles.comment} testID={`blog-comment-${c.id}`}>
                    <Avatar uri={c.author.avatar} name={c.author.name} size={32} />
                    <View style={{ flex: 1 }}>
                      <Text style={styles.commentText}><Text style={styles.bold}>{c.author.username || c.author.name} </Text>{c.text}</Text>
                      <Text style={styles.meta}>{timeAgo(c.time, "")}</Text>
                    </View>
                  </View>
                ))
              ) : (
                <Text style={styles.meta} testID="blog-no-comments">{comments.isLoading ? "Memuat komentar..." : "Belum ada komentar. Jadilah yang pertama!"}</Text>
              )}
            </View>
          </ScrollView>
          <KeyboardStickyView offset={{ opened: insets.bottom }}>
            <View style={[styles.composer, { paddingBottom: insets.bottom + 8 }]}>
              <TextInput testID="blog-comment-input" value={text} onChangeText={setText} placeholder="Tulis komentar..." placeholderTextColor={colors.muted} style={styles.input} multiline />
              <Pressable testID="blog-comment-send" onPress={send} disabled={!text.trim() || sending} style={styles.send} hitSlop={6}>
                {sending ? <ActivityIndicator color={colors.brandPrimary} /> : <Text style={[styles.sendText, !text.trim() && { opacity: 0.4 }]}>Kirim</Text>}
              </Pressable>
            </View>
          </KeyboardStickyView>
        </>
      )}
    </View>
  );
}

function Block({ block, index }: { block: BlogBlock; index: number }) {
  const styles = useStyles();
  const { colors } = useTheme();
  if (block.type === "text") return <Text style={styles.para} selectable>{block.text}</Text>;
  if (block.type === "heading") return <Text style={styles.heading}>{block.text}</Text>;
  if (block.type === "image") return <Image source={{ uri: block.url }} style={styles.inlineImg} contentFit="cover" transition={150} />;
  const embed = parseEmbed(block.url);
  if (embed) {
    return (
      <View style={styles.embedWrap}>
        <EmbedPlayer embed={embed} testID={`blog-embed-${index}`} />
        <Text style={styles.embedLabel}>Video {PROVIDER_LABEL[embed.provider]}</Text>
      </View>
    );
  }
  return (
    <Pressable onPress={() => WebBrowser.openBrowserAsync(block.url)} style={styles.link} testID={`blog-link-${index}`}>
      <Ionicons name="link-outline" size={18} color={colors.brandPrimary} />
      <Text style={styles.linkText} numberOfLines={1}>{block.url.replace(/^https?:\/\/(www\.)?/, "")}</Text>
    </Pressable>
  );
}

const useStyles = makeStyles((c) => ({
  root: { flex: 1, backgroundColor: c.surface },
  cover: { width: "100%", aspectRatio: 16 / 9, backgroundColor: c.surfaceTertiary },
  body: { padding: 16, gap: 12 },
  cat: { fontSize: 12, fontWeight: "700", color: c.brandPrimary, letterSpacing: 0.5 },
  title: { fontSize: 24, fontWeight: "800", color: c.onSurface, lineHeight: 31 },
  author: { flexDirection: "row", alignItems: "center", gap: 10, paddingBottom: 4 },
  authorName: { fontSize: 14, fontWeight: "700", color: c.onSurface },
  meta: { fontSize: 12, color: c.muted },
  para: { fontSize: 16, lineHeight: 26, color: c.onSurface },
  heading: { fontSize: 19, fontWeight: "800", color: c.onSurface, marginTop: 6 },
  inlineImg: { width: "100%", aspectRatio: 16 / 9, borderRadius: 12, backgroundColor: c.surfaceTertiary },
  embedWrap: { borderRadius: 12, overflow: "hidden", gap: 6 },
  embedLabel: { fontSize: 12, color: c.muted },
  link: { flexDirection: "row", alignItems: "center", gap: 8, minHeight: 44, paddingHorizontal: 12, borderRadius: 10, backgroundColor: c.surfaceSecondary },
  linkText: { flex: 1, fontSize: 14, color: c.brandPrimary, fontWeight: "600" },
  tags: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  tag: { fontSize: 13, color: c.brandPrimary, fontWeight: "600" },
  section: { fontSize: 17, fontWeight: "800", color: c.onSurface, marginTop: 12 },
  comment: { flexDirection: "row", gap: 10 },
  commentText: { fontSize: 14, lineHeight: 20, color: c.onSurface },
  bold: { fontWeight: "700" },
  composer: { flexDirection: "row", alignItems: "flex-end", gap: 8, paddingHorizontal: 12, paddingTop: 8, borderTopWidth: 1, borderTopColor: c.divider, backgroundColor: c.surface },
  input: { flex: 1, minHeight: 44, maxHeight: 120, borderRadius: 22, backgroundColor: c.surfaceSecondary, paddingHorizontal: 16, paddingTop: 12, paddingBottom: 12, fontSize: 15, color: c.onSurface },
  send: { height: 44, minWidth: 48, alignItems: "center", justifyContent: "center" },
  sendText: { fontSize: 15, fontWeight: "700", color: c.brandPrimary },
}));
