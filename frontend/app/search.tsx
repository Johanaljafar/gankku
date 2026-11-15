import Ionicons from "@react-native-vector-icons/ionicons";
import { useQuery } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { FlatList, Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { api, Group, Page, Post, User } from "@/src/api";
import { Avatar } from "@/src/components/avatar";
import { PostCard } from "@/src/components/post-card";
import { EmptyState, ErrorState, LoadingState } from "@/src/components/state-views";
import { makeStyles, useTheme } from "@/src/theme";

type Results = { users: User[]; groups: Group[]; pages: Page[]; posts: Post[] };
type Tab = "users" | "posts" | "groups" | "pages";
const TABS: { key: Tab; label: string }[] = [
  { key: "users", label: "Pengguna" },
  { key: "posts", label: "Postingan" },
  { key: "groups", label: "Grup" },
  { key: "pages", label: "Halaman" },
];

type Row = { kind: "user"; item: User } | { kind: "post"; item: Post } | { kind: "group"; item: Group } | { kind: "page"; item: Page };

export default function Search() {
  const styles = useStyles();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const [text, setText] = useState("");
  const [query, setQuery] = useState("");
  const [tab, setTab] = useState<Tab>("users");

  useEffect(() => {
    const t = setTimeout(() => setQuery(text.trim()), 400);
    return () => clearTimeout(t);
  }, [text]);

  const q = useQuery({
    queryKey: ["search", query],
    queryFn: () => api<Results>(`/search?q=${encodeURIComponent(query)}`),
    enabled: query.length > 0,
  });

  const rows: Row[] = !q.data
    ? []
    : tab === "users"
      ? q.data.users.map((item) => ({ kind: "user", item }))
      : tab === "posts"
        ? q.data.posts.map((item) => ({ kind: "post", item }))
        : tab === "groups"
          ? q.data.groups.map((item) => ({ kind: "group", item }))
          : q.data.pages.map((item) => ({ kind: "page", item }));

  const renderRow = ({ item: row }: { item: Row }) => {
    if (row.kind === "post") return <PostCard post={row.item} />;
    const r = row.item as User & Group & Page;
    const title = row.kind === "user" ? r.name : r.title;
    const sub =
      row.kind === "user" ? `@${r.username}` : row.kind === "group" ? `${r.members} anggota` : `${r.likes} suka`;
    const href = row.kind === "user" ? `/user/${r.id}` : row.kind === "group" ? `/group/${r.id}` : `/page/${r.id}`;
    return (
      <Pressable testID={`search-${row.kind}-${r.id}`} onPress={() => router.push(href as any)} style={({ pressed }) => [styles.row, pressed && { opacity: 0.7 }]}>
        <Avatar uri={r.avatar} name={title} size={48} />
        <View style={styles.flex}>
          <Text style={styles.title} numberOfLines={1}>{title}</Text>
          <Text style={styles.sub} numberOfLines={1}>{sub}</Text>
        </View>
        <Ionicons name="chevron-forward" size={18} color={colors.muted} />
      </Pressable>
    );
  };

  return (
    <View style={styles.root} testID="search-screen">
      <View style={[styles.header, { paddingTop: insets.top + 8 }]}>
        <Pressable testID="search-back-button" onPress={() => (router.canGoBack() ? router.back() : router.replace("/(tabs)"))} style={styles.back} hitSlop={6}>
          <Ionicons name="chevron-back" size={26} color={colors.onSurface} />
        </Pressable>
        <View style={styles.inputWrap}>
          <Ionicons name="search" size={18} color={colors.muted} />
          <TextInput
            testID="search-input"
            value={text}
            onChangeText={setText}
            placeholder="Cari teman, post, grup..."
            placeholderTextColor={colors.muted}
            style={styles.input}
            autoFocus
            autoCapitalize="none"
            returnKeyType="search"
            onSubmitEditing={() => setQuery(text.trim())}
          />
          {text ? (
            <Pressable testID="search-clear" onPress={() => setText("")} hitSlop={8}>
              <Ionicons name="close-circle" size={18} color={colors.muted} />
            </Pressable>
          ) : null}
        </View>
      </View>
      <View style={styles.chipBar}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
          {TABS.map((t) => {
            const count = q.data ? q.data[t.key].length : 0;
            return (
              <Pressable key={t.key} testID={`search-tab-${t.key}`} onPress={() => setTab(t.key)} style={[styles.chip, tab === t.key && styles.chipActive]}>
                <Text style={[styles.chipText, tab === t.key && styles.chipTextActive]}>
                  {t.label}{q.data ? ` (${count})` : ""}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>

      {!query ? (
        <EmptyState icon="search-outline" title="Cari di Gankku" subtitle="Temukan teman, postingan, grup dan halaman." testID="search-idle" />
      ) : q.isLoading ? (
        <LoadingState />
      ) : q.isError ? (
        <ErrorState testID="search-error" message={(q.error as Error).message} onRetry={() => q.refetch()} />
      ) : (
        <FlatList
          testID="search-results"
          data={rows}
          keyExtractor={(r) => `${r.kind}-${r.item.id}`}
          renderItem={renderRow}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          contentContainerStyle={{ paddingBottom: insets.bottom + 24 }}
          ListEmptyComponent={<EmptyState icon="file-tray-outline" title="Tidak ditemukan" subtitle={`Tidak ada hasil untuk "${query}".`} testID="search-empty" />}
        />
      )}
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  root: { flex: 1, backgroundColor: c.surface },
  flex: { flex: 1 },
  header: { flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 8, paddingBottom: 8 },
  back: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  inputWrap: { flex: 1, flexDirection: "row", alignItems: "center", gap: 8, height: 44, borderRadius: 22, backgroundColor: c.surfaceSecondary, paddingHorizontal: 14, marginRight: 8 },
  input: { flex: 1, fontSize: 15, color: c.onSurface, height: "100%" },
  chipBar: { height: 56, borderBottomWidth: 1, borderBottomColor: c.divider },
  chips: { paddingHorizontal: 16, gap: 8, alignItems: "center" },
  chip: { height: 36, paddingHorizontal: 14, borderRadius: 18, borderWidth: 1, borderColor: c.border, justifyContent: "center", flexShrink: 0 },
  chipActive: { backgroundColor: c.brandPrimary, borderColor: c.brandPrimary },
  chipText: { fontSize: 14, color: c.onSurface, fontWeight: "500" },
  chipTextActive: { color: c.onBrandPrimary },
  row: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingVertical: 10 },
  title: { fontSize: 15, fontWeight: "600", color: c.onSurface },
  sub: { fontSize: 13, color: c.muted, marginTop: 2 },
}));
