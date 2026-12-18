import { useState } from "react";
import { Text, View } from "react-native";
import { router, Stack, useLocalSearchParams } from "expo-router";
import { useMutation, useQuery } from "@tanstack/react-query";
import { api } from "../../src/api";
import { useAuth } from "../../src/auth";
import { statusOf, useProducts, type Box, type Product } from "../../src/data";
import { colors } from "../../src/theme";
import { STOCK_UNITS, toBaseQuantity, unitsFor } from "../../src/units";
import { Button, Card, Chips, Field, Message, Photo, StatusBadge, FormScroll, styles } from "../../src/ui";

type Action = "INWARD" | "OUTWARD";
const PACKAGE_UNITS = ["box", "carton", "packet", "bag", "drum", "pallet", "roll"];

interface Bin {
  id: string;
  code: string;
  availableCapacity: number;
  zone: { handlingType: string } | null;
}

export default function ProductScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data, isLoading, error } = useProducts();
  const product = data?.find((p) => p.id === id);

  if (!product) {
    return (
      <View style={[styles.screen, styles.content]}>
        <Text style={styles.muted}>
          {isLoading ? "Loading..." : (error?.message ?? "Product not found.")}
        </Text>
      </View>
    );
  }
  return <Details product={product} />;
}

function Details({ product }: { product: Product }) {
  const { user } = useAuth();
  const canChange = user?.permissions?.includes("inventory:write");
  const [action, setAction] = useState<Action | null>(null);
  const [done, setDone] = useState<string | null>(null);

  const boxes = useQuery({
    queryKey: ["boxes", product.id],
    queryFn: () => api<{ boxes: Box[] }>(`/api/boxes?productId=${product.id}`).then((r) => r.boxes),
  });

  const places = new Map<string, { name: string; quantity: number }>();
  for (const { quantity, location } of product.inventory) {
    if (!quantity) continue;
    const { id, code, name } = location.warehouse;
    places.set(id, {
      name: `${code} · ${name}`,
      quantity: (places.get(id)?.quantity ?? 0) + quantity,
    });
  }
  const waiting = boxes.data?.filter((b) => !b.scannedAt).length ?? 0;
  const report = useMutation({
    mutationFn: (locationId: string) =>
      api<{ case: { id: string } }>("/api/misplaced/cases", {
        method: "POST",
        body: { productId: product.id, locationId },
      }),
    onSuccess: (r) => router.push({ pathname: "/missing/[id]", params: { id: r.case.id } }),
  });

  function start(next: Action) {
    setDone(null);
    setAction(next);
  }

  return (
    <View style={styles.screen}>
      <Stack.Screen options={{ title: product.name }} />
      <FormScroll contentContainerStyle={styles.content}>
        <Card>
          <View style={styles.row}>
            <Photo path={product.imageUrl} size={84} />
            <View style={{ flex: 1, gap: 4 }}>
              <Text style={styles.heading}>{product.name}</Text>
              <Text style={styles.muted}>{product.sku}</Text>
              <View style={{ alignSelf: "flex-start" }}>
                <StatusBadge status={statusOf(product)} />
              </View>
            </View>
          </View>
          {product.description ? <Text style={styles.muted}>{product.description}</Text> : null}
          <Text style={{ fontSize: 34, fontWeight: "800", color: colors.navy }}>
            {product.totalStock} <Text style={styles.muted}>{product.unitOfMeasure}</Text>
          </Text>
          {[...places.entries()].map(([key, place]) => (
            <View key={key} style={[styles.row, { justifyContent: "space-between" }]}>
              <Text style={styles.text}>{place.name}</Text>
              <Text style={styles.heading}>{place.quantity}</Text>
            </View>
          ))}
        </Card>

        {product.inventory.some((i) => i.quantity > 0) && (
          <Card>
            <Text style={styles.heading}>Where it is</Text>
            {product.inventory
              .filter((i) => i.quantity > 0)
              .map(({ location, quantity }) => (
                <View key={location.id} style={styles.row}>
                  <Button
                    icon="map-outline"
                    outline
                    style={{ flex: 1 }}
                    title={`${location.warehouse.code} / ${location.code} · ${quantity}`}
                    onPress={() =>
                      router.push({
                        pathname: "/map",
                        params: { warehouseId: location.warehouse.id, code: location.code },
                      })
                    }
                  />
                  {canChange && (
                    <Button
                      title="Not found"
                      icon="search"
                      outline
                      busy={report.isPending && report.variables === location.id}
                      onPress={() => report.mutate(location.id)}
                    />
                  )}
                </View>
              ))}
            {report.error && <Message text={report.error.message} error />}
          </Card>
        )}

        {done && <Message text={done} />}

        {canChange && !action && (
          <View style={styles.row}>
            <Button title="Add stock" icon="add" style={{ flex: 1 }} onPress={() => start("INWARD")} />
            <Button
              title="Remove"
              icon="remove"
              outline
              style={{ flex: 1 }}
              disabled={!product.totalStock}
              onPress={() => start("OUTWARD")}
            />
          </View>
        )}
        {action && (
          <StockForm
            key={action}
            product={product}
            action={action}
            onClose={() => setAction(null)}
            onDone={(message) => {
              setAction(null);
              setDone(message);
            }}
          />
        )}

        <Card>
          <Text style={styles.heading}>Boxes</Text>
          <Text style={styles.muted}>
            {!boxes.data?.length
              ? boxes.isLoading
                ? "Loading..."
                : "No box barcodes yet. They are made when stock is added."
              : `${boxes.data.length} in stock, ${waiting} still to be checked in. Print labels from the website.`}
          </Text>
          {boxes.error && <Message text={boxes.error.message} error />}
          {boxes.data?.slice(0, 100).map((b) => (
            <View
              key={b.code}
              style={[styles.row, { borderTopWidth: 1, borderColor: colors.border, paddingTop: 10 }]}
            >
              <View style={{ flex: 1 }}>
                <Text style={styles.text}>{b.code}</Text>
                <Text style={styles.muted}>
                  {b.quantity} {product.unitOfMeasure} · {b.location.warehouse.code} /{" "}
                  {b.location.code}
                </Text>
              </View>
              <Text
                style={{
                  fontSize: 12,
                  fontWeight: "700",
                  color: b.scannedAt ? colors.green : colors.amber,
                }}
              >
                {b.scannedAt ? "Checked in" : "To check in"}
              </Text>
            </View>
          ))}
        </Card>
      </FormScroll>
    </View>
  );
}

