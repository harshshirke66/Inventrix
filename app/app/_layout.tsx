import { useEffect, useState } from "react";
import { ActivityIndicator, Image, View } from "react-native";
import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import * as SplashScreen from "expo-splash-screen";
import { MutationCache, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { KeyboardProvider, KeyboardToolbar } from "react-native-keyboard-controller";
import { AuthProvider, useAuth } from "../src/auth";
import { accessOf } from "../src/roles";
import { colors } from "../src/theme";
import { Button, Message } from "../src/ui";

// The splash stays up until we know who is signed in, so no blank screen shows between.
void SplashScreen.preventAutoHideAsync();
SplashScreen.setOptions({ fade: true, duration: 300 });

function Screens() {
  const { user, loading, offline, retry, signOut } = useAuth();

  useEffect(() => {
    if (!loading) void SplashScreen.hideAsync();
  }, [loading]);

  if (loading || offline) {
    return (
      <View style={{ flex: 1, justifyContent: "center", padding: 32, gap: 24, backgroundColor: "#fff" }}>
        <Image
          source={require("../assets/logo.png")}
          style={{ width: "100%", height: 90 }}
          resizeMode="contain"
        />
        {loading ? (
          <ActivityIndicator color={colors.red} />
        ) : (
          <>
            <Message text={offline!} error />
            <Button title="Try again" onPress={retry} />
            <Button title="Sign out" outline onPress={() => void signOut()} />
          </>
        )}
      </View>
    );
  }

  const temporary = Boolean(user?.mustChangePassword);
  // Vendors are outside the company: the tabs show them only their orders.
  const { vendor } = accessOf(user);
  return (
    <Stack
      screenOptions={{
        headerStyle: { backgroundColor: "#fff" },
        headerTintColor: colors.navy,
        contentStyle: { backgroundColor: colors.background },
      }}
    >
      <Stack.Protected guard={!user}>
        <Stack.Screen name="login" options={{ headerShown: false }} />
      </Stack.Protected>
      <Stack.Protected guard={temporary}>
        <Stack.Screen name="change-password" options={{ headerShown: false }} />
      </Stack.Protected>
      <Stack.Protected guard={Boolean(user) && !temporary}>
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
      </Stack.Protected>
      <Stack.Protected guard={vendor && !temporary}>
        <Stack.Screen name="call/[id]" options={{ title: "Follow-up call" }} />
      </Stack.Protected>
      <Stack.Protected guard={Boolean(user) && !temporary && !vendor}>
        <Stack.Screen name="product/[id]" options={{ title: "Product" }} />
        <Stack.Screen name="map" options={{ title: "Map" }} />
        <Stack.Screen name="missing/[id]" options={{ title: "Missing item" }} />
      </Stack.Protected>
    </Stack>
  );
}

export default function RootLayout() {
  const [queryClient] = useState(() => {
    const client: QueryClient = new QueryClient({
      mutationCache: new MutationCache({ onSuccess: () => void client.invalidateQueries() }),
      defaultOptions: { queries: { staleTime: 30_000, retry: 1 } },
    });
    return client;
  });

  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <KeyboardProvider>
          <StatusBar style="dark" />
          <Screens />
          {/* Previous, next and done buttons above the keyboard, on every screen. */}
          <KeyboardToolbar />
        </KeyboardProvider>
      </AuthProvider>
    </QueryClientProvider>
  );
}
