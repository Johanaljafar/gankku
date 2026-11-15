import Ionicons from "@react-native-vector-icons/ionicons";
import * as Haptics from "expo-haptics";
import { Platform } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, { interpolate, runOnJS, useAnimatedStyle, useSharedValue, withSpring } from "react-native-reanimated";

import { useTheme } from "@/src/theme";

const TRIGGER = 56;

/** Swipe a message to the right to reply (Instagram/WhatsApp style). */
export function SwipeToReply({ children, onReply, testID }: { children: React.ReactNode; onReply: () => void; testID?: string }) {
  const { colors } = useTheme();
  const x = useSharedValue(0);
  const fired = useSharedValue(false);

  const buzz = () => Platform.OS !== "web" && Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);

  const pan = Gesture.Pan()
    .activeOffsetX(12)
    .failOffsetY([-12, 12])
    .onUpdate((e) => {
      x.value = Math.max(0, Math.min(e.translationX, 90));
      if (!fired.value && x.value > TRIGGER) {
        fired.value = true;
        runOnJS(buzz)();
      }
    })
    .onEnd(() => {
      if (x.value > TRIGGER) runOnJS(onReply)();
      fired.value = false;
      x.value = withSpring(0, { damping: 18 });
    });

  const rowStyle = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }] }));
  const iconStyle = useAnimatedStyle(() => ({
    opacity: interpolate(x.value, [10, TRIGGER], [0, 1], "clamp"),
    transform: [{ scale: interpolate(x.value, [10, TRIGGER], [0.6, 1], "clamp") }],
  }));

  return (
    <GestureDetector gesture={pan}>
      <Animated.View testID={testID}>
        <Animated.View style={[{ position: "absolute", left: 4, top: 0, bottom: 0, justifyContent: "center" }, iconStyle]}>
          <Ionicons name="arrow-undo" size={20} color={colors.muted} />
        </Animated.View>
        <Animated.View style={rowStyle}>{children}</Animated.View>
      </Animated.View>
    </GestureDetector>
  );
}
