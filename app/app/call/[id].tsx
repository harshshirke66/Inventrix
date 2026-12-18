import { useEffect, useRef, useState } from "react";
import { BackHandler, PermissionsAndroid, Platform, View } from "react-native";
import { router, Stack, useLocalSearchParams } from "expo-router";
import { useQueryClient } from "@tanstack/react-query";
import { WebView, type WebViewMessageEvent } from "react-native-webview";
import { api, API_URL } from "../../src/api";
import { colors } from "../../src/theme";
import { Button, Message, styles } from "../../src/ui";

/** The live call. The sound runs in a web page; answering and saving happen here. */
export default function CallScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const queryClient = useQueryClient();
  const web = useRef<WebView<object>>(null);
  const answered = useRef(false);
  const [allowed, setAllowed] = useState(Platform.OS !== "android");
  const [over, setOver] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [result, setResult] = useState<string | null>(null);

  useEffect(() => {
    if (Platform.OS !== "android") return;
    void PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.RECORD_AUDIO!).then((answer) => {
      if (answer === PermissionsAndroid.RESULTS.GRANTED) setAllowed(true);
      else setProblem("Allow the microphone to take the call.");
    });
  }, []);

  const hangUp = () => web.current?.injectJavaScript("window.endCall && window.endCall(); true;");
  const live = allowed && !over && !problem;

  // Android's back button hangs up, so that what was said is still saved.
  useEffect(() => {
    if (!live || !answered.current) return;
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      hangUp();
      return true;
    });
    return () => sub.remove();
  });

  const post = <T,>(body: object) =>
    api<T>(`/api/vendor/calls/${id}`, { method: "POST", body });

  async function onMessage(event: WebViewMessageEvent) {
    const message = JSON.parse(event.nativeEvent.data);
    try {
      if (message.type === "ready" && !answered.current) {
        answered.current = true;
        const data = await post<object>({ action: "answer" });
        web.current?.injectJavaScript(
          `window.startCall && window.startCall(${JSON.stringify(data)}); true;`
        );
      }
      if (message.type === "ended") {
        setOver(true);
        if (message.problem) setProblem(message.problem);
        const saved = await post<{ summary: string | null }>({
          action: "end",
          transcript: message.transcript,
        });
        setResult(saved.summary ?? "Thank you. The call has been saved.");
        void queryClient.invalidateQueries();
      }
    } catch (error) {
      setProblem(error instanceof Error ? error.message : "The call failed.");
    }
  }

  return (
    <View style={{ flex: 1, backgroundColor: "#fff" }}>
      <Stack.Screen options={{ title: "Follow-up call", gestureEnabled: false, headerBackVisible: over || Boolean(problem) }} />
      {allowed && (
        <WebView<object>
          ref={web}
          source={{ uri: `${API_URL}/embed/call` }}
          originWhitelist={[`${API_URL}*`]}
          onMessage={(event) => void onMessage(event)}
          onError={() => setProblem("The call screen could not be opened.")}
          onHttpError={() => setProblem("The call screen could not be opened.")}
          javaScriptEnabled
          mediaPlaybackRequiresUserAction={false}
          allowsInlineMediaPlayback
          mediaCapturePermissionGrantType="grant"
        />
      )}
      <View style={[styles.content, { borderTopWidth: 1, borderColor: colors.border }]}>
        {problem && <Message text={problem} error />}
        {result && <Message text={result} />}
        {live ? (
          <Button title="End call" icon="call" onPress={hangUp} />
        ) : (
          <Button title="Close" outline onPress={() => router.back()} />
        )}
      </View>
    </View>
  );
}
