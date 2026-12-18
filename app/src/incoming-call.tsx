import { useEffect, useState } from "react";
import { Modal, Text, Vibration, View } from "react-native";
import { router } from "expo-router";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { api } from "./api";
import { registerForCalls } from "./push";
import { CallButton, PulseAvatar } from "./call-ui";
import { colors } from "./theme";

/** Rings the vendor's phone while the app is open. */
export function IncomingCall() {
  const [handled, setHandled] = useState("");
  const insets = useSafeAreaInsets();
  useEffect(() => {
    void registerForCalls();
  }, []);
  const incoming = useQuery({
    queryKey: ["incoming-call"],
    queryFn: () =>
      api<{ call: { id: string; poNumber: string } | null }>("/api/vendor/calls/incoming").then(
        (r) => r.call
      ),
    refetchInterval: 6_000,
    staleTime: 0,
  });
  const call = incoming.data && incoming.data.id !== handled ? incoming.data : null;
  const id = call?.id;

  useEffect(() => {
    if (!id) return;
    Vibration.vibrate([0, 900, 700], true);
    return () => Vibration.cancel();
  }, [id]);

  const decline = useMutation({
    mutationFn: (callId: string) =>
      api(`/api/vendor/calls/${callId}`, { method: "POST", body: { action: "decline" } }),
  });

  return (
    <Modal
      visible={Boolean(call)}
      animationType="slide"
      statusBarTranslucent
      navigationBarTranslucent
      onRequestClose={() => {}}
    >
      <View
        style={{
          flex: 1,
          backgroundColor: colors.navy,
          justifyContent: "space-between",
          alignItems: "center",
          paddingHorizontal: 24,
          paddingTop: insets.top + 48,
          // Clear of the phone's own navigation buttons.
          paddingBottom: insets.bottom + 40,
        }}
      >
        <View style={{ alignItems: "center", gap: 6 }}>
          <Text style={{ color: "#98a2b3", fontSize: 13, fontWeight: "700", letterSpacing: 2 }}>
            INCOMING CALL
          </Text>
          <Text style={{ color: "#fff", fontSize: 28, fontWeight: "800" }}>INVENTRIX Assistant</Text>
          <Text style={{ color: "#cbd2e1", fontSize: 15 }}>Follow-up for your order</Text>
          <Text
            style={{
              color: "#fff",
              fontSize: 13,
              marginTop: 8,
              backgroundColor: "#ffffff1a",
              paddingHorizontal: 12,
              paddingVertical: 6,
              borderRadius: 999,
              overflow: "hidden",
            }}
          >
            {call?.poNumber}
          </Text>
        </View>

        <PulseAvatar active={Boolean(call)} />

        <View style={{ alignSelf: "stretch", gap: 28 }}>
          <Text style={{ color: "#98a2b3", fontSize: 12, textAlign: "center" }}>
            AI voice call · the conversation is saved as text
          </Text>
          <View style={{ flexDirection: "row", justifyContent: "space-around" }}>
            <CallButton
              icon="call"
              turned
              label="Decline"
              color={colors.red}
              onPress={() => {
                if (!call) return;
                setHandled(call.id);
                decline.mutate(call.id);
              }}
            />
            <CallButton
              icon="call"
              label="Accept"
              color="#12b76a"
              onPress={() => {
                if (!call) return;
                setHandled(call.id);
                router.push({ pathname: "/call/[id]", params: { id: call.id } });
              }}
            />
          </View>
        </View>
      </View>
    </Modal>
  );
}
