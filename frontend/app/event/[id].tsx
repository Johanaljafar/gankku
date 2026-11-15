import Ionicons from "@react-native-vector-icons/ionicons";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Image } from "expo-image";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, Share, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { api, EventItem } from "@/src/api";
import { Avatar } from "@/src/components/avatar";
import { ScreenHeader } from "@/src/components/screen-header";
import { ErrorState, LoadingState } from "@/src/components/state-views";
import { useToast } from "@/src/components/toast";
import { formatDate } from "@/src/utils/format";
import { makeStyles, useTheme } from "@/src/theme";

export default function EventDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const styles = useStyles();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const toast = useToast();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["event", id], queryFn: () => api<EventItem>(`/events/${id}`) });
  const [busy, setBusy] = useState<"go" | "interest" | "delete" | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const ev = q.data;
  const isPast = !!ev && new Date(`${ev.end_date}T${ev.end_time || "23:59"}`).getTime() < Date.now();

  const toggle = async (kind: "go" | "interest") => {
    if (!ev) return;
    setBusy(kind);
    try {
      if (kind === "go") {
        const r = await api<{ is_going: boolean }>(`/events/${id}/go`, { method: "POST" });
        qc.setQueryData<EventItem>(["event", id], { ...ev, is_going: r.is_going, going_count: Math.max(0, ev.going_count + (r.is_going ? 1 : -1)) });
        toast(r.is_going ? "Anda akan hadir" : "Batal hadir", "success");
      } else {
        const r = await api<{ is_interested: boolean }>(`/events/${id}/interest`, { method: "POST" });
        qc.setQueryData<EventItem>(["event", id], { ...ev, is_interested: r.is_interested, interested_count: Math.max(0, ev.interested_count + (r.is_interested ? 1 : -1)) });
        toast(r.is_interested ? "Ditandai tertarik" : "Batal tertarik", "success");
      }
      qc.invalidateQueries({ queryKey: ["events"] });
    } catch (e: any) {
      toast(e.message, "error");
    } finally {
      setBusy(null);
    }
  };

  const remove = async () => {
    if (!confirmDelete) return setConfirmDelete(true);
    setBusy("delete");
    try {
      await api(`/events/${id}`, { method: "DELETE" });
      qc.invalidateQueries({ queryKey: ["events"] });
      toast("Acara dihapus", "success");
      router.canGoBack() ? router.back() : router.replace("/events");
    } catch (e: any) {
      toast(e.message, "error");
      setBusy(null);
    }
  };

  const share = async () => {
    if (!ev) return;
    try {
      await Share.share({ message: `${ev.name} — ${formatDate(ev.start_date)} ${ev.start_time}, ${ev.location}\n${ev.url}`, url: ev.url });
    } catch {
      // dismissed
    }
  };

  return (
    <View style={styles.root} testID="event-screen">
      <ScreenHeader title="Acara" testID="event" fallback="/events" action={ev ? { icon: "share-outline", onPress: share, testID: "event-share-button" } : undefined} />
      {q.isLoading ? (
        <LoadingState />
      ) : q.isError || !ev ? (
        <ErrorState testID="event-error" message={(q.error as Error)?.message ?? ""} onRetry={() => q.refetch()} />
      ) : (
        <ScrollView
          contentContainerStyle={{ paddingBottom: insets.bottom + 32 }}
          refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => { q.refetch(); }} tintColor={colors.brandPrimary} />}
        >
          {ev.cover ? <Image source={{ uri: ev.cover }} style={styles.cover} contentFit="cover" testID="event-cover" /> : <View style={[styles.cover, styles.coverEmpty]}><Ionicons name="calendar" size={48} color={colors.brandPrimary} /></View>}
          <View style={styles.body}>
            <Text style={styles.when} testID="event-when">{formatDate(ev.start_date)} · {ev.start_time}</Text>
            <Text style={styles.name} testID="event-name">{ev.name}</Text>

            {isPast ? (
              <View style={styles.pastBox} testID="event-past-notice">
                <Ionicons name="time-outline" size={18} color={colors.muted} />
                <Text style={styles.pastText}>Acara ini sudah berakhir</Text>
              </View>
            ) : (
            <View style={styles.actions}>
              <Pressable testID="event-going-button" onPress={() => toggle("go")} disabled={!!busy} style={[styles.action, ev.is_going ? styles.actionOn : styles.actionPrimary]}>
                {busy === "go" ? <ActivityIndicator color={ev.is_going ? colors.onSurface : colors.onBrandPrimary} /> : (
                  <>
                    <Ionicons name={ev.is_going ? "checkmark-circle" : "checkmark-circle-outline"} size={18} color={ev.is_going ? colors.onSurface : colors.onBrandPrimary} />
                    <Text style={[styles.actionText, !ev.is_going && { color: colors.onBrandPrimary }]}>{ev.is_going ? "Akan hadir" : "Hadir"}</Text>
                  </>
                )}
              </Pressable>
              <Pressable testID="event-interested-button" onPress={() => toggle("interest")} disabled={!!busy} style={[styles.action, styles.actionOn]}>
                {busy === "interest" ? <ActivityIndicator color={colors.onSurface} /> : (
                  <>
                    <Ionicons name={ev.is_interested ? "star" : "star-outline"} size={18} color={ev.is_interested ? colors.brandPrimary : colors.onSurface} />
                    <Text style={styles.actionText}>Tertarik</Text>
                  </>
                )}
              </Pressable>
            </View>
            )}

            <InfoRow icon="time-outline" title={`${formatDate(ev.start_date)} ${ev.start_time}`} sub={`sampai ${formatDate(ev.end_date)} ${ev.end_time}`} />
            <InfoRow icon="location-outline" title={ev.location} sub="Lokasi" />
            <InfoRow icon="people-outline" title={`${ev.going_count} akan hadir`} sub={`${ev.interested_count} tertarik`} testID="event-counts" />

            {ev.going_users && ev.going_users.length > 0 && (
              <View style={styles.avatars}>
                {ev.going_users.map((u) => (
                  <Pressable key={u.id} onPress={() => router.push(`/user/${u.id}`)} style={styles.avatarWrap}>
                    <Avatar uri={u.avatar} name={u.name} size={36} />
                  </Pressable>
                ))}
              </View>
            )}

            <Text style={styles.section}>Tentang acara</Text>
            <Text style={styles.desc} testID="event-description">{ev.description}</Text>

            <Text style={styles.section}>Penyelenggara</Text>
            <Pressable testID="event-host" onPress={() => router.push(`/user/${ev.host.id}`)} style={styles.host}>
              <Avatar uri={ev.host.avatar} name={ev.host.name} size={44} />
              <View style={{ flex: 1 }}>
                <Text style={styles.hostName}>{ev.host.name}</Text>
                <Text style={styles.hostSub}>@{ev.host.username}</Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={colors.muted} />
            </Pressable>

            {ev.is_owner && (
              <Pressable testID="event-delete-button" onPress={remove} disabled={busy === "delete"} style={styles.delete}>
                {busy === "delete" ? <ActivityIndicator color={colors.error} /> : (
                  <Text style={styles.deleteText}>{confirmDelete ? "Ketuk lagi untuk menghapus" : "Hapus acara"}</Text>
                )}
              </Pressable>
            )}
          </View>
        </ScrollView>
      )}
    </View>
  );
}

