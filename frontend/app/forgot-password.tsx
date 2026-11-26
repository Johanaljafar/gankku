import { useRouter } from "expo-router";
import { useState } from "react";
import { Pressable, Text, View } from "react-native";

import { api } from "@/src/api";
import { AuthShell, Field, PrimaryButton, useAuthStyles } from "@/src/components/auth-ui";

export default function ForgotPassword() {
  const styles = useAuthStyles();
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [sent, setSent] = useState(false);

  const submit = async () => {
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim())) return setError("Masukkan email yang valid");
    setError("");
    setLoading(true);
    try {
      await api("/auth/forgot-password", { method: "POST", body: { email: email.trim() } });
      setSent(true);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  };

  if (sent) {
    return (
      <AuthShell title="Cek email Anda" subtitle={`Jika ${email.trim()} terdaftar, kami sudah mengirim tautan untuk membuat password baru. Cek juga folder spam.`}>
        <PrimaryButton title="Kembali ke Masuk" onPress={() => (router.canGoBack() ? router.back() : router.replace("/login"))} testID="forgot-back-login" />
      </AuthShell>
    );
  }

  return (
    <AuthShell title="Lupa password?" subtitle="Masukkan email akun Gankku Anda. Kami kirim tautan untuk membuat password baru.">
      <Field label="Email" testID="forgot-email-input" value={email} onChangeText={setEmail} placeholder="nama@email.com" keyboardType="email-address" autoCapitalize="none" autoCorrect={false} onSubmitEditing={submit} />
      {error ? <Text style={styles.error} testID="forgot-error">{error}</Text> : null}
      <PrimaryButton title="Kirim tautan reset" onPress={submit} loading={loading} testID="forgot-submit-button" />
      <View style={styles.footer}>
        <Text style={styles.footerText}>Ingat password?</Text>
        <Pressable onPress={() => (router.canGoBack() ? router.back() : router.replace("/login"))} testID="forgot-login-link" hitSlop={10}>
          <Text style={styles.link}>Masuk</Text>
        </Pressable>
      </View>
    </AuthShell>
  );
}
