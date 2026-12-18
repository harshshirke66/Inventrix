import { Platform } from "react-native";
import Constants, { ExecutionEnvironment } from "expo-constants";
import { api } from "./api";

/** Expo Go cannot receive push notifications, and loading the library there fails. */
const supported = Constants.executionEnvironment !== ExecutionEnvironment.StoreClient;
let registered = false;

/** Asks to notify and tells the server where to reach this phone about calls. */
export async function registerForCalls() {
  if (!supported) return;
  try {
    const Notifications = await import("expo-notifications");
    if (Platform.OS === "android") {
      await Notifications.setNotificationChannelAsync("calls", {
        name: "Incoming calls",
        importance: Notifications.AndroidImportance.MAX,
        sound: "default",
        vibrationPattern: [0, 900, 700, 900, 700, 900],
      });
    }
    const { granted } = await Notifications.requestPermissionsAsync();
    const projectId = Constants.expoConfig?.extra?.eas?.projectId;
    if (!granted || !projectId) return;
    const { data } = await Notifications.getExpoPushTokenAsync({ projectId });
    await api("/api/auth/push-token", { method: "POST", body: { token: data } });
    registered = true;
  } catch (error) {
    // Calls still ring while the app is open.
    console.warn("Push notifications are not set up:", error);
  }
}

export async function forgetPhone() {
  if (!registered) return;
  registered = false;
  await api("/api/auth/push-token", { method: "POST", body: { token: null } }).catch(() => {});
}
