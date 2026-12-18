import { useEffect, useRef, useState, type ComponentRef } from "react";
import { BackHandler, PermissionsAndroid, Platform, ScrollView, Text, View } from "react-native";
import { router, Stack, useLocalSearchParams } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useQueryClient } from "@tanstack/react-query";
import { WebView, type WebViewMessageEvent } from "react-native-webview";
import { api, API_URL } from "../../src/api";
import { CallButton, PulseAvatar } from "../../src/call-ui";
import { colors } from "../../src/theme";

type Turn = { who: "agent" | "vendor"; text: string };

const clock = (seconds: number) =>
  `${String(Math.floor(seconds / 60)).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;

/**
 * The live call. The sound runs in a web page kept out of sight; this screen shows it,
 * and answering and saving happen here.
 */
export default function CallScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const insets = useSafeAreaInsets();
  const queryClient = useQueryClient();
  const web = useRef<WebView<object>>(null);
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const answered = useRef(false);
  const finished = useRef(false);
  const [allowed, setAllowed] = useState(Platform.OS !== "android");
  const [connected, setConnected] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [muted, setMuted] = useState(false);
  const [turns, setTurns] = useState<Turn[]>([]);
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

  // Leaving before there is a conversation to save still has to end the call.
  useEffect(
    () => () => {
      if (finished.current) return;
      void api(`/api/vendor/calls/${id}`, { method: "POST", body: { action: "decline" } }).catch(
        () => {}
      );
    },
    [id]
  );

  const live = allowed && !over && !problem;
  const run = (script: string) => web.current?.injectJavaScript(`${script}; true;`);
  const hangUp = () => run("window.endCall && window.endCall()");

  useEffect(() => {
    if (!connected || !live) return;
    const timer = setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => clearInterval(timer);
  }, [connected, live]);

  // Android's back button hangs up, so that what was said is still saved.
  useEffect(() => {
    if (!live) return;
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      if (!answered.current) return false;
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
        run(`window.startCall && window.startCall(${JSON.stringify(data)})`);
      }
      if (message.type === "connected") setConnected(true);
      if (message.type === "turns") setTurns(message.turns);
      if (message.type === "ended") {
        finished.current = true;
        setOver(true);
        setTurns(message.transcript);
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

  const status = problem
    ? "Call failed"
    : over
      ? `Call ended · ${clock(seconds)}`
      : connected
        ? clock(seconds)
        : "Connecting...";

  return (
    <View
      style={{
        flex: 1,
        backgroundColor: colors.navy,
        paddingTop: insets.top + 12,
        paddingBottom: insets.bottom + 24,
      }}
    >
      <Stack.Screen options={{ headerShown: false, gestureEnabled: false }} />
      <StatusBar style="light" />

      <View style={{ alignItems: "center" }}>
        <PulseAvatar active={live} size={88} />
        <Text style={{ color: "#fff", fontSize: 22, fontWeight: "800" }}>INVENTRIX Assistant</Text>
        <Text style={{ color: connected && live ? "#6ce9a6" : "#98a2b3", fontSize: 15, marginTop: 4 }}>
          {status}
        </Text>
      </View>

      <ScrollView
        ref={scroll}
        style={{ flex: 1, marginVertical: 16 }}
        contentContainerStyle={{ paddingHorizontal: 16, gap: 10 }}
        onContentSizeChange={() => scroll.current?.scrollToEnd({ animated: true })}
      >
        {!turns.length && !problem && (
          <Text style={{ color: "#667085", textAlign: "center", marginTop: 24 }}>
            {connected ? "Speak normally, in Hindi or English." : "Please wait a moment."}
          </Text>
        )}
        {turns.map((t, index) => (
          <View
            key={index}
            style={{
              alignSelf: t.who === "agent" ? "flex-start" : "flex-end",
              maxWidth: "84%",
              backgroundColor: t.who === "agent" ? "#ffffff17" : colors.red,
              borderRadius: 18,
              paddingHorizontal: 14,
              paddingVertical: 10,
              gap: 2,
            }}
          >
            <Text style={{ color: "#ffffff99", fontSize: 11, fontWeight: "700" }}>
              {t.who === "agent" ? "Assistant" : "You"}
            </Text>
            <Text style={{ color: "#fff", fontSize: 15 }}>{t.text}</Text>
          </View>
        ))}
        {problem && (
          <Text style={{ color: "#fda29b", textAlign: "center", fontWeight: "600" }}>{problem}</Text>
        )}
        {result && (
          <View style={{ backgroundColor: "#fff", borderRadius: 16, padding: 16, gap: 6 }}>
            <Text style={{ color: colors.green, fontWeight: "800" }}>Sent to the buyer</Text>
            <Text style={{ color: colors.text }}>{result}</Text>
          </View>
        )}
      </ScrollView>

      <View style={{ flexDirection: "row", justifyContent: "center", gap: 48 }}>
        {live ? (
          <>
            <CallButton
              icon={muted ? "mic-off" : "mic"}
              label={muted ? "Unmute" : "Mute"}
              color={muted ? "#f79009" : "#ffffff26"}
              onPress={() => {
                run(`window.setMuted && window.setMuted(${!muted})`);
                setMuted(!muted);
              }}
            />
            <CallButton
              icon="call"
              turned
              label="End call"
              color={colors.red}
              onPress={() => (connected ? hangUp() : router.back())}
            />
          </>
        ) : (
          <CallButton icon="close" label="Close" color="#ffffff26" onPress={() => router.back()} />
        )}
      </View>

      {allowed && (
        <View style={{ position: "absolute", width: 1, height: 1, opacity: 0.01 }}>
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
        </View>
      )}
    </View>
  );
}
