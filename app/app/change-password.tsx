import { useState } from "react";
import { KeyboardAvoidingView, ScrollView, Text } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useAuth } from "../src/auth";
import { Button, Field, Message, styles } from "../src/ui";

export default function ChangePassword() {
  const { user, changePassword, signOut } = useAuth();
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const mismatch = Boolean(confirm) && password !== confirm;

  async function save() {
    setError(null);
    setBusy(true);
    try {
      await changePassword(password);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save the password");
      setBusy(false);
    }
  }

  return (
    <SafeAreaView style={styles.screen}>
      <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
        <ScrollView
          contentContainerStyle={[styles.content, { flexGrow: 1, justifyContent: "center" }]}
          keyboardShouldPersistTaps="handled"
        >
          <Text style={styles.title}>Set your password</Text>
          <Text style={styles.muted}>
            Welcome {user?.name}. Replace the temporary password with one only you know.
          </Text>
          {error && <Message text={error} error />}
          {mismatch && <Message text="The two passwords do not match." error />}
          <Field
            label="New password (8 or more)"
            value={password}
            onChangeText={setPassword}
            secureTextEntry
            autoCapitalize="none"
          />
          <Field
            label="Type it again"
            value={confirm}
            onChangeText={setConfirm}
            secureTextEntry
            autoCapitalize="none"
          />
          <Button
            title="Save and continue"
            onPress={() => void save()}
            busy={busy}
            disabled={password.length < 8 || password !== confirm}
          />
          <Button title="Sign out" outline onPress={() => void signOut()} />
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
