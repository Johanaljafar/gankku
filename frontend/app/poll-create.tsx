import Ionicons from "@react-native-vector-icons/ionicons";
import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { useState } from "react";
import { Pressable, Text, View } from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { api } from "@/src/api";
import { Field, PrimaryButton } from "@/src/components/form-ui";
import { ScreenHeader } from "@/src/components/screen-header";
import { useToast } from "@/src/components/toast";
import { makeStyles, useTheme } from "@/src/theme";

const MAX = 6;

export default function PollCreate() {
  const styles = useStyles();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const toast = useToast();
  const qc = useQueryClient();
  const [question, setQuestion] = useState("");
  const [options, setOptions] = useState(["", ""]);
  const [busy, setBusy] = useState(false);

  const setOption = (i: number, v: string) => setOptions((o) => o.map((x, j) => (j === i ? v : x)));

  const submit = async () => {
    const opts = options.map((o) => o.trim()).filter(Boolean);
    if (question.trim().length < 3) return toast("Tulis pertanyaan polling", "error");
    if (opts.length < 2) return toast("Isi minimal 2 pilihan", "error");
    if (new Set(opts.map((o) => o.toLowerCase())).size !== opts.length) return toast("Pilihan tidak boleh sama", "error");
    setBusy(true);
    try {
      await api("/polls", { method: "POST", body: { question: question.trim(), options: opts } });
      await qc.invalidateQueries({ queryKey: ["polls"] });
      qc.invalidateQueries({ queryKey: ["feed"] });
      toast("Polling dibagikan", "success");
      if (router.canGoBack()) router.back();
      else router.replace("/(tabs)/reels");
    } catch (e: any) {
      toast(e.message, "error");
      setBusy(false);
    }
  };

  return (
    <View style={styles.root} testID="poll-create-screen">
      <ScreenHeader title="Buat Polling" testID="poll-create" fallback="/(tabs)/reels" />
      <KeyboardAwareScrollView bottomOffset={24} keyboardShouldPersistTaps="handled" contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 24 }]}>
        <Field testID="poll-question-input" label="Pertanyaan" value={question} onChangeText={setQuestion} placeholder="Misal: Nonton di mana malam ini?" maxLength={300} multiline />
        {options.map((o, i) => (
          <View key={i} style={styles.optionRow}>
            <Field testID={`poll-option-input-${i}`} style={{ flex: 1 }} label={`Pilihan ${i + 1}`} value={o} onChangeText={(v) => setOption(i, v)} placeholder={`Pilihan ${i + 1}`} maxLength={80} />
            {options.length > 2 && (
              <Pressable testID={`poll-option-remove-${i}`} onPress={() => setOptions((x) => x.filter((_, j) => j !== i))} style={styles.remove} hitSlop={6}>
                <Ionicons name="close-circle" size={24} color={colors.muted} />
              </Pressable>
            )}
          </View>
        ))}
        {options.length < MAX && (
          <Pressable testID="poll-add-option" onPress={() => setOptions((x) => [...x, ""])} style={styles.add}>
            <Ionicons name="add-circle-outline" size={20} color={colors.brandPrimary} />
            <Text style={styles.addText}>Tambah pilihan</Text>
          </Pressable>
        )}
        <PrimaryButton testID="poll-submit-button" label="Bagikan polling" onPress={submit} busy={busy} />
      </KeyboardAwareScrollView>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  root: { flex: 1, backgroundColor: c.surface },
  content: { padding: 16 },
  optionRow: { flexDirection: "row", alignItems: "flex-end", gap: 8 },
  remove: { height: 50, width: 36, alignItems: "center", justifyContent: "center" },
  add: { flexDirection: "row", alignItems: "center", gap: 6, height: 44, marginTop: 8 },
  addText: { fontSize: 15, fontWeight: "600", color: c.brandPrimary },
}));
