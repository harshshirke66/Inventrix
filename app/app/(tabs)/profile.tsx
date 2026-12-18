import { Alert, Image, ScrollView, Text, View } from "react-native";
import { API_URL } from "../../src/api";
import { useAuth } from "../../src/auth";
import { Button, Card, styles } from "../../src/ui";

const ROLES: Record<string, string> = {
  ADMIN: "Administrator",
  WAREHOUSE_MANAGER: "Warehouse Manager",
  WAREHOUSE_OPERATOR: "Warehouse Operator",
  PROCUREMENT_MANAGER: "Procurement Manager",
};

export default function Profile() {
  const { user, signOut } = useAuth();
  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Card>
        <Text style={styles.title}>{user?.name}</Text>
        <Text style={styles.muted}>{user?.email}</Text>
        <Text style={styles.text}>{ROLES[user?.role ?? ""] ?? user?.role}</Text>
      </Card>
      <Button
        title="Sign out"
        icon="log-out-outline"
        outline
        onPress={() =>
          Alert.alert("Sign out?", undefined, [
            { text: "Cancel", style: "cancel" },
            { text: "Sign out", style: "destructive", onPress: () => void signOut() },
          ])
        }
      />
      <View style={{ alignItems: "center", gap: 6, marginTop: 24 }}>
        <Image
          source={require("../../assets/logo.png")}
          style={{ width: 160, height: 56 }}
          resizeMode="contain"
        />
        <Text style={styles.muted}>{API_URL.replace("https://", "")}</Text>
      </View>
    </ScrollView>
  );
}
