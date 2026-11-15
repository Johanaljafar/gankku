import Ionicons from "@react-native-vector-icons/ionicons";
import { useQuery } from "@tanstack/react-query";
import { Image } from "expo-image";
import { useRouter } from "expo-router";
import { useState } from "react";
import { FlatList, Pressable, RefreshControl, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { api, EventItem } from "@/src/api";
import { ScreenHeader } from "@/src/components/screen-header";
import { EmptyState, ErrorState, LoadingState } from "@/src/components/state-views";
import { dateParts, formatDate } from "@/src/utils/format";
import { makeStyles, useTheme } from "@/src/theme";

const FILTERS = [
  { key: "events", label: "Jelajahi" },
  { key: "going", label: "Akan hadir" },
  { key: "interested", label: "Tertarik" },
  { key: "invited", label: "Diundang" },
  { key: "my_events", label: "Acara saya" },
  { key: "past", label: "Sudah lewat" },
];

export default function Events() {
  const styles = useStyles();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const [filter, setFilter] = useState("events");
  const q = useQuery({ queryKey: ["events", filter], queryFn: () => api<{ events: EventItem[] }>(`/events?type=${filter}`) });

  return (
    <View style={styles.root} testID="events-screen">
      <ScreenHeader title="Acara" testID="events" action={{ icon: "add-circle-outline", onPress: () => router.push("/event-create"), testID: "events-create-button" }} />
      <View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filters}>
          {FILTERS.map((f) => (
            <Pressable key={f.key} testID={`events-filter-${f.key}`} onPress={() => setFilter(f.key)} style={[styles.chip, filter === f.key && styles.chipActive]}>
              <Text style={[styles.chipText, filter === f.key && styles.chipTextActive]}>{f.label}</Text>
            </Pressable>
          ))}
        </ScrollView>
      </View>
      {q.isLoading ? (
        <LoadingState />
      ) : q.isError ? (
        <ErrorState testID="events-error" message={(q.error as Error).message} onRetry={() => q.refetch()} />
      ) : (
        <FlatList
          testID="events-list"
          data={q.data?.events ?? []}
          keyExtractor={(e) => e.id}
          contentContainerStyle={{ padding: 16, gap: 16, paddingBottom: insets.bottom + 24 }}
          refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => { q.refetch(); }} tintColor={colors.brandPrimary} />}
          renderItem={({ item }) => <EventCard event={item} onPress={() => router.push(`/event/${item.id}`)} />}
          ListEmptyComponent={
            <View>
              <EmptyState testID="events-empty" icon="calendar-outline" title="Belum ada acara" subtitle="Buat acara pertama dan undang teman-temanmu." />
              <Pressable testID="events-empty-create" onPress={() => router.push("/event-create")} style={styles.emptyBtn}>
                <Text style={styles.emptyBtnText}>Buat acara</Text>
              </Pressable>
            </View>
          }
        />
      )}
    </View>
  );
}

function EventCard({ event, onPress }: { event: EventItem; onPress: () => void }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const { day, month } = dateParts(event.start_date);
  return (
    <Pressable testID={`event-card-${event.id}`} onPress={onPress} style={({ pressed }) => [styles.card, pressed && { opacity: 0.85 }]}>
      <View>
        {event.cover ? <Image source={{ uri: event.cover }} style={styles.cover} contentFit="cover" /> : <View style={[styles.cover, styles.coverEmpty]}><Ionicons name="calendar" size={36} color={colors.brandPrimary} /></View>}
        <View style={styles.dateBadge}>
          <Text style={styles.badgeMonth}>{month}</Text>
          <Text style={styles.badgeDay}>{day}</Text>
        </View>
      </View>
      <View style={styles.body}>
        <Text style={styles.when}>{formatDate(event.start_date)} · {event.start_time}</Text>
        <Text style={styles.name} numberOfLines={2}>{event.name}</Text>
        <View style={styles.row}>
          <Ionicons name="location-outline" size={14} color={colors.muted} />
          <Text style={styles.meta} numberOfLines={1}>{event.location}</Text>
        </View>
        {(event.going_count > 0 || event.interested_count > 0) && (
          <Text style={styles.meta}>{event.going_count} akan hadir · {event.interested_count} tertarik</Text>
        )}
      </View>
    </Pressable>
  );
}

const useStyles = makeStyles((c) => ({
  root: { flex: 1, backgroundColor: c.surface },
  filters: { paddingHorizontal: 16, paddingVertical: 12, gap: 8 },
  chip: { height: 36, paddingHorizontal: 14, borderRadius: 18, borderWidth: 1, borderColor: c.border, justifyContent: "center" },
  chipActive: { backgroundColor: c.brandPrimary, borderColor: c.brandPrimary },
  chipText: { fontSize: 14, color: c.onSurface, fontWeight: "500" },
  chipTextActive: { color: c.onBrandPrimary },
  card: { borderRadius: 16, backgroundColor: c.surface, borderWidth: 1, borderColor: c.divider, overflow: "hidden" },
  cover: { width: "100%", aspectRatio: 16 / 9, backgroundColor: c.surfaceSecondary },
  coverEmpty: { alignItems: "center", justifyContent: "center", backgroundColor: c.brandTertiary },
  dateBadge: { position: "absolute", left: 12, top: 12, width: 52, borderRadius: 10, backgroundColor: c.surface, alignItems: "center", paddingVertical: 4 },
  badgeMonth: { fontSize: 11, fontWeight: "700", color: c.brandPrimary },
  badgeDay: { fontSize: 20, fontWeight: "800", color: c.onSurface },
  body: { padding: 14, gap: 4 },
  when: { fontSize: 13, fontWeight: "600", color: c.brandPrimary },
  name: { fontSize: 17, fontWeight: "700", color: c.onSurface },
  row: { flexDirection: "row", alignItems: "center", gap: 4 },
  meta: { fontSize: 13, color: c.muted, flexShrink: 1 },
  emptyBtn: { alignSelf: "center", height: 44, paddingHorizontal: 24, borderRadius: 22, backgroundColor: c.brandPrimary, justifyContent: "center" },
  emptyBtnText: { color: c.onBrandPrimary, fontWeight: "700", fontSize: 15 },
}));
