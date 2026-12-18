import { useState } from "react";
import { FlatList, Pressable, Text, TextInput, View } from "react-native";
import { router } from "expo-router";
import { statusOf, useProducts } from "../../src/data";
import { Card, Message, Photo, StatusBadge, styles } from "../../src/ui";

export default function Stock() {
  const products = useProducts();
  const [search, setSearch] = useState("");
  const query = search.trim().toLowerCase();
  const shown = (products.data ?? []).filter(
    (p) => p.name.toLowerCase().includes(query) || p.sku.toLowerCase().includes(query)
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
            placeholder="Search product or SKU"
            placeholderTextColor="#98a2b3"
            accessibilityLabel="Search product or SKU"
            value={search}
            onChangeText={setSearch}
          />
          {products.error && <Message text={products.error.message} error />}
        </View>
      }
      ListEmptyComponent={
        <Text style={[styles.muted, { textAlign: "center", padding: 24 }]}>
          {products.isLoading ? "Loading..." : "No products found. Add products on the website."}
        </Text>
      }
      renderItem={({ item }) => (
        <Pressable
          accessibilityRole="button"
          onPress={() => router.push({ pathname: "/product/[id]", params: { id: item.id } })}
        >
          <Card style={styles.row}>
            <Photo path={item.imageUrl} />
            <View style={{ flex: 1, gap: 3 }}>
              <Text style={styles.heading} numberOfLines={1}>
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
          </Card>
        </Pressable>
      )}
    />
  );
}
