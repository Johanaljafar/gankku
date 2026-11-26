import { Stack, useRouter, useSegments } from "expo-router";
import { useEffect } from "react";
import { ActivityIndicator, View } from "react-native";

import { useAuth } from "@/src/auth";
import { useTheme } from "@/src/theme";

const PUBLIC = ["login", "register", "forgot-password"];

/** Holds every screen until the saved session is read, then keeps signed-out users on login. */
export function AuthGate() {
  const { ready, token } = useAuth();
  const segments = useSegments();
  const router = useRouter();
  const { colors } = useTheme();
  const first = segments[0] as string | undefined;
  const isPublic = !!first && PUBLIC.includes(first);

  useEffect(() => {
    if (ready && !token && !isPublic) router.replace("/login");
  }, [ready, token, isPublic, router]);

  return (
    <View style={{ flex: 1, backgroundColor: colors.surface }}>
      <Stack screenOptions={{ headerShown: false }}>
        <Stack.Screen name="create" options={{ presentation: "modal" }} />
        <Stack.Screen name="story/[userId]" options={{ presentation: "fullScreenModal", animation: "fade" }} />
      </Stack>
      {(!ready || (!token && !isPublic)) && (
        <View
          testID="auth-splash"
          style={{ position: "absolute", left: 0, right: 0, top: 0, bottom: 0, alignItems: "center", justifyContent: "center", backgroundColor: colors.surface }}
        >
          <ActivityIndicator color={colors.brandPrimary} />
        </View>
      )}
    </View>
  );
}
