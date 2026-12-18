import { Pressable, RefreshControl, ScrollView, Text, View } from "react-native";
import { router } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useAuth } from "../../src/auth";
import {
  statusOf,
  useMovements,
  useProducts,
  useToScan,
  type Status,
} from "../../src/data";
import { colors } from "../../src/theme";
import { ActivityRow } from "../../src/activity";
import { ROLE_LABELS, useAccess } from "../../src/roles";
import { VendorHome } from "../../src/vendor-home";
import { Button, Card, Message, styles, type IconName } from "../../src/ui";

export default function Home() {
  // The same first tab for everyone; a vendor's home is their orders.
  return useAccess().vendor ? <VendorHome /> : <StaffHome />;
}

function StaffHome() {
  const { user } = useAuth();
  const { scan, buying } = useAccess();
  const products = useProducts();
  const movements = useMovements();
  const waiting = useToScan().data?.length;
  const count = (status: Status) =>
    products.data?.filter((p) => statusOf(p) === status).length ?? "–";

  const tiles: Array<{
    label: string;
    status: Status | "all";
    value: number | string;
    color: string;
    soft: string;
    icon: IconName;
  }> = [
    { label: "Products", status: "all", value: products.data?.length ?? "–", color: colors.navy, soft: colors.background, icon: "cube" },
    { label: "In stock", status: "ok", value: count("ok"), color: colors.green, soft: colors.greenSoft, icon: "checkmark-circle" },
    { label: "Low stock", status: "low", value: count("low"), color: colors.amber, soft: colors.amberSoft, icon: "alert-circle" },
    { label: "Out of stock", status: "out", value: count("out"), color: colors.red, soft: colors.redSoft, icon: "close-circle" },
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
      <View>
        <Text style={styles.muted}>
          {new Date().toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" })}
        </Text>
        <Text style={[styles.title, { fontSize: 26 }]}>Hello, {user?.name.split(" ")[0]}</Text>
        <Text style={styles.muted}>{ROLE_LABELS[user?.role ?? ""] ?? user?.role}</Text>
      </View>
      {error && <Message text={error.message} error />}

      {scan && (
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
                  ? `${waiting} box${waiting === 1 ? "" : "es"} waiting to be checked in`
                  : "Scan it, check it in, shelve it"}
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={20} color="#fff" />
          </View>
        </Pressable>
      )}
      {buying && (
        <Button title="Vendor orders" icon="business-outline" outline onPress={() => router.push("/vendors")} />
      )}

      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 12 }}>
        {tiles.map((t) => (
          <Pressable
            key={t.label}
            accessibilityRole="button"
            onPress={() => router.push({ pathname: "/stock", params: { status: t.status } })}
            style={({ pressed }) => [{ flexBasis: "47%", flexGrow: 1 }, pressed && { opacity: 0.7 }]}
          >
            <Card style={{ gap: 4 }}>
              <View style={[styles.row, { justifyContent: "space-between" }]}>
                <Text style={{ fontSize: 30, fontWeight: "800", color: t.color }}>{t.value}</Text>
                <View style={{ backgroundColor: t.soft, borderRadius: 12, padding: 8 }}>
                  <Ionicons name={t.icon} size={20} color={t.color} />
                </View>
              </View>
              <Text style={styles.muted}>{t.label}</Text>
            </Card>
          </Pressable>
        ))}
      </View>

      <Card>
        <Text style={styles.heading}>Recent activity</Text>
        {!movements.data?.length && (
          <Text style={styles.muted}>{movements.isLoading ? "Loading..." : "Nothing yet."}</Text>
        )}
        {movements.data?.slice(0, 8).map((m) => {
          const product = products.data?.find((p) => p.sku === m.product.sku);
          return (
            <ActivityRow
              key={m.id}
              movement={m}
              photo={product?.imageUrl ?? null}
              productId={product?.id}
            />
          );
        })}
      </Card>
    </ScrollView>
  );
}
