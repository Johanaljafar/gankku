import { useState } from "react";
import { ActivityIndicator, View } from "react-native";
import { WebView } from "react-native-webview";

import { Embed } from "@/src/utils/embeds";
import { makeStyles, useTheme } from "@/src/theme";

const html = (src: string) => `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1"><style>html,body{margin:0;height:100%;background:#000;overflow:hidden}iframe{border:0;width:100%;height:100%}</style></head><body><iframe src="${src}" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen></iframe></body></html>`;

/** Social video player. The iframe is wrapped in a page served "from" gankku.sbs because YouTube refuses embeds without a referrer. */
export function EmbedPlayer({ embed, maxHeight = 560, testID }: { embed: Embed; maxHeight?: number; testID?: string }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const [loading, setLoading] = useState(true);
  const [width, setWidth] = useState(0);
  const height = width ? Math.min(width / embed.aspect, maxHeight) : 0;
  return (
    <View style={[styles.box, { height: height || 200 }]} onLayout={(e) => setWidth(e.nativeEvent.layout.width)} testID={testID}>
      {width > 0 && (
        <WebView
          source={{ html: html(embed.src), baseUrl: "https://gankku.sbs" }}
          style={styles.web}
          originWhitelist={["*"]}
          allowsInlineMediaPlayback
          mediaPlaybackRequiresUserAction={false}
          allowsFullscreenVideo
          javaScriptEnabled
          scrollEnabled={false}
          setSupportMultipleWindows={false}
          onLoadEnd={() => setLoading(false)}
        />
      )}
      {loading && (
        <View style={styles.loader} pointerEvents="none">
          <ActivityIndicator color={colors.muted} />
        </View>
      )}
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  box: { width: "100%", backgroundColor: c.surfaceTertiary, overflow: "hidden" },
  web: { flex: 1, backgroundColor: "transparent" },
  loader: { position: "absolute", left: 0, right: 0, top: 0, bottom: 0, alignItems: "center", justifyContent: "center" },
}));
