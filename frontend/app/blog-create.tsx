import Ionicons from "@react-native-vector-icons/ionicons";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { useState } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { api, upload } from "@/src/api";
import { CoverPicker, Field, PrimaryButton } from "@/src/components/form-ui";
import { ScreenHeader } from "@/src/components/screen-header";
import { useToast } from "@/src/components/toast";
import { LocalFile } from "@/src/utils/upload";
import { makeStyles, useTheme } from "@/src/theme";

export default function BlogCreate() {
  const styles = useStyles();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const toast = useToast();
  const qc = useQueryClient();
  const cats = useQuery({ queryKey: ["blog-categories"], queryFn: () => api<{ categories: { id: string; name: string }[] }>("/blogs/categories"), staleTime: Infinity });
  const [cover, setCover] = useState<LocalFile | null>(null);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [content, setContent] = useState("");
  const [category, setCategory] = useState("");
  const [tags, setTags] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    if (!cover) return toast("Tambahkan foto sampul", "error");
    if (title.trim().length < 10) return toast("Judul minimal 10 karakter", "error");
    if (description.trim().length < 33) return toast("Ringkasan minimal 33 karakter", "error");
    if (content.trim().length < 30) return toast("Isi artikel minimal 30 karakter", "error");
    if (!category) return toast("Pilih kategori", "error");
    setBusy(true);
    try {
      const r = await upload<{ id: string; pending: boolean }>(
        "/blogs",
        { title: title.trim(), description: description.trim(), content: content.trim(), category, tags },
        { thumbnail: cover },
      );
      qc.invalidateQueries({ queryKey: ["blogs"] });
      if (r.pending) {
        toast("Artikel terkirim dan menunggu persetujuan admin", "success");
        router.back();
      } else {
        toast("Artikel diterbitkan", "success");
        if (r.id) router.replace(`/blog/${r.id}`);
        else router.back();
      }
    } catch (e: any) {
      toast(e.message, "error");
      setBusy(false);
    }
  };

  return (
    <View style={styles.root} testID="blog-create-screen">
      <ScreenHeader title="Tulis Blog" testID="blog-create" fallback="/(tabs)/reels" />
      <KeyboardAwareScrollView bottomOffset={24} keyboardShouldPersistTaps="handled" contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 24 }]}>
        <CoverPicker file={cover} onChange={setCover} label="Tambah foto sampul (wajib)" testID="blog-cover-picker" />
        <Field testID="blog-title-input" label="Judul" value={title} onChangeText={setTitle} placeholder="Judul artikel yang menarik" maxLength={150} />
        <Field testID="blog-description-input" label="Ringkasan" value={description} onChangeText={setDescription} placeholder="Satu-dua kalimat tentang isi artikel" maxLength={300} multiline />
        <Text style={styles.count}>{description.trim().length}/33 minimal</Text>
        <Text style={styles.label}>Kategori</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.cats}>
          {(cats.data?.categories ?? []).map((c) => (
            <Pressable key={c.id} testID={`blog-category-${c.id}`} onPress={() => setCategory(c.id)} style={[styles.chip, category === c.id && styles.chipActive]}>
              <Text style={[styles.chipText, category === c.id && styles.chipTextActive]}>{c.name}</Text>
            </Pressable>
          ))}
          {cats.isLoading && <Text style={styles.count}>Memuat kategori...</Text>}
        </ScrollView>
        <Field testID="blog-content-input" label="Isi artikel" value={content} onChangeText={setContent} placeholder={"Tulis artikelmu di sini. Pisahkan paragraf dengan baris kosong.\n\nTempel link YouTube, TikTok, Instagram, atau Facebook agar videonya tampil."} multiline inputStyle={styles.big} />
        <View style={styles.tip}>
          <Ionicons name="logo-youtube" size={16} color={colors.muted} />
          <Text style={styles.tipText}>Link video media sosial otomatis diputar saat artikel dibaca.</Text>
        </View>
        <Field testID="blog-tags-input" label="Tag (pisahkan dengan koma)" value={tags} onChangeText={setTags} placeholder="teknologi, tips, berita" autoCapitalize="none" />
        <PrimaryButton testID="blog-submit-button" label="Terbitkan" onPress={submit} busy={busy} icon="paper-plane" />
      </KeyboardAwareScrollView>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  root: { flex: 1, backgroundColor: c.surface },
  content: { padding: 16 },
  label: { fontSize: 13, fontWeight: "600", color: c.onSurface, marginTop: 12, marginBottom: 6 },
  count: { fontSize: 12, color: c.muted, marginTop: 4 },
  cats: { gap: 8, paddingVertical: 2 },
  chip: { height: 44, paddingHorizontal: 14, borderRadius: 22, borderWidth: 1, borderColor: c.border, justifyContent: "center" },
  chipActive: { backgroundColor: c.brandPrimary, borderColor: c.brandPrimary },
  chipText: { fontSize: 14, color: c.onSurface, fontWeight: "500" },
  chipTextActive: { color: c.onBrandPrimary },
  big: { minHeight: 220, height: undefined },
  tip: { flexDirection: "row", gap: 6, alignItems: "center", marginTop: 6 },
  tipText: { flex: 1, fontSize: 12, color: c.muted },
}));
