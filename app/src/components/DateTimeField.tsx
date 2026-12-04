import DateTimePicker, { type DateTimePickerEvent } from "@react-native-community/datetimepicker";
import { useState } from "react";
import { Platform, Pressable, StyleSheet, Text, View } from "react-native";
import { formatDateTime, fromZoned, zonedParts } from "../lib/format";
import { colors, radius } from "../lib/theme";
import { Label } from "./ui";

/**
 * Picks a wall-clock date + time in the society's timezone (defaults to IST). The
 * native picker works in the device zone, so we read back its local Y/M/D h:m and
 * rebuild the instant in the society zone explicitly: a phone set to another zone
 * still books in the society's clock (DST-correct for a US society).
 */
export function DateTimeField({
  label,
  value,
  onChange,
  minimumDate,
  timezone = "Asia/Kolkata",
}: {
  label: string;
  value: Date;
  onChange: (d: Date) => void;
  minimumDate?: Date;
  timezone?: string;
}) {
  const [mode, setMode] = useState<"date" | "time" | null>(null);
  const p = zonedParts(value, timezone);
  // A device-local Date that *displays* the society wall-clock values in the picker.
  const pickerValue = new Date(p.year, p.month, p.day, p.hour, p.minute);

  function handle(e: DateTimePickerEvent, d?: Date) {
    const m = mode;
    if (Platform.OS === "android") setMode(null);
    if (e.type !== "set" || !d) return;
    const next =
      m === "date"
        ? fromZoned(d.getFullYear(), d.getMonth(), d.getDate(), p.hour, p.minute, timezone)
        : fromZoned(p.year, p.month, p.day, d.getHours(), d.getMinutes(), timezone);
    onChange(next);
  }

  return (
    <View style={{ marginBottom: 12 }}>
      <Label>{label}</Label>
      <View style={{ flexDirection: "row", gap: 8 }}>
        <Pressable style={s.box} onPress={() => setMode("date")}>
          <Text style={s.text}>{formatDateTime(value.toISOString(), timezone).split(",")[0]}</Text>
        </Pressable>
        <Pressable style={s.box} onPress={() => setMode("time")}>
          <Text style={s.text}>{formatDateTime(value.toISOString(), timezone).split(", ")[1]}</Text>
        </Pressable>
      </View>
      {mode ? (
        <DateTimePicker
          value={pickerValue}
          mode={mode}
          minuteInterval={15}
          minimumDate={mode === "date" ? minimumDate : undefined}
          onChange={handle}
        />
      ) : null}
      {Platform.OS === "ios" && mode ? (
        <Pressable onPress={() => setMode(null)}>
          <Text style={{ color: colors.accent, fontWeight: "700", padding: 8 }}>Done</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const s = StyleSheet.create({
  box: {
    flex: 1,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    padding: 12,
    backgroundColor: colors.card,
  },
  text: { fontSize: 15, color: colors.fg, fontWeight: "600" },
});
