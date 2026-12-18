import { useState } from "react";
import { FlatList, Pressable, Text, TextInput, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { placesOf, statusOf, useProducts, type Status } from "../../src/data";
import { colors } from "../../src/theme";
import { Card, Chips, Message, Photo, StatusBadge, styles } from "../../src/ui";

const FILTERS: Array<{ value: Status | "all"; label: string }> = [
  { value: "all", label: "All" },
  { value: "ok", label: "In stock" },
  { value: "low", label: "Low" },
  { value: "out", label: "Out" },
  { value: "new", label: "Not stocked" },
];

export default function Stock() {
  const products = useProducts();
  const [search, setSearch] = useState("");
  const query = search.trim().toLowerCase();
  // Kept in the address, so the tiles on Home can open a filtered list.
  const { status = "all" } = useLocalSearchParams<{ status?: Status | "all" }>();
  const shown = (products.data ?? []).filter(
    (p) =>
      (status === "all" || statusOf(p) === status) &&
      (p.name.toLowerCase().includes(query) ||
        // A box code starts with its product's SKU.
        query.startsWith(p.sku.toLowerCase()) ||
        p.sku.toLowerCase().includes(query) ||
        placesOf(p).some((i) => i.location.code.toLowerCase().includes(query)))
  );

  return (
    <FlatList
      style={styles.screen}
      contentContainerStyle={styles.content}
      data={shown}
      keyExtractor={(p) => p.id}
      refreshing={products.isRefetching}
      onRefresh={() => void products.refetch()}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      ListHeaderComponent={
        <View style={{ gap: 12 }}>
          <TextInput
            style={styles.input}
            placeholder="Name, SKU, bin or box code"
            placeholderTextColor="#98a2b3"
            accessibilityLabel="Name, SKU, bin or box code"
            value={search}
            onChangeText={setSearch}
          />
          <Chips value={status} onChange={(next) => router.setParams({ status: next })} options={FILTERS} />
          {products.error && <Message text={products.error.message} error />}
        </View>
      }
      ListEmptyComponent={
        <Text style={[styles.muted, { textAlign: "center", padding: 24 }]}>
          {products.isLoading ? "Loading..." : "No products here. Add products on the website."}
        </Text>
      }
      renderItem={({ item }) => {
        const places = placesOf(item);
        // Bins matching the search come first, so a searched bin is never cut off.
        const ordered = [...places].sort(
          (x, y) =>
            Number(Boolean(query) && y.location.code.toLowerCase().includes(query)) -
            Number(Boolean(query) && x.location.code.toLowerCase().includes(query))
        );
        const openProduct = () =>
          router.push({ pathname: "/product/[id]", params: { id: item.id } });
        return (
          <Card>
            <Pressable accessibilityRole="button" onPress={openProduct} style={styles.row}>
              <Photo path={item.imageUrl} />
              <View style={{ flex: 1, gap: 3 }}>
                <Text style={styles.heading} numberOfLines={2}>
                  {item.name}
                </Text>
                <Text style={styles.muted}>{item.sku}</Text>
              </View>
              <View style={{ alignItems: "flex-end", gap: 4 }}>
                <Text style={styles.heading}>
                  {item.totalStock} <Text style={styles.muted}>{item.unitOfMeasure}</Text>
                </Text>
                <StatusBadge status={statusOf(item)} />
              </View>
            </Pressable>
            {ordered.slice(0, 3).map(({ location, quantity }) => (
              <Pressable
                key={location.id}
                accessibilityRole="button"
                accessibilityHint="Shows the bin on the map"
                onPress={() =>
                  router.push({
                    pathname: "/map",
                    params: { warehouseId: location.warehouse.id, code: location.code },
                  })
                }
                style={[styles.row, { backgroundColor: colors.background, borderRadius: 10, padding: 10 }]}
              >
                <Ionicons name="location" size={18} color={colors.red} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.heading}>{location.code}</Text>
                  <Text style={styles.muted}>
                    {location.warehouse.name} · {quantity} {item.unitOfMeasure}
                  </Text>
                </View>
                <Text style={{ color: colors.red, fontWeight: "700", fontSize: 13 }}>Map</Text>
              </Pressable>
            ))}
            {places.length > 3 && (
              <Pressable accessibilityRole="button" onPress={openProduct}>
                <Text style={styles.muted}>+ {places.length - 3} more bins</Text>
              </Pressable>
            )}
          </Card>
        );
      }}
    />
  );
}