function StockForm({
  product,
  action,
  onClose,
  onDone,
}: {
  product: Product;
  action: Action;
  onClose: () => void;
  onDone: (message: string) => void;
}) {
  const adding = action === "INWARD";
  const held = product.inventory.filter((i) => i.quantity > 0);
  const warehouses = useQuery({
    queryKey: ["warehouses"],
    queryFn: () =>
      api<{ warehouses: Array<{ id: string; code: string; name: string }> }>("/api/warehouses").then(
        (r) => r.warehouses
      ),
  });

  const [chosenWarehouse, setWarehouse] = useState(held[0]?.location.warehouse.id ?? "");
  const warehouseId = chosenWarehouse || warehouses.data?.[0]?.id || "";
  const [sourceId, setSource] = useState(held[0]?.location.id ?? "");

  const bins = useQuery({
    queryKey: ["bins", warehouseId],
    enabled: adding && Boolean(warehouseId),
    queryFn: () =>
      api<{ locations: Bin[] }>(`/api/warehouses/${warehouseId}/locations`).then((r) => r.locations),
  });
  // The same choice the website makes until smart allocation: a bin already holding it,
  // else the emptiest general one.
  const holds = new Set(held.map((i) => i.location.id));
  const general = (b: Bin) => Number(!b.zone || b.zone.handlingType === "STANDARD");
  const bin = [...(bins.data ?? [])].sort(
    (a, b) =>
      Number(holds.has(b.id)) - Number(holds.has(a.id)) ||
      general(b) - general(a) ||
      b.availableCapacity - a.availableCapacity ||
      a.code.localeCompare(b.code)
  )[0];

  const unitOpen = adding && product.totalStock === 0;
  const units = unitOpen
    ? [...new Set([product.unitOfMeasure, ...STOCK_UNITS])]
    : unitsFor(product.unitOfMeasure);
  const [unit, setUnit] = useState(
    units.find((u) => u.toLowerCase() === product.unitOfMeasure.toLowerCase()) ?? units[0]!
  );
  const base = unitOpen ? unit : product.unitOfMeasure;

  const [quantity, setQuantity] = useState("");
  const [packText, setPack] = useState<string | null>(null);
  const counted = unitsFor(base).length === 1;
  const packaged = PACKAGE_UNITS.includes(base.toLowerCase());
  const pack = packaged ? "1" : (packText ?? (counted ? "1" : ""));
  const amount = Number(quantity) > 0 ? toBaseQuantity(Number(quantity), unit, base) : null;
  const packSize = adding && Number(pack) > 0 ? toBaseQuantity(Number(pack), unit, base) : null;
  const boxCount = amount && packSize ? Math.ceil(amount / packSize) : 0;

  const source = held.find((i) => i.location.id === sourceId);
  const free = source ? source.quantity - source.reservedQuantity : 0;
  const problem = !quantity
    ? null
    : !amount
      ? `Enter an amount that comes to a whole number of ${base}.`
      : !adding && amount > free
        ? `Only ${free} ${base} can be taken from here.`
        : boxCount > 500
          ? "At most 500 boxes can be added at once."
          : null;

  const save = useMutation({
    mutationFn: () =>
      api("/api/inventory/transactions", {
        method: "POST",
        body: {
          productId: product.id,
          type: action,
          quantity: amount,
          locationId: adding ? bin?.id : sourceId,
          ...(packSize ? { packSize } : {}),
          ...(unitOpen && unit !== product.unitOfMeasure ? { unitOfMeasure: unit } : {}),
        },
      }),
    onSuccess: () =>
      onDone(
        adding
          ? `Added ${amount} ${base}. ${boxCount} box barcode${boxCount === 1 ? "" : "s"} made.`
          : `Removed ${amount} ${base}.`
      ),
  });

  const ready =
    Boolean(amount) && !problem && (adding ? Boolean(bin && packSize) : Boolean(source));
  const failure = save.error ?? warehouses.error ?? bins.error;

  return (
    <Card style={{ borderColor: colors.navy }}>
      <Text style={styles.heading}>{adding ? "Add stock" : "Remove stock"}</Text>

      <Text style={styles.label}>{adding ? "Warehouse" : "Take from"}</Text>
      {adding ? (
        <Chips
          value={warehouseId}
          onChange={setWarehouse}
          options={(warehouses.data ?? []).map((w) => ({
            value: w.id,
            label: `${w.code} · ${w.name}`,
          }))}
        />
      ) : (
        <Chips
          value={sourceId}
          onChange={setSource}
          options={held.map((i) => ({
            value: i.location.id,
            label: `${i.location.warehouse.code} / ${i.location.code} (${i.quantity})`,
          }))}
        />
      )}
      {adding && bins.data && !bin && (
        <Message text="This warehouse has no storage set up yet." error />
      )}

      <Field label="Quantity" value={quantity} onChangeText={setQuantity} keyboardType="decimal-pad" />
      <Chips value={unit} onChange={setUnit} options={units.map((u) => ({ value: u, label: u }))} />

      {adding && !packaged && (
        <Field
          label={counted ? `How many ${base} in one box` : `How much in one packet (${unit})`}
          value={pack}
          onChangeText={setPack}
          keyboardType="decimal-pad"
        />
      )}
      {adding && boxCount > 0 && !problem && (
        <Text style={styles.muted}>
          {boxCount} box barcode{boxCount === 1 ? "" : "s"} will be made.
        </Text>
      )}

      {problem && <Message text={problem} error />}
      {failure && <Message text={failure.message} error />}
      <Button
        title={adding ? "Add stock" : "Remove stock"}
        onPress={() => save.mutate()}
        busy={save.isPending}
        disabled={!ready}
      />
      <Button title="Cancel" outline onPress={onClose} />
    </Card>
  );
}
