import { Image } from "react-native";
import { Tabs } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { isOpen, useMissingCases } from "../../src/data";
import { colors } from "../../src/theme";
import type { IconName } from "../../src/ui";

const icon = (name: IconName) =>
  function TabIcon({ focused }: { focused: boolean }) {
    return <Ionicons name={name} size={22} color={focused ? colors.red : colors.muted} />;
  };

export default function TabsLayout() {
  const open = useMissingCases().data?.filter(isOpen).length;
  return (
    <Tabs
      screenOptions={{
        tabBarActiveTintColor: colors.red,
        tabBarInactiveTintColor: colors.muted,
        headerStyle: { backgroundColor: "#fff" },
        headerTitleStyle: { fontWeight: "700", color: colors.navy },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: "Home",
          tabBarIcon: icon("home"),
          headerTitle: () => (
            <Image
              source={require("../../assets/logo.png")}
              style={{ width: 130, height: 44 }}
              resizeMode="contain"
            />
          ),
        }}
      />
      <Tabs.Screen name="scan" options={{ title: "Scan", tabBarIcon: icon("scan") }} />
      <Tabs.Screen name="stock" options={{ title: "Find", tabBarIcon: icon("search") }} />
      <Tabs.Screen
        name="missing"
        options={{ title: "Missing", tabBarIcon: icon("help-circle"), tabBarBadge: open || undefined }}
      />
      <Tabs.Screen name="profile" options={{ title: "Profile", tabBarIcon: icon("person") }} />
    </Tabs>
  );
}
