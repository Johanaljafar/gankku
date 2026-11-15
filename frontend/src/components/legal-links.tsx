import * as WebBrowser from "expo-web-browser";
import { Text } from "react-native";

import { makeStyles } from "@/src/theme";

export const SITE_URL = "https://gankku.sbs";
export const PRIVACY_URL = `${SITE_URL}/terms/privacy-policy`;
export const TERMS_URL = `${SITE_URL}/terms/terms`;

export const openLegal = (url: string) => WebBrowser.openBrowserAsync(url);

/** "Dengan melanjutkan, Anda menyetujui Ketentuan dan Kebijakan Privasi" line for the auth screens. */
export function LegalNotice({ action }: { action: string }) {
  const styles = useStyles();
  return (
    <Text style={styles.text} testID="legal-notice">
      Dengan {action}, Anda menyetujui{" "}
      <Text style={styles.link} onPress={() => openLegal(TERMS_URL)} testID="legal-terms-link">Ketentuan Layanan</Text>
      {" "}dan{" "}
      <Text style={styles.link} onPress={() => openLegal(PRIVACY_URL)} testID="legal-privacy-link">Kebijakan Privasi</Text>
      {" "}Gankku.
    </Text>
  );
}

const useStyles = makeStyles((c) => ({
  text: { fontSize: 13, color: c.muted, textAlign: "center", lineHeight: 20 },
  link: { color: c.brandPrimary, fontWeight: "600" },
}));
