import { Link, useRouter } from "expo-router";
import { useCallback, useState } from "react";
import { Text, View } from "react-native";

import { api } from "@/src/api";
import { useAuth } from "@/src/auth";
import { AuthShell, Field, PrimaryButton, useAuthStyles } from "@/src/components/auth-ui";
import { GoogleButton, OrDivider } from "@/src/components/google-button";
import { LegalNotice } from "@/src/components/legal-links";

export default function Login() {
  const styles = useAuthStyles();
  const router = useRouter();
  const { signIn } = useAuth();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const submit = async () => {
    if (!username.trim() || !password) {
      setError("Isi username dan password");
      return;
    }
    setError("");
    setLoading(true);
    try {
      const r = await api<{ access_token: string; user_id: string }>("/auth/login", {
        method: "POST",
        body: { username: username.trim(), password },
      });
      await signIn(r.access_token, r.user_id);
      router.replace("/(tabs)");
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  };

  const googleLogin = useCallback(
    async (idToken: string) => {
      setError("");
      try {
        const r = await api<{ access_token: string; user_id: string }>("/auth/google", { method: "POST", body: { id_token: idToken } });
        await signIn(r.access_token, r.user_id);
        router.replace("/(tabs)");
      } catch (e: any) {
        setError(e.message);
      }
    },
    [signIn, router],
  );

  return (
    <AuthShell title="Selamat datang kembali!" subtitle="Masuk ke akun Gankku untuk terhubung dengan teman.">
      <Field label="Username atau email" testID="login-username-input" value={username} onChangeText={setUsername} placeholder="username" />
      <Field label="Password" testID="login-password-input" value={password} onChangeText={setPassword} placeholder="••••••••" secure onSubmitEditing={submit} />
      {error ? <Text style={styles.error} testID="login-error">{error}</Text> : null}
      <PrimaryButton title="Masuk" onPress={submit} loading={loading} testID="login-submit-button" />
      <OrDivider />
      <GoogleButton onIdToken={googleLogin} onError={setError} />
      <View style={styles.footer}>
        <Text style={styles.footerText}>Belum punya akun?</Text>
        <Link href="/register" replace testID="go-register-link">
          <Text style={styles.link}>Daftar</Text>
        </Link>
      </View>
      <LegalNotice action="masuk" />
    </AuthShell>
  );
}
