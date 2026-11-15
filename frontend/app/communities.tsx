import Ionicons from "@react-native-vector-icons/ionicons";
import { useQuery } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { useState } from "react";
import { FlatList, Pressable, RefreshControl, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { api, Group, Page } from "@/src/api";
import { Avatar } from "@/src/components/avatar";
import { EmptyState, ErrorState, LoadingState } from "@/src/components/state-views";
import { makeStyles, useTheme } from "@/src/theme";

type Kind = "groups" | "pages";
type Item = { id: string; title: string; avatar: string; count: string };

const FILTERS: Record<Kind, { key: string; label: string }[]> = {
  groups: [
    { key: "joined_groups", label: "Diikuti" },
    { key: "my_groups", label: "Milik saya" },
  ],
  pages: [
    { key: "liked_pages", label: "Disukai" },
    { key: "my_pages", label: "Milik saya" },
  ],
};

export default function Communities() {
  const styles = useStyles();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const [kind, setKind] = useState<Kind>("groups");
  const [filter, setFilter] = useState("joined_groups");

  const q = useQuery({
    queryKey: ["communities", kind, filter],
    queryFn: async (): Promise<Item[]> => {
      if (kind === "groups") return (await api<{ groups: Group[] }>(`/groups?type=${filter}`)).groups.map((g) => ({ ...g, count: `${g.members} anggota` }));
      return (await api<{ pages: Page[] }>(`/pages?type=${filter}`)).pages.map((p) => ({ ...p, count: `${p.likes} suka` }));
    },
  });

  const switchKind = (k: Kind) => {
    setKind(k);
    setFilter(FILTERS[k][0].key);
  };

  return (
    <View style={styles.root} testID="communities-screen">
      <View style={[styles.header, { paddingTop: insets.top + 4 }]}>
        <Pressable testID="communities-back-button" onPress={() => (router.canGoBack() ? router.back() : router.replace("/(tabs)"))} style={styles.back} hitSlop={6}>
          <Ionicons name="chevron-back" size={26} color={colors.onSurface} />
        </Pressable>
        <Text style={styles.headerTitle}>Grup & Halaman</Text>
        <View style={styles.back} />
      </View>
      <View style={styles.segmentWrap}>
        <View style={styles.segment}>
          {(["groups", "pages"] as Kind[]).map((k) => (
            <Pressable key={k} testID={`communities-kind-${k}`} onPress={() => switchKind(k)} style={[styles.segItem, kind === k && styles.segActive]}>
              <Text style={[styles.segText, kind === k && styles.segTextActive]}>{k === "groups" ? "Grup" : "Halaman"}</Text>
            </Pressable>
          ))}
        </View>
        <View style={styles.filters}>
          {FILTERS[kind].map((f) => (
            <Pressable key={f.key} testID={`communities-filter-${f.key}`} onPress={() => setFilter(f.key)} style={[styles.chip, filter === f.key && styles.chipActive]}>
              <Text style={[styles.chipText, filter === f.key && styles.chipTextActive]}>{f.label}</Text>
            </Pressable>
          ))}
        </View>
      </View>

      {q.isLoading ? (
        <LoadingState />
      ) : q.isError ? (
        <ErrorState testID="communities-error" message={(q.error as Error).message} onRetry={() => q.refetch()} />
      ) : (
        <FlatList
          testID="communities-list"
          data={q.data ?? []}
          keyExtractor={(i) => i.id}
          contentContainerStyle={{ paddingBottom: insets.bottom + 24 }}
          refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => { q.refetch(); }} tintColor={colors.brandPrimary} />}
          renderItem={({ item }) => (
            <Pressable
              testID={`community-item-${item.id}`}
              onPress={() => router.push(kind === "groups" ? `/group/${item.id}` : `/page/${item.id}`)}
              style={({ pressed }) => [styles.row, pressed && { opacity: 0.7 }]}
            >
              <Avatar uri={item.avatar} name={item.title} size={52} />
              <View style={styles.flex}>
                <Text style={styles.title} numberOfLines={1}>{item.title}</Text>
                <Text style={styles.sub}>{item.count}</Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={colors.muted} />
            </Pressable>
          )}
          ListEmptyComponent={
            <EmptyState
              testID="communities-empty"
              icon={kind === "groups" ? "people-circle-outline" : "flag-outline"}
              title={kind === "groups" ? "Belum ada grup" : "Belum ada halaman"}
              subtitle="Gunakan Cari untuk menemukan grup dan halaman di Gankku."
            />
          }
        />
      )}
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  root: { flex: 1, backgroundColor: c.surface },
  flex: { flex: 1 },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 8, paddingBottom: 4 },
  back: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  headerTitle: { fontSize: 17, fontWeight: "600", color: c.onSurface },
  segmentWrap: { paddingHorizontal: 16, paddingBottom: 12, gap: 12, borderBottomWidth: 1, borderBottomColor: c.divider },
  segment: { flexDirection: "row", backgroundColor: c.surfaceTertiary, borderRadius: 12, padding: 4 },
  segItem: { flex: 1, height: 40, borderRadius: 10, alignItems: "center", justifyContent: "center" },
  segActive: { backgroundColor: c.surface },
  segText: { fontSize: 14, color: c.muted, fontWeight: "500" },
  segTextActive: { color: c.onSurface },
  filters: { flexDirection: "row", gap: 8 },
  chip: { height: 36, paddingHorizontal: 14, borderRadius: 18, borderWidth: 1, borderColor: c.border, justifyContent: "center", flexShrink: 0 },
  chipActive: { backgroundColor: c.brandPrimary, borderColor: c.brandPrimary },
  chipText: { fontSize: 14, color: c.onSurface, fontWeight: "500" },
  chipTextActive: { color: c.onBrandPrimary },
  row: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingVertical: 10 },
  title: { fontSize: 15, fontWeight: "600", color: c.onSurface },
  sub: { fontSize: 13, color: c.muted, marginTop: 2 },
}));
