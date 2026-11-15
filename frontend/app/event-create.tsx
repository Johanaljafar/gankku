import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { useState } from "react";
import { View } from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { EventItem, upload } from "@/src/api";
import { CoverPicker, Field, PrimaryButton } from "@/src/components/form-ui";
import { ScreenHeader } from "@/src/components/screen-header";
import { useToast } from "@/src/components/toast";
import { isValidDate, isValidTime, maskDate, maskTime, todayIso } from "@/src/utils/format";
import { LocalFile } from "@/src/utils/upload";
import { makeStyles } from "@/src/theme";

export default function EventCreate() {
  const styles = useStyles();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const toast = useToast();
  const qc = useQueryClient();
  const [cover, setCover] = useState<LocalFile | null>(null);
  const [name, setName] = useState("");
  const [location, setLocation] = useState("");
  const [description, setDescription] = useState("");
  const [startDate, setStartDate] = useState(todayIso(7));
  const [startTime, setStartTime] = useState("19:00");
  const [endDate, setEndDate] = useState(todayIso(7));
  const [endTime, setEndTime] = useState("21:00");
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    if (name.trim().length < 5) return toast("Nama acara minimal 5 karakter", "error");
    if (!location.trim()) return toast("Isi lokasi acara", "error");
    if (description.trim().length < 10) return toast("Deskripsi minimal 10 karakter", "error");
    if (!isValidDate(startDate) || !isValidDate(endDate)) return toast("Tanggal harus format TTTT-BB-HH", "error");
    if (!isValidTime(startTime) || !isValidTime(endTime)) return toast("Jam harus format JJ:MM", "error");
    if (`${endDate} ${endTime}` <= `${startDate} ${startTime}`) return toast("Waktu selesai harus setelah waktu mulai", "error");
    setBusy(true);
    try {
      const ev = await upload<EventItem>(
        "/events",
        { name: name.trim(), location: location.trim(), description: description.trim(), start_date: startDate, start_time: startTime, end_date: endDate, end_time: endTime },
        cover ? { cover } : {},
      );
      qc.invalidateQueries({ queryKey: ["events"] });
      toast("Acara dibuat", "success");
      if (ev?.id) router.replace(`/event/${ev.id}`);
      else router.back();
    } catch (e: any) {
      toast(e.message, "error");
      setBusy(false);
    }
  };

  return (
    <View style={styles.root} testID="event-create-screen">
      <ScreenHeader title="Buat Acara" testID="event-create" fallback="/events" />
      <KeyboardAwareScrollView bottomOffset={24} keyboardShouldPersistTaps="handled" contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 24 }]}>
        <CoverPicker file={cover} onChange={setCover} label="Tambah foto sampul (opsional)" testID="event-cover-picker" />
        <Field testID="event-name-input" label="Nama acara" value={name} onChangeText={setName} placeholder="Misal: Kopdar Gankku Jakarta" maxLength={100} />
        <Field testID="event-location-input" label="Lokasi" value={location} onChangeText={setLocation} placeholder="Alamat atau nama tempat" />
        <Field testID="event-description-input" label="Deskripsi" value={description} onChangeText={setDescription} placeholder="Ceritakan tentang acaramu" multiline />
        <View style={styles.row}>
          <Field testID="event-start-date-input" style={styles.flex} label="Tanggal mulai" value={startDate} onChangeText={(t) => setStartDate(maskDate(t))} placeholder="TTTT-BB-HH" keyboardType="number-pad" />
          <Field testID="event-start-time-input" style={styles.time} label="Jam mulai" value={startTime} onChangeText={(t) => setStartTime(maskTime(t))} placeholder="JJ:MM" keyboardType="number-pad" />
        </View>
        <View style={styles.row}>
          <Field testID="event-end-date-input" style={styles.flex} label="Tanggal selesai" value={endDate} onChangeText={(t) => setEndDate(maskDate(t))} placeholder="TTTT-BB-HH" keyboardType="number-pad" />
          <Field testID="event-end-time-input" style={styles.time} label="Jam selesai" value={endTime} onChangeText={(t) => setEndTime(maskTime(t))} placeholder="JJ:MM" keyboardType="number-pad" />
        </View>
        <PrimaryButton testID="event-submit-button" label="Buat acara" onPress={submit} busy={busy} />
      </KeyboardAwareScrollView>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  root: { flex: 1, backgroundColor: c.surface },
  content: { padding: 16 },
  row: { flexDirection: "row", gap: 12 },
  flex: { flex: 1 },
  time: { width: 110 },
}));
