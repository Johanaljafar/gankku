import { Link, useRouter } from "expo-router";
import { useState } from "react";
import { Pressable, Text, View } from "react-native";

import { api } from "@/src/api";
import { useAuth } from "@/src/auth";
import { AuthShell, Field, PrimaryButton, useAuthStyles } from "@/src/components/auth-ui";
import { LegalNotice } from "@/src/components/legal-links";

export default function Register() {
  const styles = useAuthStyles();
  const router = useRouter();
  const { signIn } = useAuth();
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [gender, setGender] = useState<"male" | "female">("male");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const submit = async () => {
    if (!username.trim() || !email.trim() || !password) return setError("Lengkapi semua kolom");
    if (password !== confirm) return setError("Konfirmasi password tidak sama");
    setError("");
    setLoading(true);
    try {
      const r = await api<{ access_token: string | null; user_id: string; message?: string }>("/auth/register", {
        method: "POST",
        body: { username: username.trim(), email: email.trim(), password, confirm_password: confirm, gender },
      });
      if (r.access_token) {
        await signIn(r.access_token, r.user_id);
        router.replace("/(tabs)");
      } else {
        setNotice(r.message || "Akun dibuat. Silakan cek email untuk aktivasi, lalu masuk.");
      }
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthShell title="Buat akun Gankku" subtitle="Bagikan kabar dan momen hidup bersama teman-temanmu.">
      <Field label="Username" testID="register-username-input" value={username} onChangeText={setUsername} placeholder="username" />
      <Field label="Email" testID="register-email-input" value={email} onChangeText={setEmail} placeholder="nama@email.com" keyboardType="email-address" />
      <Field label="Password" testID="register-password-input" value={password} onChangeText={setPassword} placeholder="Minimal 6 karakter" secure />
      <Field label="Konfirmasi password" testID="register-confirm-input" value={confirm} onChangeText={setConfirm} placeholder="Ulangi password" secure />
      <View>
        <Text style={styles.label}>Jenis kelamin</Text>
        <View style={styles.segment}>
          {(["male", "female"] as const).map((g) => (
            <Pressable key={g} testID={`register-gender-${g}`} onPress={() => setGender(g)} style={[styles.segItem, gender === g && styles.segActive]}>
              <Text style={[styles.segText, gender === g && styles.segTextActive]}>{g === "male" ? "Laki-laki" : "Perempuan"}</Text>
            </Pressable>
          ))}
        </View>
      </View>
      {error ? <Text style={styles.error} testID="register-error">{error}</Text> : null}
      {notice ? <Text style={styles.notice} testID="register-notice">{notice}</Text> : null}
      <PrimaryButton title="Daftar" onPress={submit} loading={loading} testID="register-submit-button" />
      <View style={styles.footer}>
        <Text style={styles.footerText}>Sudah punya akun?</Text>
        <Link href="/login" replace testID="go-login-link">
          <Text style={styles.link}>Masuk</Text>
        </Link>
      </View>
      <LegalNotice action="mendaftar" />
    </AuthShell>
  );
}
