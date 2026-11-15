import Ionicons from "@react-native-vector-icons/ionicons";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Image } from "expo-image";
import { useLocalSearchParams, useRouter } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { useState } from "react";
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, Share, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { api, Fund } from "@/src/api";
import { Avatar } from "@/src/components/avatar";
import { PrimaryButton, ProgressBar } from "@/src/components/form-ui";
import { ScreenHeader } from "@/src/components/screen-header";
import { ErrorState, LoadingState } from "@/src/components/state-views";
import { useToast } from "@/src/components/toast";
import { formatMoney } from "@/src/utils/format";
import { makeStyles, useTheme } from "@/src/theme";

export default function FundDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const styles = useStyles();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const toast = useToast();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["fund", id], queryFn: () => api<Fund>(`/funding/${id}`) });
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const f = q.data;

  // Payment runs on the Gankku website (its own payment gateway); refresh totals when the user comes back.
  const donate = async () => {
    if (!f) return;
    await WebBrowser.openBrowserAsync(f.url);
    q.refetch();
  };

  const share = async () => {
    if (!f) return;
    try {
      await Share.share({ message: `Bantu "${f.title}" di Gankku: ${f.url}`, url: f.url });
    } catch {
      // dismissed
    }
  };

  const remove = async () => {
    if (!confirmDelete) return setConfirmDelete(true);
    setDeleting(true);
    try {
      await api(`/funding/${id}`, { method: "DELETE" });
      qc.invalidateQueries({ queryKey: ["funding"] });
      toast("Penggalangan dana dihapus", "success");
      router.canGoBack() ? router.back() : router.replace("/funding");
    } catch (e: any) {
      toast(e.message, "error");
      setDeleting(false);
    }
  };

  return (
    <View style={styles.root} testID="fund-screen">
      <ScreenHeader title="Penggalangan Dana" testID="fund" fallback="/funding" action={f ? { icon: "share-outline", onPress: share, testID: "fund-share-button" } : undefined} />
      {q.isLoading ? (
        <LoadingState />
      ) : q.isError || !f ? (
        <ErrorState testID="fund-error" message={(q.error as Error)?.message ?? ""} onRetry={() => q.refetch()} />
      ) : (
        <>
          <ScrollView
            contentContainerStyle={{ paddingBottom: 24 }}
            refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => { q.refetch(); }} tintColor={colors.brandPrimary} />}
          >
            {f.image ? <Image source={{ uri: f.image }} style={styles.img} contentFit="cover" testID="fund-image" /> : <View style={[styles.img, styles.imgEmpty]}><Ionicons name="heart" size={48} color={colors.brandPrimary} /></View>}
            <View style={styles.body}>
              <Text style={styles.title} testID="fund-title">{f.title}</Text>
              <View style={styles.progress}>
                <Text style={styles.raised} testID="fund-raised">{formatMoney(f.raised)}</Text>
                <Text style={styles.meta}>terkumpul dari target {formatMoney(f.amount)}</Text>
                <ProgressBar percent={f.percent} testID="fund-progress" />
                <View style={styles.stats}>
                  <Text style={styles.stat}>{Math.round(f.percent)}% tercapai</Text>
                  <Text style={styles.stat}>{f.donations} donasi</Text>
                </View>
              </View>

              <Pressable testID="fund-owner" onPress={() => router.push(`/user/${f.user.id}`)} style={styles.owner}>
                <Avatar uri={f.user.avatar} name={f.user.name} size={44} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.ownerLabel}>Penggalang dana</Text>
                  <Text style={styles.ownerName}>{f.user.name}</Text>
                </View>
                <Ionicons name="chevron-forward" size={18} color={colors.muted} />
              </Pressable>

              <Text style={styles.section}>Cerita</Text>
              <Text style={styles.desc} testID="fund-description">{f.description}</Text>

              <Text style={styles.section}>Donasi terbaru</Text>
              {f.recent_donations && f.recent_donations.length > 0 ? (
                f.recent_donations.map((d, i) => (
                  <View key={`${d.user.id}-${i}`} style={styles.donor}>
                    <Avatar uri={d.user.avatar} name={d.user.name} size={36} />
                    <Text style={styles.donorName} numberOfLines={1}>{d.user.name}</Text>
                    <Text style={styles.donorAmount}>{formatMoney(d.amount)}</Text>
                  </View>
                ))
              ) : (
                <Text style={styles.meta} testID="fund-no-donations">Belum ada donasi. Jadilah yang pertama!</Text>
              )}

              {f.is_owner && (
                <Pressable testID="fund-delete-button" onPress={remove} disabled={deleting} style={styles.delete}>
                  {deleting ? <ActivityIndicator color={colors.error} /> : <Text style={styles.deleteText}>{confirmDelete ? "Ketuk lagi untuk menghapus" : "Hapus penggalangan dana"}</Text>}
                </Pressable>
              )}
            </View>
          </ScrollView>
          <View style={[styles.footer, { paddingBottom: insets.bottom + 12 }]}>
            <PrimaryButton testID="fund-donate-button" label="Donasi sekarang" icon="heart" onPress={donate} />
            <Text style={styles.note}>Pembayaran diproses aman di situs Gankku</Text>
          </View>
        </>
      )}
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  root: { flex: 1, backgroundColor: c.surface },
  img: { width: "100%", aspectRatio: 16 / 9, backgroundColor: c.surfaceSecondary },
  imgEmpty: { alignItems: "center", justifyContent: "center", backgroundColor: c.brandTertiary },
  body: { padding: 16 },
  title: { fontSize: 22, fontWeight: "800", color: c.onSurface },
  progress: { marginTop: 14, gap: 6, padding: 14, borderRadius: 14, backgroundColor: c.surfaceSecondary },
  raised: { fontSize: 24, fontWeight: "800", color: c.brandPrimary },
  meta: { fontSize: 13, color: c.muted },
  stats: { flexDirection: "row", justifyContent: "space-between" },
  stat: { fontSize: 13, fontWeight: "600", color: c.onSurface },
  owner: { flexDirection: "row", alignItems: "center", gap: 12, marginTop: 16 },
  ownerLabel: { fontSize: 12, color: c.muted },
  ownerName: { fontSize: 15, fontWeight: "600", color: c.onSurface },
  section: { fontSize: 16, fontWeight: "700", color: c.onSurface, marginTop: 20, marginBottom: 8 },
  desc: { fontSize: 15, color: c.onSurface, lineHeight: 22 },
  donor: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 6 },
  donorName: { flex: 1, fontSize: 14, fontWeight: "600", color: c.onSurface },
  donorAmount: { fontSize: 14, fontWeight: "700", color: c.brandPrimary },
  delete: { marginTop: 28, height: 48, borderRadius: 12, borderWidth: 1, borderColor: c.error, alignItems: "center", justifyContent: "center" },
  deleteText: { fontSize: 15, fontWeight: "700", color: c.error },
  footer: { paddingHorizontal: 16, borderTopWidth: 1, borderTopColor: c.divider, backgroundColor: c.surface },
  note: { fontSize: 12, color: c.muted, textAlign: "center", marginTop: 6 },
}));
