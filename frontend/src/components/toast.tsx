import React, { createContext, useCallback, useContext, useRef, useState } from "react";
import { Text, View } from "react-native";
import Animated, { FadeInUp, FadeOutUp } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { makeStyles } from "@/src/theme";

type ToastKind = "error" | "success" | "info";
const ToastContext = createContext<(msg: string, kind?: ToastKind) => void>(() => {});

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toast, setToast] = useState<{ msg: string; kind: ToastKind; key: number } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const insets = useSafeAreaInsets();
  const styles = useStyles();

  const show = useCallback((msg: string, kind: ToastKind = "info") => {
    if (timer.current) clearTimeout(timer.current);
    setToast({ msg, kind, key: Date.now() });
    timer.current = setTimeout(() => setToast(null), 3000);
  }, []);

  return (
    <ToastContext.Provider value={show}>
      <View style={styles.flex}>
        {children}
        {toast && (
          <Animated.View
            key={toast.key}
            entering={FadeInUp}
            exiting={FadeOutUp}
            pointerEvents="none"
            style={[styles.toast, { top: insets.top + 60 }, toast.kind === "error" ? styles.error : toast.kind === "success" ? styles.success : null]}
            testID="toast-message"
          >
            <Text style={styles.text}>{toast.msg}</Text>
          </Animated.View>
        )}
      </View>
    </ToastContext.Provider>
  );
}

export const useToast = () => useContext(ToastContext);

const useStyles = makeStyles((c) => ({
  flex: { flex: 1 },
  toast: {
    position: "absolute",
    left: 16,
    right: 16,
    backgroundColor: c.surfaceInverse,
    borderRadius: 12,
    paddingVertical: 12,
    paddingHorizontal: 16,
    shadowColor: "#000",
    shadowOpacity: 0.15,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 6,
  },
  error: { backgroundColor: c.surfaceInverse, borderLeftWidth: 4, borderLeftColor: c.error },
  success: { backgroundColor: c.surfaceInverse, borderLeftWidth: 4, borderLeftColor: c.success },
  text: { color: c.onSurfaceInverse, fontSize: 14, fontWeight: "600" },
}));
