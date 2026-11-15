import Ionicons from "@react-native-vector-icons/ionicons";
import { useQueryClient } from "@tanstack/react-query";
import * as Haptics from "expo-haptics";
import { Image } from "expo-image";
import * as ImagePicker from "expo-image-picker";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import { ActivityIndicator, Platform, Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { KeyboardStickyView } from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { createPost } from "@/src/api";
import { useToast } from "@/src/components/toast";
import { makeStyles, useTheme } from "@/src/theme";

export default function CreatePost() {
  const styles = useStyles();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const params = useLocalSearchParams<{ group_id?: string; page_id?: string; target?: string }>();
  const toast = useToast();
  const qc = useQueryClient();
  const [text, setText] = useState("");
  const [photo, setPhoto] = useState<ImagePicker.ImagePickerAsset | null>(null);
  const [posting, setPosting] = useState(false);

  const close = () => (router.canGoBack() ? router.back() : router.replace("/(tabs)"));

  const pick = async () => {
    // System photo picker: no library permission needed on iOS 14+/Android 13+.
    const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], quality: 0.8 });
    if (!res.canceled && res.assets[0]) setPhoto(res.assets[0]);
  };

  const submit = async () => {
    if (!text.trim() && !photo) return toast("Tulis sesuatu atau tambahkan foto", "error");
    setPosting(true);
    try {
      await createPost(
        text.trim(),
        photo ? { uri: photo.uri, name: photo.fileName || "photo.jpg", mimeType: photo.mimeType || "image/jpeg" } : undefined,
        { group_id: params.group_id, page_id: params.page_id },
      );
      if (Platform.OS !== "web") Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      qc.invalidateQueries({ queryKey: ["feed"] });
      qc.invalidateQueries({ queryKey: ["user-posts"] });
      qc.invalidateQueries({ queryKey: ["group-posts"] });
      qc.invalidateQueries({ queryKey: ["page-posts"] });
      toast("Post berhasil dibagikan", "success");
      close();
    } catch (e: any) {
      toast(e.message, "error");
    } finally {
      setPosting(false);
    }
  };

  const canPost = (!!text.trim() || !!photo) && !posting;

  return (
    <View style={styles.root} testID="create-post-screen">
      <View style={[styles.header, { paddingTop: Platform.OS === "ios" ? 12 : insets.top + 8 }]}>
        <Pressable testID="create-post-cancel" onPress={close} hitSlop={8} style={styles.headerBtn}>
          <Text style={styles.cancel}>Batal</Text>
        </Pressable>
        <Text style={styles.title}>Buat Post</Text>
        <Pressable testID="create-post-submit" onPress={submit} disabled={!canPost} style={[styles.postBtn, !canPost && { opacity: 0.5 }]}>
          {posting ? <ActivityIndicator color={colors.onBrandPrimary} size="small" /> : <Text style={styles.postText}>Kirim</Text>}
        </Pressable>
      </View>

      <ScrollView style={styles.flex} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        {params.target ? (
          <View style={styles.targetPill} testID="create-post-target">
            <Ionicons name="people-outline" size={14} color={colors.onBrandTertiary} />
            <Text style={styles.targetText}>Diposting ke {params.target}</Text>
          </View>
        ) : null}
        <TextInput
          testID="create-post-input"
          value={text}
          onChangeText={setText}
          placeholder="Apa kabar hari ini?"
          placeholderTextColor={colors.muted}
          multiline
          autoFocus
          style={styles.input}
        />
        {photo && (
          <View style={styles.preview} testID="create-post-photo-preview">
            <Image source={{ uri: photo.uri }} style={styles.previewImg} contentFit="cover" />
            <Pressable testID="create-post-remove-photo" onPress={() => setPhoto(null)} style={styles.remove} hitSlop={6}>
              <Ionicons name="close" size={18} color={colors.onSurfaceInverse} />
            </Pressable>
          </View>
        )}
      </ScrollView>

      <KeyboardStickyView offset={{ closed: 0, opened: insets.bottom }}>
        <View style={[styles.toolbar, { paddingBottom: insets.bottom + 8 }]}>
          <Pressable testID="create-post-add-photo" onPress={pick} style={styles.tool}>
            <Ionicons name="image-outline" size={22} color={colors.brandPrimary} />
            <Text style={styles.toolText}>Foto</Text>
          </Pressable>
        </View>
      </KeyboardStickyView>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  root: { flex: 1, backgroundColor: c.surface },
  flex: { flex: 1 },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 16, paddingBottom: 12, borderBottomWidth: 1, borderBottomColor: c.divider },
  headerBtn: { minWidth: 60, height: 44, justifyContent: "center" },
  cancel: { fontSize: 16, color: c.onSurface },
  title: { fontSize: 17, fontWeight: "600", color: c.onSurface },
  postBtn: { minWidth: 72, height: 36, borderRadius: 999, backgroundColor: c.brandPrimary, alignItems: "center", justifyContent: "center", paddingHorizontal: 16 },
  postText: { color: c.onBrandPrimary, fontWeight: "600", fontSize: 15 },
  content: { padding: 16 },
  targetPill: { flexDirection: "row", alignItems: "center", gap: 6, alignSelf: "flex-start", backgroundColor: c.brandTertiary, paddingHorizontal: 12, height: 32, borderRadius: 16, marginBottom: 12 },
  targetText: { color: c.onBrandTertiary, fontSize: 13, fontWeight: "600" },
  input: { fontSize: 18, lineHeight: 26, color: c.onSurface, minHeight: 140, textAlignVertical: "top" },
  preview: { marginTop: 16, borderRadius: 12, overflow: "hidden" },
  previewImg: { width: "100%", aspectRatio: 4 / 3, backgroundColor: c.surfaceTertiary },
  remove: { position: "absolute", top: 8, right: 8, width: 32, height: 32, borderRadius: 16, backgroundColor: c.surfaceInverse, alignItems: "center", justifyContent: "center" },
  toolbar: { flexDirection: "row", paddingHorizontal: 12, paddingTop: 8, borderTopWidth: 1, borderTopColor: c.divider, backgroundColor: c.surface },
  tool: { flexDirection: "row", alignItems: "center", gap: 6, height: 44, paddingHorizontal: 12, borderRadius: 999, backgroundColor: c.brandTertiary },
  toolText: { color: c.onBrandTertiary, fontWeight: "600", fontSize: 14 },
}));
