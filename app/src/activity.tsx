import { useState } from "react";
import { Pressable, Text, View } from "react-native";
import { router } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { describeMovement, type Movement } from "./data";
import { colors } from "./theme";
import { Button, Photo, styles, type IconName } from "./ui";

function look(m: Movement): { icon: IconName; color: string; soft: string } {
  if (m.type === "TRANSFER") {
    return { icon: "swap-horizontal", color: colors.navy, soft: colors.background };
  }
  return m.newQty >= m.previousQty
    ? { icon: "arrow-down", color: colors.green, soft: colors.greenSoft }
    : { icon: "arrow-up", color: colors.red, soft: colors.redSoft };
}

function ago(date: string): string {
  const minutes = Math.floor((Date.now() - new Date(date).getTime()) / 60_000);
  if (minutes < 1) return "Just now";
  if (minutes < 60) return `${minutes} min ago`;
  if (minutes < 24 * 60) return `${Math.floor(minutes / 60)} h ago`;
  return new Date(date).toLocaleDateString();
}

function Detail({ label, value }: { label: string; value: string }) {
  return (
    <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 12 }}>
      <Text style={styles.muted}>{label}</Text>
      <Text style={[styles.text, { flexShrink: 1, textAlign: "right", fontWeight: "600" }]}>
        {value}
      </Text>
    </View>
  );
}

/** One movement in the activity list; tapping it opens the details. */
export function ActivityRow({
  movement: m,
  photo,
  productId,
}: {
  movement: Movement;
  photo: string | null;
  productId?: string;
}) {
  const [open, setOpen] = useState(false);
  const { icon, color, soft } = look(m);

  return (
    <View style={{ borderTopWidth: 1, borderColor: colors.border, paddingTop: 10, gap: 10 }}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        onPress={() => setOpen(!open)}
        style={styles.row}
      >
        <View style={{ backgroundColor: soft, borderRadius: 12, padding: 9 }}>
          <Ionicons name={icon} size={18} color={color} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={[styles.text, { fontWeight: "700" }]} numberOfLines={open ? undefined : 1}>
            {m.product.name}
          </Text>
          <Text style={styles.muted}>
            {describeMovement(m)} · {ago(m.createdAt)}
          </Text>
        </View>
        <Ionicons name={open ? "chevron-up" : "chevron-down"} size={18} color={colors.muted} />
      </Pressable>

      {open && (
        <View
          style={{ backgroundColor: colors.background, borderRadius: 12, padding: 12, gap: 8 }}
        >
          {photo && (
            <View style={{ alignItems: "center" }}>
              <Photo path={photo} size={120} />
            </View>
          )}
          <Detail label="SKU" value={m.product.sku} />
          <Detail label="Quantity" value={String(m.quantity)} />
          {m.type !== "TRANSFER" && (
            <Detail label="Bin stock" value={`${m.previousQty} → ${m.newQty}`} />
          )}
          <Detail label="Warehouse" value={`${m.warehouse.code} · ${m.warehouse.name}`} />
          {m.fromLocation && <Detail label="From" value={m.fromLocation.code} />}
          {m.toLocation && <Detail label="To" value={m.toLocation.code} />}
          {m.reason && <Detail label="Reason" value={m.reason} />}
          <Detail label="By" value={m.performedBy?.name ?? "System"} />
          <Detail label="When" value={new Date(m.createdAt).toLocaleString()} />
          {productId && (
            <Button
              title="Open product"
              outline
              onPress={() =>
                router.push({ pathname: "/product/[id]", params: { id: productId } })
              }
            />
          )}
        </View>
      )}
    </View>
  );
}
