import { useLocalSearchParams, useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useAuth } from "@/src/auth";
import { ProfileView } from "@/src/components/profile-view";

export default function UserProfile() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { userId } = useAuth();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  return (
    <ProfileView
      userId={id}
      isMe={id === userId}
      topInset={insets.top}
      bottomPad={insets.bottom + 24}
      onBack={() => (router.canGoBack() ? router.back() : router.replace("/(tabs)"))}
    />
  );
}
