import { View, Text, StyleSheet } from "react-native";
import { Stack } from "expo-router";

export default function HomePlaceholder() {
  return (
    <View style={styles.container}>
      <Stack.Screen options={{ title: "INVENTRIX Operator" }} />
      <Text style={styles.title}>INVENTRIX Mobile</Text>
      <Text style={styles.subtitle}>
        Phase 1 workspace initialized. Barcode scanning, offline queue, and picking workflows
        will be built in Phase 6.
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    padding: 24,
    backgroundColor: "#f8fafc",
  },
  title: {
    fontSize: 20,
    fontWeight: "600",
    color: "#0f172a",
    marginBottom: 8,
  },
  subtitle: {
    fontSize: 14,
    color: "#475569",
    textAlign: "center",
  },
});
