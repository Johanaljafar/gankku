import Ionicons from "@react-native-vector-icons/ionicons";
import { useQueryClient } from "@tanstack/react-query";
import * as Haptics from "expo-haptics";
import { useState } from "react";
import { ActivityIndicator, Platform, Pressable, Text, View } from "react-native";

import { api, Poll } from "@/src/api";
import { useToast } from "@/src/components/toast";
import { makeStyles, useTheme } from "@/src/theme";

/** Tap an option to vote; afterwards every option shows its share of the votes. */
export function PollCard({ poll: initial, postId }: { poll: Poll; postId: string }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const toast = useToast();
  const qc = useQueryClient();
  const [poll, setPoll] = useState(initial);
  const [busy, setBusy] = useState<string | null>(null);
  const voted = !!poll.voted_id;

  const vote = async (optionId: string) => {
    if (voted || busy) return;
    if (Platform.OS !== "web") Haptics.selectionAsync();
    setBusy(optionId);
    try {
      const next = await api<Poll>(`/polls/vote/${optionId}`, { method: "POST" });
      setPoll(next);
      qc.invalidateQueries({ queryKey: ["polls"] });
    } catch (e: any) {
      toast(e.message, "error");
    } finally {
      setBusy(null);
    }
  };

  return (
    <View style={styles.wrap} testID={`poll-${postId}`}>
      {poll.options.map((o) => {
        const mine = poll.voted_id === o.id;
        return (
          <Pressable key={o.id} testID={`poll-option-${o.id}`} onPress={() => vote(o.id)} disabled={voted || !!busy} style={[styles.option, mine && styles.optionMine]}>
            {voted && <View style={[styles.fill, { width: `${o.percent}%` }, mine && styles.fillMine]} />}
            <View style={styles.row}>
              {busy === o.id ? <ActivityIndicator size="small" color={colors.brandPrimary} /> : mine ? <Ionicons name="checkmark-circle" size={18} color={colors.brandPrimary} /> : null}
              <Text style={[styles.text, mine && styles.textMine]} numberOfLines={2}>{o.text}</Text>
              {voted && <Text style={styles.pct}>{o.percent}%</Text>}
            </View>
          </Pressable>
        );
      })}
      <Text style={styles.meta} testID={`poll-total-${postId}`}>{poll.total} suara{voted ? " · Anda sudah memilih" : " · Ketuk untuk memilih"}</Text>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  wrap: { paddingHorizontal: 14, gap: 8, marginTop: 4 },
  option: { minHeight: 46, borderRadius: 12, borderWidth: 1, borderColor: c.border, justifyContent: "center", overflow: "hidden" },
  optionMine: { borderColor: c.brandPrimary },
  fill: { position: "absolute", left: 0, top: 0, bottom: 0, backgroundColor: c.surfaceTertiary },
  fillMine: { backgroundColor: c.brandTertiary },
  row: { flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 14, paddingVertical: 10 },
  text: { flex: 1, fontSize: 15, color: c.onSurface, fontWeight: "500" },
  textMine: { fontWeight: "700" },
  pct: { fontSize: 14, fontWeight: "700", color: c.onSurface },
  meta: { fontSize: 12, color: c.muted },
}));
