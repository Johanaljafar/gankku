import Ionicons from "@react-native-vector-icons/ionicons";
import { useQuery } from "@tanstack/react-query";
import { BlurView } from "expo-blur";
import { Image } from "expo-image";
import { useState } from "react";
import { Pressable, Text, View } from "react-native";

import { api } from "@/src/api";

const WHITE = "#FFFFFF"; // text over the blurred cover, same in every theme

type Check = { results: Record<string, boolean>; pending: string[] };

/** True when the AI flagged any of these media URLs. Unchecked media show normally and are re-asked a few times. */
export function useSensitive(urls: string[]): boolean {
  const list = urls.filter(Boolean).map((u) => u.split("?")[0].split("#")[0]);
  const key = list.join("|");
  const q = useQuery({
    queryKey: ["moderation", key],
    queryFn: () => api<Check>("/moderation/check", { method: "POST", body: { urls: list } }),
    enabled: list.length > 0,
    staleTime: Infinity,
    retry: false,
    refetchInterval: (query) => ((query.state.data?.pending.length ?? 0) > 0 && query.state.dataUpdateCount < 5 ? 4000 : false),
  });
  return list.some((u) => q.data?.results[u]);
}

/** Covers sensitive media with a blur until the viewer chooses to see it. */
export function SensitiveCover({ sensitive, thumb, children, testID }: { sensitive: boolean; thumb?: string; children: React.ReactNode; testID: string }) {
  const [revealed, setRevealed] = useState(false);
  if (!sensitive || revealed) return <>{children}</>;
  return (
    <View testID={testID}>
      <View pointerEvents="none">{children}</View>
      <View style={{ position: "absolute", left: 0, right: 0, top: 0, bottom: 0, overflow: "hidden" }}>
        {thumb ? <Image source={{ uri: thumb }} style={{ position: "absolute", width: "100%", height: "100%" }} contentFit="cover" blurRadius={40} /> : null}
        <BlurView intensity={90} tint="dark" style={{ flex: 1, alignItems: "center", justifyContent: "center", padding: 24, gap: 8 }}>
          <Ionicons name="eye-off-outline" size={36} color={WHITE} />
          <Text style={{ color: WHITE, fontSize: 16, fontWeight: "700" }}>Konten sensitif</Text>
          <Text style={{ color: WHITE, opacity: 0.85, fontSize: 13, textAlign: "center" }}>Foto atau video ini mungkin berisi konten yang tidak pantas.</Text>
          <Pressable testID={`${testID}-reveal`} onPress={() => setRevealed(true)} style={{ marginTop: 8, height: 44, paddingHorizontal: 22, borderRadius: 22, borderWidth: 1, borderColor: WHITE, justifyContent: "center" }}>
            <Text style={{ color: WHITE, fontWeight: "700" }}>Tetap lihat</Text>
          </Pressable>
        </BlurView>
      </View>
    </View>
  );
}
