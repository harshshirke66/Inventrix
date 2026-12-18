import { Alert, Image, ScrollView, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useAuth } from "../../src/auth";
import { colors } from "../../src/theme";
import { Button, Card, styles, type IconName } from "../../src/ui";

const ROLES: Record<string, string> = {
  ADMIN: "Administrator",
  WAREHOUSE_MANAGER: "Warehouse Manager",
  WAREHOUSE_OPERATOR: "Warehouse Operator",
  PROCUREMENT_MANAGER: "Procurement Manager",
};

function Row({ icon, label, value }: { icon: IconName; label: string; value: string }) {
  return (
    <View style={styles.row}>
      <View style={{ backgroundColor: colors.background, borderRadius: 12, padding: 10 }}>
        <Ionicons name={icon} size={18} color={colors.navy} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={styles.muted}>{label}</Text>
        <Text style={[styles.text, { fontWeight: "600" }]}>{value}</Text>
      </View>
    </View>
  );
}

export default function Profile() {
  const { user, signOut } = useAuth();
  const role = ROLES[user?.role ?? ""] ?? user?.role ?? "";
  const initials = (user?.name ?? "")
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <View
        style={{
          backgroundColor: colors.navy,
          borderRadius: 24,
          padding: 24,
          alignItems: "center",
          gap: 8,
        }}
      >
        <View
          style={{
            width: 80,
            height: 80,
            borderRadius: 40,
            backgroundColor: colors.red,
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <Text style={{ color: "#fff", fontSize: 28, fontWeight: "800" }}>{initials}</Text>
        </View>
        <Text style={{ color: "#fff", fontSize: 22, fontWeight: "800" }}>{user?.name}</Text>
        <Text style={{ color: "#cbd2e1", fontSize: 13 }}>{role}</Text>
      </View>

      <Card style={{ gap: 16 }}>
        <Row icon="mail-outline" label="Email" value={user?.email ?? ""} />
        <Row icon="shield-checkmark-outline" label="Role" value={role} />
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
      <View style={{ alignItems: "center", marginTop: 24 }}>
        <Image
          source={require("../../assets/logo.png")}
          style={{ width: 160, height: 56 }}
          resizeMode="contain"
        />
      </View>
    </ScrollView>
  );
}
