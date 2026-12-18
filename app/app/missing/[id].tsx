import { useRef, useState } from "react";
import { Text, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { CameraView, useCameraPermissions } from "expo-camera";
import * as Haptics from "expo-haptics";
import { useMutation, useQuery } from "@tanstack/react-query";
import { api } from "../../src/api";
import { useAuth } from "../../src/auth";
import { isOpen, useMissingCases, type Box, type MissingCase } from "../../src/data";
import { colors } from "../../src/theme";
import { Button, Card, Field, FormScroll, Message, styles } from "../../src/ui";

interface Suggestion {
  binId: string;
  code: string;
  score: number;
  reasons: string[];
}

interface Bin {
  id: string;
  code: string;
}

/** Looking for something that was not in its bin: where to search, and closing the case. */
export default function MissingScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const cases = useMissingCases();
  const found = cases.data?.find((c) => c.id === id);

  if (!found) {
    return (
      <View style={[styles.screen, styles.content]}>
        <Text style={styles.muted}>
          {cases.isFetching ? "Loading..." : (cases.error?.message ?? "Case not found.")}
        </Text>
      </View>
    );
  }
  return <Search missing={found} />;
}

function Search({ missing }: { missing: MissingCase }) {
  const { user } = useAuth();
  const canChange = user?.permissions?.includes("inventory:write");
  const open = isOpen(missing);
  const url = `/api/misplaced/cases/${missing.id}`;
  /** The bin the item turned up in, once the worker says so. */
  const [at, setAt] = useState<Bin | null>(null);
  const [typed, setTyped] = useState("");

  const search = useQuery({
    queryKey: ["missing-search", missing.id],
    enabled: open,
    queryFn: () => api<{ suggestions: Suggestion[]; checked: number }>(url),
  });
  const bins = useQuery({
    queryKey: ["bins", missing.warehouseId],
    enabled: open,
    queryFn: () =>
      api<{ locations: Bin[] }>(`/api/warehouses/${missing.warehouseId}/locations`).then(
        (r) => r.locations
      ),
  });
  const act = useMutation({
    mutationFn: (body: object) => api(url, { method: "POST", body }),
    onSuccess: () => {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      setAt(null);
      setTyped("");
    },
  });

  const elsewhere = bins.data?.find((b) => b.code === typed.trim().toUpperCase());
  const showOnMap = (code: string) =>
    router.push({ pathname: "/map", params: { warehouseId: missing.warehouseId, code } });

  return (
    <FormScroll style={styles.screen} contentContainerStyle={styles.content}>
      <Card>
        <Text style={styles.title}>{missing.product.name}</Text>
        <Text style={styles.muted}>{missing.product.sku}</Text>
        <Text style={styles.text}>Missing from {missing.expectedLocation.code}</Text>
        {!open && (
          <Message
            text={
              missing.foundLocation
                ? `Found in ${missing.foundLocation.code}. Case closed.`
                : "Case closed."
            }
          />
        )}
      </Card>

      {act.error && <Message text={act.error.message} error />}

      {open && at && (
        <Confirm
          key={at.id}
          missing={missing}
          bin={at}
          busy={act.isPending}
          onDone={(leftThere, boxCode) =>
            act.mutate({ action: "FOUND", locationId: at.id, leftThere, boxCode })
          }
          onCancel={() => setAt(null)}
        />
      )}

      {open && !at && (
        <>
          <Text style={styles.heading}>Search these bins, in this order</Text>
          {search.isLoading && <Text style={styles.muted}>Loading...</Text>}
          {search.error && <Message text={search.error.message} error />}
          {search.data?.suggestions.length === 0 && (
            <Text style={styles.muted}>No bin left to suggest.</Text>
          )}
          {search.data?.suggestions.map((s, i) => (
            <Card key={s.binId}>
              <View style={[styles.row, { justifyContent: "space-between" }]}>
                <Text style={styles.title}>
                  {i + 1}. {s.code}
                </Text>
                <Text style={styles.muted}>score {s.score}</Text>
              </View>
              {s.reasons.map((reason) => (
                <Text key={reason} style={styles.text}>
                  • {reason}
                </Text>
              ))}
              <Button title="Show on map" icon="map-outline" outline onPress={() => showOnMap(s.code)} />
              {canChange && (
                <View style={styles.row}>
                  <Button
                    title="Not here"
                    outline
                    style={{ flex: 1 }}
                    disabled={act.isPending}
                    onPress={() => act.mutate({ action: "NOT_HERE", locationId: s.binId })}
                  />
                  <Button
                    title="Found here"
                    style={{ flex: 1 }}
                    disabled={act.isPending}
                    onPress={() => setAt({ id: s.binId, code: s.code })}
                  />
                </View>
              )}
            </Card>
          ))}

          {canChange && (
            <Card>
              <Field
                label="Found in another bin? Type its code"
                value={typed}
                onChangeText={setTyped}
                autoCapitalize="characters"
                autoCorrect={false}
                placeholder={missing.expectedLocation.code}
              />
              <Button
                title={elsewhere ? `Found in ${elsewhere.code}` : "Found there"}
                outline
                disabled={!elsewhere}
                onPress={() => setAt(elsewhere!)}
              />
              <Text style={styles.muted}>{search.data?.checked ?? 0} bins checked so far</Text>
              <Button
                title="Start over"
                outline
                disabled={act.isPending}
                onPress={() => act.mutate({ action: "START_OVER" })}
              />
              <Button
                title="Close without finding"
                outline
                disabled={act.isPending}
                onPress={() => act.mutate({ action: "DISMISS" })}
              />
            </Card>
          )}
        </>
      )}
    </FormScroll>
  );
}