function InfoRow({ icon, title, sub, testID }: { icon: React.ComponentProps<typeof Ionicons>["name"]; title: string; sub: string; testID?: string }) {
  const styles = useStyles();
  const { colors } = useTheme();
  return (
    <View style={styles.info} testID={testID}>
      <View style={styles.infoIcon}>
        <Ionicons name={icon} size={20} color={colors.brandPrimary} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={styles.infoTitle}>{title}</Text>
        <Text style={styles.infoSub}>{sub}</Text>
      </View>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  root: { flex: 1, backgroundColor: c.surface },
  cover: { width: "100%", aspectRatio: 16 / 9, backgroundColor: c.surfaceSecondary },
  coverEmpty: { alignItems: "center", justifyContent: "center", backgroundColor: c.brandTertiary },
  body: { padding: 16, gap: 4 },
  when: { fontSize: 14, fontWeight: "700", color: c.brandPrimary },
  name: { fontSize: 24, fontWeight: "800", color: c.onSurface, marginTop: 2 },
  actions: { flexDirection: "row", gap: 8, marginTop: 14, marginBottom: 8 },
  action: { flex: 1, flexDirection: "row", gap: 6, height: 44, borderRadius: 10, alignItems: "center", justifyContent: "center" },
  actionPrimary: { backgroundColor: c.brandPrimary },
  actionOn: { backgroundColor: c.surfaceTertiary },
  pastBox: { flexDirection: "row", gap: 8, alignItems: "center", height: 44, borderRadius: 10, backgroundColor: c.surfaceSecondary, paddingHorizontal: 14, marginTop: 14, marginBottom: 8 },
  pastText: { fontSize: 14, fontWeight: "600", color: c.muted },
  actionText: { fontSize: 15, fontWeight: "700", color: c.onSurface },
  info: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 8 },
  infoIcon: { width: 40, height: 40, borderRadius: 10, backgroundColor: c.brandTertiary, alignItems: "center", justifyContent: "center" },
  infoTitle: { fontSize: 15, fontWeight: "600", color: c.onSurface },
  infoSub: { fontSize: 13, color: c.muted, marginTop: 1 },
  avatars: { flexDirection: "row", flexWrap: "wrap", gap: 6, paddingLeft: 52 },
  avatarWrap: { borderRadius: 18 },
  section: { fontSize: 16, fontWeight: "700", color: c.onSurface, marginTop: 20, marginBottom: 6 },
  desc: { fontSize: 15, color: c.onSurface, lineHeight: 22 },
  host: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 6 },
  hostName: { fontSize: 15, fontWeight: "600", color: c.onSurface },
  hostSub: { fontSize: 13, color: c.muted },
  delete: { marginTop: 28, height: 48, borderRadius: 12, borderWidth: 1, borderColor: c.error, alignItems: "center", justifyContent: "center" },
  deleteText: { fontSize: 15, fontWeight: "700", color: c.error },
}));
