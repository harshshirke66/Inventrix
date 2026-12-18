import { useState } from "react";
import { Image, KeyboardAvoidingView, ScrollView, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import { useAuth } from "../src/auth";
import { colors } from "../src/theme";
import { Button, Field, Message, styles } from "../src/ui";

export default function Login() {
  const { signIn } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const ready = Boolean(email) && password.length >= 6;

  async function submit() {
    if (!ready || busy) return;
    setError(null);
    setBusy(true);
    try {
      await signIn(email, password);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not sign in");
      setBusy(false);
    }
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.navy }}>
      <StatusBar style="light" />
      <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={{ flexGrow: 1 }} keyboardShouldPersistTaps="handled">
          <View style={{ flexGrow: 1, justifyContent: "flex-end", padding: 28, gap: 8 }}>
            <View style={{ width: 48, height: 5, borderRadius: 3, backgroundColor: colors.red }} />
            <Text style={{ color: "#fff", fontSize: 30, fontWeight: "800" }}>
              Intelligence behind every inventory.
            </Text>
            <Text style={{ color: "#cbd2e1", fontSize: 14 }}>
              Scan boxes, check stock and keep the warehouse in order.
            </Text>
          </View>
          <View
            style={{
              backgroundColor: "#fff",
              borderTopLeftRadius: 28,
              borderTopRightRadius: 28,
              padding: 24,
              gap: 16,
            }}
          >
            <Image
              source={require("../assets/logo.png")}
              style={{ width: "100%", height: 70 }}
              resizeMode="contain"
            />
            {error && <Message text={error} error />}
            <Field
              label="Email"
              value={email}
              onChangeText={setEmail}
              autoCapitalize="none"
              keyboardType="email-address"
              autoComplete="email"
              placeholder="name@company.com"
            />
            <Field
              label="Password"
              value={password}
              onChangeText={setPassword}
              secureTextEntry
              autoCapitalize="none"
              placeholder="Your password"
              onSubmitEditing={() => void submit()}
            />
            <Button title="Sign in" onPress={() => void submit()} busy={busy} disabled={!ready} />
            <Text style={[styles.muted, { textAlign: "center" }]}>
              First time? Use the temporary password your admin gave you.
            </Text>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
