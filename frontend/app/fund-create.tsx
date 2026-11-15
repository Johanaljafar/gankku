import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { useState } from "react";
import { Text, View } from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Fund, upload } from "@/src/api";
import { CoverPicker, Field, PrimaryButton } from "@/src/components/form-ui";
import { ScreenHeader } from "@/src/components/screen-header";
import { useToast } from "@/src/components/toast";
import { formatMoney } from "@/src/utils/format";
import { LocalFile } from "@/src/utils/upload";
import { makeStyles } from "@/src/theme";

export default function FundCreate() {
  const styles = useStyles();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const toast = useToast();
  const qc = useQueryClient();
  const [image, setImage] = useState<LocalFile | null>(null);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [amount, setAmount] = useState("");
  const [busy, setBusy] = useState(false);
  const target = Number(amount || 0);

  const submit = async () => {
    if (!image) return toast("Tambahkan foto untuk penggalangan dana", "error");
    if (title.trim().length < 5) return toast("Judul minimal 5 karakter", "error");
    if (description.trim().length < 10) return toast("Cerita minimal 10 karakter", "error");
    if (!target) return toast("Isi target dana", "error");
    setBusy(true);
    try {
      const f = await upload<Fund>("/funding", { title: title.trim(), description: description.trim(), amount: String(target) }, { image });
      qc.invalidateQueries({ queryKey: ["funding"] });
      toast("Penggalangan dana dibuat", "success");
      if (f?.id) router.replace(`/fund/${f.id}`);
      else router.back();
    } catch (e: any) {
      toast(e.message, "error");
      setBusy(false);
    }
  };

  return (
    <View style={styles.root} testID="fund-create-screen">
      <ScreenHeader title="Galang Dana" testID="fund-create" fallback="/funding" />
      <KeyboardAwareScrollView bottomOffset={24} keyboardShouldPersistTaps="handled" contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 24 }]}>
        <CoverPicker file={image} onChange={setImage} label="Tambah foto (wajib)" testID="fund-image-picker" />
        <Field testID="fund-title-input" label="Judul" value={title} onChangeText={setTitle} placeholder="Misal: Bantu renovasi sekolah desa" maxLength={100} />
        <Field testID="fund-amount-input" label="Target dana" value={amount} onChangeText={(t) => setAmount(t.replace(/\D/g, "").slice(0, 12))} placeholder="5000000" keyboardType="number-pad" />
        {target > 0 && <Text style={styles.hint} testID="fund-amount-preview">{formatMoney(target)}</Text>}
        <Field testID="fund-description-input" label="Cerita" value={description} onChangeText={setDescription} placeholder="Jelaskan untuk apa dana ini dan siapa yang dibantu" multiline />
        <PrimaryButton testID="fund-submit-button" label="Mulai galang dana" onPress={submit} busy={busy} />
      </KeyboardAwareScrollView>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  root: { flex: 1, backgroundColor: c.surface },
  content: { padding: 16 },
  hint: { fontSize: 13, color: c.brandPrimary, fontWeight: "600", marginTop: 6 },
}));
