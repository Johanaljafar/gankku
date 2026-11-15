import { useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useAuth } from "@/src/auth";
import { ProfileView } from "@/src/components/profile-view";
import { usesNativeTabs } from "@/src/navigation";

export default function MyProfile() {
  const { userId, signOut } = useAuth();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const bottomChrome = usesNativeTabs ? insets.bottom : 0;
  if (!userId) return null;
  return (
    <ProfileView
      userId={userId}
      isMe
      topInset={insets.top}
      bottomPad={bottomChrome + 24}
      onLogout={async () => {
        await signOut();
        router.replace("/login");
      }}
    />
  );
}
