import { createElement, useState } from "react";
import { View } from "react-native";

import { Embed } from "@/src/utils/embeds";
import { makeStyles } from "@/src/theme";

/** Web preview: react-native-webview has no web support, so the browser renders the iframe directly. */
export function EmbedPlayer({ embed, maxHeight = 560, testID }: { embed: Embed; maxHeight?: number; testID?: string }) {
  const styles = useStyles();
  const [width, setWidth] = useState(0);
  const height = width ? Math.min(width / embed.aspect, maxHeight) : 200;
  return (
    <View style={[styles.box, { height }]} onLayout={(e) => setWidth(e.nativeEvent.layout.width)} testID={testID}>
      {createElement("iframe", {
        src: embed.src,
        allow: "autoplay; encrypted-media; picture-in-picture; fullscreen",
        allowFullScreen: true,
        style: { border: 0, width: "100%", height: "100%" },
        title: embed.provider,
      })}
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  box: { width: "100%", backgroundColor: c.surfaceTertiary, overflow: "hidden" },
}));
