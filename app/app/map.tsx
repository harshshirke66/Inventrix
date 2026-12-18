import { useEffect, useRef, useState } from "react";
import { Text, View } from "react-native";
import { Stack, useLocalSearchParams } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { WebView } from "react-native-webview";
import { api, API_URL } from "../src/api";
import { colors } from "../src/theme";
import { Button, Message, styles } from "../src/ui";

/** Where a bin is in the warehouse, on the same 2D and 3D map the website draws. */
export default function MapScreen() {
  const { warehouseId, code } = useLocalSearchParams<{ warehouseId: string; code: string }>();
  const web = useRef<WebView<object>>(null);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  const map = useQuery({
    queryKey: ["map", warehouseId],
    queryFn: () =>
      api<{ warehouse: object; locations: object[] }>(`/api/warehouses/${warehouseId}/locations`),
    refetchInterval: 15_000,
  });

  useEffect(() => {
    if (!ready || !map.data) return;
    const payload = JSON.stringify({ ...map.data, target: code });
    web.current?.injectJavaScript(`window.showMap && window.showMap(${payload}); true;`);
  }, [ready, map.data, code]);

  // The page says when it is ready; silence means it could not be opened.
  useEffect(() => {
    if (ready) return;
    const timer = setTimeout(() => setFailed(true), 25_000);
    return () => clearTimeout(timer);
  }, [ready, attempt]);

  function retry() {
    setFailed(false);
    setReady(false);
    setAttempt((n) => n + 1);
  }

  const problem = map.error?.message ?? (failed && !ready ? "The map could not be opened." : null);

  return (
    <View style={{ flex: 1, backgroundColor: "#fff" }}>
      <Stack.Screen options={{ title: code }} />
      {problem ? (
        <View style={styles.content}>
          <Message text={problem} error />
          <Button
            title="Try again"
            onPress={() => {
              void map.refetch();
              retry();
            }}
          />
        </View>
      ) : (
        <>
          {!ready && (
            <Text style={[styles.muted, { textAlign: "center", padding: 16, color: colors.muted }]}>
              Opening map...
            </Text>
          )}
          <WebView<object>
            key={attempt}
            ref={web}
            source={{ uri: `${API_URL}/embed/map` }}
            originWhitelist={[`${API_URL}*`]}
            onMessage={(event) => event.nativeEvent.data === "ready" && setReady(true)}
            onError={() => setFailed(true)}
            onHttpError={() => setFailed(true)}
            nestedScrollEnabled
          />
        </>
      )}
    </View>
  );
}
