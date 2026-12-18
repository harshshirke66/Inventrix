import { Pressable, RefreshControl, ScrollView, Text, View } from "react-native";
import { router } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useAuth } from "../../src/auth";
import {
  describeMovement,
  statusOf,
  useMovements,
  useProducts,
  useToScan,
  type Status,
} from "../../src/data";
import { colors } from "../../src/theme";
import { Card, Message, styles } from "../../src/ui";

export default function Home() {
  const { user } = useAuth();
  const products = useProducts();
  const movements = useMovements();
  const waiting = useToScan().data?.length;
  const count = (status: Status) =>
    products.data?.filter((p) => statusOf(p) === status).length ?? "–";

  const tiles = [
    { label: "Products", value: products.data?.length ?? "–", color: colors.navy },
    { label: "In stock", value: count("ok"), color: colors.green },
    { label: "Low stock", value: count("low"), color: colors.amber },
    { label: "Out of stock", value: count("out"), color: colors.red },
  ];
  const error = products.error ?? movements.error;

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={styles.content}
      refreshControl={
        <RefreshControl
          refreshing={products.isRefetching}
          onRefresh={() => {
            void products.refetch();
            void movements.refetch();
          }}
        />
      }
    >
      <Text style={styles.title}>Hello, {user?.name.split(" ")[0]}</Text>
      {error && <Message text={error.message} error />}

      <Pressable
        accessibilityRole="button"
        onPress={() => router.push("/scan")}
        style={{ backgroundColor: colors.navy, borderRadius: 20, padding: 22 }}
      >
        <View style={styles.row}>
          <View style={{ backgroundColor: colors.red, borderRadius: 14, padding: 14 }}>
            <Ionicons name="barcode-outline" size={30} color="#fff" />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={{ color: "#fff", fontSize: 18, fontWeight: "800" }}>Scan a box</Text>
            <Text style={{ color: "#cbd2e1", fontSize: 13 }}>
              {waiting
                ? `${waiting} box${waiting === 1 ? "" : "es"} waiting to be scanned`
                : "Scan it in and see where it belongs"}
            </Text>
          </View>
          <Ionicons name="chevron-forward" size={20} color="#fff" />
        </View>
      </Pressable>

      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 12 }}>
        {tiles.map((t) => (
          <Card key={t.label} style={{ flexBasis: "47%", flexGrow: 1, gap: 2 }}>
            <Text style={{ fontSize: 28, fontWeight: "800", color: t.color }}>{t.value}</Text>
            <Text style={styles.muted}>{t.label}</Text>
          </Card>
        ))}
      </View>

      <Card>
        <Text style={styles.heading}>Recent activity</Text>
        {!movements.data?.length && (
          <Text style={styles.muted}>{movements.isLoading ? "Loading..." : "Nothing yet."}</Text>
        )}
        {movements.data?.slice(0, 8).map((m) => (
          <View key={m.id} style={{ borderTopWidth: 1, borderColor: colors.border, paddingTop: 10 }}>
            <Text style={styles.text}>
              <Text style={{ fontWeight: "700" }}>{m.product.name}</Text> · {describeMovement(m)}
            </Text>
            <Text style={styles.muted}>
              {m.warehouse.code} · {m.performedBy?.name ?? "System"} ·{" "}
              {new Date(m.createdAt).toLocaleString()}
            </Text>
          </View>
        ))}
      </Card>
    </ScrollView>
  );
}
