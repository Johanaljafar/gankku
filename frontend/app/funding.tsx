import Ionicons from "@react-native-vector-icons/ionicons";
import { useQuery } from "@tanstack/react-query";
import { Image } from "expo-image";
import { useRouter } from "expo-router";
import { useState } from "react";
import { FlatList, Pressable, RefreshControl, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { api, Fund } from "@/src/api";
import { Avatar } from "@/src/components/avatar";
import { ProgressBar } from "@/src/components/form-ui";
import { ScreenHeader } from "@/src/components/screen-header";
import { EmptyState, ErrorState, LoadingState } from "@/src/components/state-views";
import { formatMoney } from "@/src/utils/format";
import { makeStyles, useTheme } from "@/src/theme";

const FILTERS = [
  { key: "funding", label: "Semua" },
  { key: "user_funding", label: "Milik saya" },
];

export default function Funding() {
  const styles = useStyles();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const [filter, setFilter] = useState("funding");
  const q = useQuery({ queryKey: ["funding", filter], queryFn: () => api<{ funding: Fund[] }>(`/funding?type=${filter}`) });

  return (
    <View style={styles.root} testID="funding-screen">
      <ScreenHeader title="Penggalangan Dana" testID="funding" action={{ icon: "add-circle-outline", onPress: () => router.push("/fund-create"), testID: "funding-create-button" }} />
      <View style={styles.filters}>
        {FILTERS.map((f) => (
          <Pressable key={f.key} testID={`funding-filter-${f.key}`} onPress={() => setFilter(f.key)} style={[styles.chip, filter === f.key && styles.chipActive]}>
            <Text style={[styles.chipText, filter === f.key && styles.chipTextActive]}>{f.label}</Text>
          </Pressable>
        ))}
      </View>
      {q.isLoading ? (
        <LoadingState />
      ) : q.isError ? (
        <ErrorState testID="funding-error" message={(q.error as Error).message} onRetry={() => q.refetch()} />
      ) : (
        <FlatList
          testID="funding-list"
          data={q.data?.funding ?? []}
          keyExtractor={(f) => f.id}
          contentContainerStyle={{ padding: 16, gap: 16, paddingBottom: insets.bottom + 24 }}
          refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => { q.refetch(); }} tintColor={colors.brandPrimary} />}
          renderItem={({ item }) => (
            <Pressable testID={`fund-card-${item.id}`} onPress={() => router.push(`/fund/${item.id}`)} style={({ pressed }) => [styles.card, pressed && { opacity: 0.85 }]}>
              {item.image ? <Image source={{ uri: item.image }} style={styles.img} contentFit="cover" /> : <View style={[styles.img, styles.imgEmpty]}><Ionicons name="heart" size={36} color={colors.brandPrimary} /></View>}
              <View style={styles.body}>
                <Text style={styles.title} numberOfLines={2}>{item.title}</Text>
                <View style={styles.by}>
                  <Avatar uri={item.user.avatar} name={item.user.name} size={20} />
                  <Text style={styles.meta} numberOfLines={1}>oleh {item.user.name}</Text>
                </View>
                <ProgressBar percent={item.percent} />
                <View style={styles.amounts}>
                  <Text style={styles.raised}>{formatMoney(item.raised)}</Text>
                  <Text style={styles.meta}>dari {formatMoney(item.amount)} · {Math.round(item.percent)}%</Text>
                </View>
              </View>
            </Pressable>
          )}
          ListEmptyComponent={
            <View>
              <EmptyState testID="funding-empty" icon="heart-outline" title="Belum ada penggalangan dana" subtitle="Mulai galang dana untuk tujuan baik bersama komunitas." />
              <Pressable testID="funding-empty-create" onPress={() => router.push("/fund-create")} style={styles.emptyBtn}>
                <Text style={styles.emptyBtnText}>Mulai galang dana</Text>
              </Pressable>
            </View>
          }
        />
      )}
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  root: { flex: 1, backgroundColor: c.surface },
  filters: { flexDirection: "row", gap: 8, paddingHorizontal: 16, paddingVertical: 12 },
  chip: { height: 36, paddingHorizontal: 14, borderRadius: 18, borderWidth: 1, borderColor: c.border, justifyContent: "center" },
  chipActive: { backgroundColor: c.brandPrimary, borderColor: c.brandPrimary },
  chipText: { fontSize: 14, color: c.onSurface, fontWeight: "500" },
  chipTextActive: { color: c.onBrandPrimary },
  card: { borderRadius: 16, borderWidth: 1, borderColor: c.divider, overflow: "hidden", backgroundColor: c.surface },
  img: { width: "100%", aspectRatio: 16 / 9, backgroundColor: c.surfaceSecondary },
  imgEmpty: { alignItems: "center", justifyContent: "center", backgroundColor: c.brandTertiary },
  body: { padding: 14, gap: 8 },
  title: { fontSize: 17, fontWeight: "700", color: c.onSurface },
  by: { flexDirection: "row", alignItems: "center", gap: 6 },
  meta: { fontSize: 13, color: c.muted, flexShrink: 1 },
  amounts: { flexDirection: "row", alignItems: "baseline", gap: 6, flexWrap: "wrap" },
  raised: { fontSize: 16, fontWeight: "800", color: c.brandPrimary },
  emptyBtn: { alignSelf: "center", height: 44, paddingHorizontal: 24, borderRadius: 22, backgroundColor: c.brandPrimary, justifyContent: "center" },
  emptyBtnText: { color: c.onBrandPrimary, fontWeight: "700", fontSize: 15 },
}));