/** Scanning the box proves the right thing was found before the case is closed. */
function Confirm({
  missing,
  bin,
  busy,
  onDone,
  onCancel,
}: {
  missing: MissingCase;
  bin: Bin;
  busy: boolean;
  onDone: (leftThere: boolean, boxCode?: string) => void;
  onCancel: () => void;
}) {
  const [permission, requestPermission] = useCameraPermissions();
  const [typed, setTyped] = useState("");
  // The camera reports the same code many times a second.
  const reading = useRef(false);

  const boxes = useQuery({
    queryKey: ["boxes", missing.product.id],
    queryFn: () =>
      api<{ boxes: Box[] }>(`/api/boxes?productId=${missing.product.id}`).then((r) => r.boxes),
  });
  const scan = useMutation({
    mutationFn: async (code: string) => {
      const box = boxes.data?.find((b) => b.code === code.trim().toUpperCase());
      if (!box) throw new Error("This is not a box of the missing product");
      if (
        box.location.code !== missing.expectedLocation.code ||
        box.location.warehouse.id !== missing.warehouseId
      ) {
        throw new Error(`That box belongs in ${box.location.code}, not the missing one`);
      }
      return box.code;
    },
    onError: () => {
      reading.current = false;
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
    },
    onSuccess: () => void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success),
  });

  function handle(code: string) {
    if (reading.current || !code.trim()) return;
    reading.current = true;
    scan.mutate(code);
  }

  // Stock recorded without box codes has nothing to scan.
  const needsScan = boxes.data?.some(
    (b) =>
      b.location.code === missing.expectedLocation.code &&
      b.location.warehouse.id === missing.warehouseId
  );
  const ready = Boolean(boxes.data) && (!needsScan || Boolean(scan.data));
  const elsewhere = bin.id !== missing.expectedLocation.id;

  return (
    <Card style={{ borderColor: colors.navy }}>
      <Text style={styles.heading}>Found in {bin.code}</Text>
      {boxes.isLoading && <Text style={styles.muted}>Loading...</Text>}
      {boxes.error && <Message text={boxes.error.message} error />}

      {needsScan && !scan.data && (
        <>
          <Text style={styles.muted}>Scan the box you found.</Text>
          {permission?.granted ? (
            <View style={{ height: 220, borderRadius: 14, overflow: "hidden" }}>
              <CameraView
                style={{ flex: 1 }}
                facing="back"
                barcodeScannerSettings={{ barcodeTypes: ["code128", "qr"] }}
                onBarcodeScanned={({ data }) => handle(data)}
              />
            </View>
          ) : (
            <Button title="Allow camera" onPress={() => void requestPermission()} />
          )}
          <Field
            label="Or type the box code"
            value={typed}
            onChangeText={setTyped}
            autoCapitalize="characters"
            autoCorrect={false}
            onSubmitEditing={() => handle(typed)}
          />
          <Button title="Check code" outline disabled={!typed.trim()} onPress={() => handle(typed)} />
        </>
      )}
      {scan.error && <Message text={scan.error.message} error />}
      {scan.data && <Message text={`Box ${scan.data} confirmed`} />}

      <Button
        title={`Put it back in ${missing.expectedLocation.code}`}
        disabled={!ready}
        busy={busy}
        onPress={() => onDone(false, scan.data)}
      />
      {elsewhere && (
        <Button
          title={`Leave it in ${bin.code}`}
          outline
          disabled={!ready || busy}
          onPress={() => onDone(true, scan.data)}
        />
      )}
      <Button title="Cancel" outline onPress={onCancel} />
    </Card>
  );
}
