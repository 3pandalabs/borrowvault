import { Stack } from "expo-router";
import { colors } from "../../src/lib/theme";
import { loc } from "../../src/lib/terms";

export default function OnboardingLayout() {
  return (
    <Stack
      screenOptions={{
        headerTintColor: colors.fg,
        headerTitleStyle: { fontWeight: "700" },
        contentStyle: { backgroundColor: colors.bg },
      }}
    >
      <Stack.Screen name="index" options={{ title: loc("Find your society") }} />
      <Stack.Screen name="join" options={{ title: loc("Your flat") }} />
      <Stack.Screen name="pending" options={{ title: "Verification", headerBackVisible: false }} />
    </Stack>
  );
}
