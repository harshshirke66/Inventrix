import { useCallback, useRef, useState } from "react";
import { Text, View } from "react-native";
import { router, useFocusEffect } from "expo-router";
import { CameraView, useCameraPermissions } from "expo-camera";
import * as Haptics from "expo-haptics";
import { useMutation } from "@tanstack/react-query";
import { api, ApiError } from "../../src/api";
import { useToScan, type Box } from "../../src/data";
import { colors } from "../../src/theme";
import { Button, Card, Field, Message, FormScroll, styles } from "../../src/ui";

export default function Scan() {
  const [permission, requestPermission] = useCameraPermissions();
  const [typed, setTyped] = useState("");
  const waiting = useToScan();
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

  const scan = useMutation({
    mutationFn: async (code: string) => {
      try {
        return await api<{ box: Box; alreadyScanned: boolean }>("/api/boxes/scan", {
          method: "POST",
          body: { code },
        });
      } catch (error) {
        // Not a box code: it may be a maker's barcode or a SKU.
        if (!(error instanceof ApiError) || error.status !== 404) throw error;
        const found = await api<{ product: { id: string } }>(
          `/api/products/barcode/${encodeURIComponent(code)}`
        ).catch(() => {
          throw error;
        });
        router.push({ pathname: "/product/[id]", params: { id: found.product.id } });
        return null;
      }
    },
    onSuccess: (result) =>
      void Haptics.notificationAsync(
        result?.alreadyScanned
          ? Haptics.NotificationFeedbackType.Warning
          : Haptics.NotificationFeedbackType.Success
      ),
    onError: () => void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error),
  });

  function handle(code: string) {
    if (busy.current || !code.trim()) return;
    busy.current = true;
    setPaused(true);
    scan.mutate(code.trim());
  }

  function next() {
    busy.current = false;
    setPaused(false);
    setTyped("");
    scan.reset();
  }

  const box = scan.data?.box;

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

      {scan.isPending && <Text style={[styles.muted, { textAlign: "center" }]}>Checking...</Text>}
      {scan.error && <Message text={scan.error.message} error />}

      {box && (
        <Card>
          <Message
            text={scan.data?.alreadyScanned ? "Already scanned in earlier" : "Box scanned in"}
            error={scan.data?.alreadyScanned}
          />
          <Text style={styles.heading}>{box.product.name}</Text>
          <Text style={styles.muted}>{box.code}</Text>
          <Text style={styles.text}>
            {box.quantity} {box.product.unitOfMeasure} in this box
          </Text>
          <View style={{ backgroundColor: colors.navy, borderRadius: 14, padding: 16 }}>
            <Text style={{ color: "#cbd2e1", fontSize: 12 }}>KEEP IT AT</Text>
            <Text style={{ color: "#fff", fontSize: 22, fontWeight: "800" }}>
              {box.location.code}
            </Text>
            <Text style={{ color: "#cbd2e1" }}>
              {box.location.warehouse.code} · {box.location.warehouse.name}
            </Text>
          </View>
        </Card>
      )}

      {paused && !scan.isPending ? (
        <Button title="Scan next" icon="scan" onPress={next} />
      ) : (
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
          <Button
            title="Check code"
            outline
            onPress={() => handle(typed)}
            disabled={!typed.trim()}
          />
        </Card>
      )}

      {!paused && (
        <Card>
          <Text style={styles.heading}>
            To scan in{waiting.data ? ` (${waiting.data.length})` : ""}
          </Text>
          {waiting.error && <Message text={waiting.error.message} error />}
          {!waiting.data?.length && !waiting.error && (
            <Text style={styles.muted}>
              {waiting.isLoading ? "Loading..." : "All boxes are scanned in."}
            </Text>
          )}
          {waiting.data?.slice(0, 50).map((b) => (
            <View
              key={`${b.product.sku}-${b.code}`}
              style={{ borderTopWidth: 1, borderColor: colors.border, paddingTop: 10, gap: 2 }}
            >
              <Text style={styles.heading}>{b.product.name}</Text>
              <Text style={styles.text}>
                {b.code} · {b.quantity} {b.product.unitOfMeasure}
              </Text>
              <Text style={styles.muted}>
                Keep at {b.location.warehouse.code} / {b.location.code}
              </Text>
            </View>
          ))}
          {(waiting.data?.length ?? 0) > 50 && (
            <Text style={styles.muted}>Showing the first 50.</Text>
          )}
        </Card>
      )}
    </FormScroll>
  );
}
