import { useState } from "react";
import { Pressable, RefreshControl, Text, View } from "react-native";
import { router } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useAuth } from "../../src/auth";
import {
  isOpen,
  placesOf,
  useMissingCases,
  useProducts,
  useReportMissing,
  type MissingCase,
} from "../../src/data";
import { colors } from "../../src/theme";
import { Button, Card, Chips, Field, FormScroll, Message, Photo, styles } from "../../src/ui";

/** Everything about things that are not where they should be. */
export default function Missing() {
  const { user } = useAuth();
  const canChange = user?.permissions?.includes("inventory:write");
  const cases = useMissingCases();
  const products = useProducts();
  const report = useReportMissing();
  const [search, setSearch] = useState("");
  const [list, setList] = useState<"open" | "closed">("open");

  const query = search.trim().toLowerCase();
  const matches = query
    ? (products.data ?? []).filter(
        (p) =>
          placesOf(p).length > 0 &&
          (p.name.toLowerCase().includes(query) || p.sku.toLowerCase().includes(query))
      )
    : [];
  const rows = (cases.data ?? []).filter((c) => isOpen(c) === (list === "open"));
  const photoOf = (id: string) => products.data?.find((p) => p.id === id)?.imageUrl ?? null;

  return (
    <FormScroll
      style={styles.screen}
      contentContainerStyle={styles.content}
      refreshControl={
        <RefreshControl refreshing={cases.isRefetching} onRefresh={() => void cases.refetch()} />
      }
    >
      {canChange && (
        <Card>
          <Text style={styles.heading}>Can't find something?</Text>
          <Field
            label="Search the product"
            value={search}
            onChangeText={setSearch}
            autoCorrect={false}
            placeholder="Name or SKU"
          />
          {query !== "" && matches.length === 0 && (
            <Text style={styles.muted}>
              {products.isLoading ? "Loading..." : "No stocked product matches this."}
            </Text>
          )}
          {matches.slice(0, 5).map((p) => (
            <View key={p.id} style={{ gap: 8 }}>
              <View style={styles.row}>
                <Photo path={p.imageUrl} size={40} />
                <Text style={[styles.heading, { flex: 1 }]}>{p.name}</Text>
              </View>
              {placesOf(p).map(({ location }) => (
                <Button
                  key={location.id}
                  outline
                  icon="search"
                  title={`Not in ${location.code}`}
                  busy={
                    report.isPending &&
                    report.variables?.productId === p.id &&
                    report.variables.locationId === location.id
                  }
                  onPress={() => report.mutate({ productId: p.id, locationId: location.id })}
                />
              ))}
            </View>
          ))}
          {matches.length > 5 && (
            <Text style={styles.muted}>Type more to narrow down {matches.length} products.</Text>
          )}
          {report.error && <Message text={report.error.message} error />}
        </Card>
      )}

      <Chips
        value={list}
        onChange={setList}
        options={[
          { value: "open", label: `Searching (${cases.data?.filter(isOpen).length ?? 0})` },
          { value: "closed", label: "Closed" },
        ]}
      />
      {cases.error && <Message text={cases.error.message} error />}
      {!rows.length && !cases.error && (
        <Text style={[styles.muted, { textAlign: "center", padding: 24 }]}>
          {cases.isLoading
            ? "Loading..."
            : list === "open"
              ? "Nothing is missing right now."
              : "No closed cases yet."}
        </Text>
      )}
      {rows.map((c) => (
        <CaseRow key={c.id} item={c} photo={photoOf(c.product.id)} />
      ))}
    </FormScroll>
  );
}

function CaseRow({ item, photo }: { item: MissingCase; photo: string | null }) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => router.push({ pathname: "/missing/[id]", params: { id: item.id } })}
    >
      <Card style={styles.row}>
        <Photo path={photo} />
        <View style={{ flex: 1, gap: 3 }}>
          <Text style={styles.heading}>{item.product.name}</Text>
          <Text style={styles.muted}>Missing from {item.expectedLocation.code}</Text>
          {item.foundLocation && (
            <Text style={{ fontSize: 12, fontWeight: "700", color: colors.green }}>
              Found in {item.foundLocation.code}
            </Text>
          )}
        </View>
        <Ionicons name="chevron-forward" size={18} color={colors.muted} />
      </Card>
    </Pressable>
  );
}
