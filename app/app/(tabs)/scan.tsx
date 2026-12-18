import { useCallback, useRef, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { router, useFocusEffect } from "expo-router";
import { CameraView, useCameraPermissions } from "expo-camera";
import * as Haptics from "expo-haptics";
import { Ionicons } from "@expo/vector-icons";
import { useMutation, useQuery } from "@tanstack/react-query";
import { api, ApiError } from "../../src/api";
import {
  useCheckedIn,
  useProducts,
  useToScan,
  type Box,
  type Suggestion,
} from "../../src/data";
import { colors } from "../../src/theme";
import { Button, Card, Chips, Field, Message, FormScroll, Photo, styles } from "../../src/ui";

const showOnMap = (warehouseId: string, code: string) =>
  router.push({ pathname: "/map", params: { warehouseId, code } });

export default function Scan() {
  const [permission, requestPermission] = useCameraPermissions();
  const [typed, setTyped] = useState("");
  const [list, setList] = useState<"pending" | "checked">("pending");
  const waiting = useToScan();
  const checked = useCheckedIn();
  const products = useProducts();
  const photoOf = (sku: string) => products.data?.find((p) => p.sku === sku)?.imageUrl ?? null;
  // The camera is only on while this tab is showing.
  const [focused, setFocused] = useState(false);
  useFocusEffect(
    useCallback(() => {
      setFocused(true);
      return () => setFocused(false);
    }, [])
  );
  // The camera reports the same code many times a second; one at a time is handled.
  const busy = useRef(false);
  const [paused, setPaused] = useState(false);

  // Scanning only looks the box up. Nothing changes until "Check in" is pressed.
  const lookup = useMutation({
    mutationFn: async (code: string) => {
      const { boxes } = await api<{ boxes: Box[] }>(
        `/api/boxes?code=${encodeURIComponent(code.toUpperCase())}`
      );
      if (boxes[0]) return boxes[0];
      // Not a box code: it may be a maker's barcode or a SKU.
      const found = await api<{ product: { id: string } }>(
        `/api/products/barcode/${encodeURIComponent(code)}`
      ).catch((error) => {
        if (error instanceof ApiError && error.status === 404) {
          throw new Error("No box has this code");
        }
        throw error;
      });
      router.push({ pathname: "/product/[id]", params: { id: found.product.id } });
      return null;
    },
    onSuccess: (found) =>
      void Haptics.notificationAsync(
        found?.scannedAt || found?.removedAt
          ? Haptics.NotificationFeedbackType.Warning
          : Haptics.NotificationFeedbackType.Success
      ),
    onError: () => void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error),
  });

  const checkIn = useMutation({
    mutationFn: (body: { code: string; locationId?: string }) =>
      api<{ box: Box; alreadyScanned: boolean }>("/api/boxes/scan", { method: "POST", body }),
    onSuccess: () => void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success),
    onError: () => void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error),
  });

  function handle(code: string) {
    if (busy.current || !code.trim()) return;
    busy.current = true;
    setPaused(true);
    lookup.mutate(code.trim());
  }

  function next() {
    busy.current = false;
    setPaused(false);
    setTyped("");
    lookup.reset();
    checkIn.reset();
  }

  const box = checkIn.data?.box ?? lookup.data;
  const rows = list === "pending" ? waiting : checked;
  const toPlace = Boolean(box && !checkIn.data && !box.scannedAt && !box.removedAt);

  const suggestion = useQuery({
    queryKey: ["suggestion", box?.code],
    enabled: toPlace,
    // Bins fill up as others work, so an old answer is never reused.
    gcTime: 0,
    queryFn: () =>
      api<{ suggestion: Suggestion | null }>(
        `/api/boxes/suggest?code=${encodeURIComponent(box!.code)}`
      ).then((r) => r.suggestion),
  });
  const best = toPlace ? suggestion.data : null;

  return (
    <FormScroll style={styles.screen} contentContainerStyle={styles.content}>
      <View
        style={{ height: 300, borderRadius: 20, overflow: "hidden", backgroundColor: colors.navy }}
      >
        {!permission?.granted ? (
          <View style={{ flex: 1, justifyContent: "center", padding: 24, gap: 12 }}>
            <Text style={{ color: "#fff", textAlign: "center" }}>
              Camera access is needed to scan barcodes.
            </Text>
            <Button title="Allow camera" onPress={() => void requestPermission()} />
          </View>
        ) : (
          focused && (
            <>
              <CameraView
                style={{ flex: 1 }}
                facing="back"
                barcodeScannerSettings={{
                  barcodeTypes: ["code128", "ean13", "ean8", "upc_a", "qr"],
                }}
                onBarcodeScanned={paused ? undefined : ({ data }) => handle(data)}
              />
              <View
                pointerEvents="none"
                style={{
                  position: "absolute",
                  left: 30,
                  right: 30,
                  top: 100,
                  height: 100,
                  borderWidth: 3,
                  borderRadius: 14,
                  borderColor: paused ? "#98a2b3" : colors.red,
                }}
              />
            </>
          )
        )}
      </View>

      {lookup.isPending && <Text style={[styles.muted, { textAlign: "center" }]}>Looking...</Text>}
      {lookup.error && <Message text={lookup.error.message} error />}

      {box && (
        <Card>
          {checkIn.data ? (
            <Message
              text={
                checkIn.data.alreadyScanned ? "Someone had already checked this in" : "Checked in"
              }
              error={checkIn.data.alreadyScanned}
            />
          ) : box.removedAt ? (
            <Message text="This box has already left the warehouse" error />
          ) : box.scannedAt ? (
            <Message text={`Already checked in on ${new Date(box.scannedAt).toLocaleString()}`} />
          ) : null}
          <View style={{ alignItems: "center" }}>
            <Photo path={photoOf(box.product.sku)} size={180} />
          </View>
          <Text style={styles.title}>{box.product.name}</Text>
          <Text style={styles.muted}>
            {box.product.sku} · Box {box.code}
          </Text>
          <Text style={styles.text}>
            {box.quantity} {box.product.unitOfMeasure} in this box
          </Text>
          <View style={{ backgroundColor: colors.navy, borderRadius: 14, padding: 16 }}>
            <Text style={{ color: "#cbd2e1", fontSize: 12 }}>
              {best ? "PUT IT AT" : toPlace && suggestion.isLoading ? "FINDING A BIN" : "KEEP IT AT"}
            </Text>
            <Text style={{ color: "#fff", fontSize: 22, fontWeight: "800" }}>
              {best?.code ?? (toPlace && suggestion.isLoading ? "..." : box.location.code)}
            </Text>
            <Text style={{ color: "#cbd2e1" }}>
              {box.location.warehouse.code} · {box.location.warehouse.name}
            </Text>
          </View>
          {best && (
            <View style={{ gap: 4 }}>
              <Text style={styles.heading}>Smart score {best.score}/100</Text>
              {best.reasons.map((reason) => (
                <Text key={reason} style={styles.text}>
                  • {reason}
                </Text>
              ))}
              <Text style={styles.muted}>
                Same product {best.parts.same}/35 · Door {best.parts.distance}/25 · Weight{" "}
                {best.parts.weight}/20 · Space {best.parts.space}/20
              </Text>
            </View>
          )}
          {toPlace && suggestion.data === null && (
            <Message text="No other bin suits this box. Keep it at the bin above." />
          )}
          {toPlace && suggestion.error && <Message text={suggestion.error.message} error />}
          {checkIn.error && <Message text={checkIn.error.message} error />}
          <Button
            title="Show on map"
            icon="map-outline"
            outline
            onPress={() => showOnMap(box.location.warehouse.id, best?.code ?? box.location.code)}
          />
          {toPlace && (
            <Button
              title={best ? `Check in at ${best.code}` : "Check in"}
              icon="checkmark-circle-outline"
              busy={checkIn.isPending || suggestion.isLoading}
              onPress={() => checkIn.mutate({ code: box.code, locationId: best?.locationId })}
            />
          )}
        </Card>
      )}

      {paused ? (
        !lookup.isPending && (
          <Button
            title="Scan next"
            icon="scan"
            outline={toPlace}
            disabled={checkIn.isPending}
            onPress={next}
          />
        )
      ) : (
        <>
          <Card>
            <Field
              label="Or type the code"
              value={typed}
              onChangeText={setTyped}
              autoCapitalize="characters"
              autoCorrect={false}
              placeholder="SKU-123456-0001"
              onSubmitEditing={() => handle(typed)}
            />
            <Button title="Find box" outline onPress={() => handle(typed)} disabled={!typed.trim()} />
          </Card>

          <Chips
            value={list}
            onChange={setList}
            options={[
              {
                value: "pending",
                label: `To check in${waiting.data ? ` (${waiting.data.length})` : ""}`,
              },
              {
                value: "checked",
                label: `Checked in${checked.data ? ` (${checked.data.length})` : ""}`,
              },
            ]}
          />
          <Card>
            {rows.error && <Message text={rows.error.message} error />}
            {!rows.data?.length && !rows.error && (
              <Text style={styles.muted}>
                {rows.isLoading
                  ? "Loading..."
                  : list === "pending"
                    ? "All boxes are checked in."
                    : "Nothing has been checked in yet."}
              </Text>
            )}
            {rows.data?.slice(0, 50).map((b) => (
              <Pressable
                key={`${b.product.sku}-${b.code}`}
                accessibilityRole="button"
                accessibilityHint="Shows the bin on the map"
                onPress={() => showOnMap(b.location.warehouse.id, b.location.code)}
                style={styles.row}
              >
                <Photo path={photoOf(b.product.sku)} />
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={styles.heading}>{b.product.name}</Text>
                  <Text style={styles.text}>
                    {b.code} · {b.quantity} {b.product.unitOfMeasure}
                  </Text>
                  <Text style={styles.muted}>
                    {b.location.warehouse.code} / {b.location.code}
                  </Text>
                  {b.scannedAt && (
                    <Text style={{ fontSize: 12, fontWeight: "700", color: colors.green }}>
                      Checked in {new Date(b.scannedAt).toLocaleString()}
                    </Text>
                  )}
                </View>
                <Ionicons name="map-outline" size={20} color={colors.red} />
              </Pressable>
            ))}
            {(rows.data?.length ?? 0) > 50 && (
              <Text style={styles.muted}>Showing the first 50.</Text>
            )}
          </Card>
        </>
      )}
    </FormScroll>
  );
}
