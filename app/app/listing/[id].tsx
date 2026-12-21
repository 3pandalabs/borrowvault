import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import { Image, ScrollView, Text, View } from "react-native";
import { DateTimeField } from "../../src/components/DateTimeField";
import { slotTitle } from "../../src/components/Evidence";
import { confirmBlock, ReportModal, type ReportTarget } from "../../src/components/Safety";
import { Button, Card, Chip, ErrorText, FREE_GREEN, FreeBadge, H1, H2, KV, Loading, P, Screen, TrustBadge } from "../../src/components/ui";
import { useAction, useLoader, useNow } from "../../src/hooks/useAsync";
import { useAuth } from "../../src/hooks/useAuth";
import { bookingRequestError, chatError, createBooking, createConversation, getAvailability, getListing } from "../../src/lib/api";
import { displayTimezone, formatDateTime, formatMoney, fromZoned, zonedParts } from "../../src/lib/format";
import { categoryLabel, feeLabel, PRICING_LABEL, priceLine } from "../../src/lib/labels";
import { colors } from "../../src/lib/theme";
import type { BusyRange, Listing, PricingUnit } from "../../src/lib/types";
import { loc } from "../../src/lib/terms";

const HOUR = 3600_000;

function defaultStart(): Date {
  // Next full hour in the society's zone, at least 2 h out (lender needs time to accept + get paid).
  const tz = displayTimezone();
  const p = zonedParts(new Date(Date.now() + 2 * HOUR), tz);
  return fromZoned(p.year, p.month, p.day, p.hour + 1, 0, tz);
}

function estimateFee(l: Listing, unit: PricingUnit, start: Date, end: Date): number | null {
  const ms = end.getTime() - start.getTime();
  if (ms <= 0) return null;
  if (unit === "hourly" && l.hourlyPaise) return Math.ceil(ms / HOUR) * l.hourlyPaise;
  if (unit === "daily" && l.dailyPaise) return Math.ceil(ms / (24 * HOUR)) * l.dailyPaise;
  if (unit === "weekend" && l.weekendPaise) return l.weekendPaise;
  return null;
}

export default function ListingDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { user } = useAuth();
  const { data: l, error, loading, reload } = useLoader(() => getListing(id), [id]);
  const [busy, setBusy] = useState<BusyRange[]>([]);
  const units = useMemo(
    () => (l ? (["hourly", "daily", "weekend"] as const).filter((u) => l[`${u}Paise` as const]) : []),
    [l],
  );
  const [pickedUnit, setUnit] = useState<PricingUnit | null>(null);
  const unit: PricingUnit | null = pickedUnit ?? units[0] ?? null;
  const [start, setStart] = useState(defaultStart);
  const [end, setEnd] = useState(() => new Date(defaultStart().getTime() + 2 * HOUR));
  const action = useAction();
  const ask = useAction();
  const now = useNow(30_000);
  const [report, setReport] = useState<ReportTarget | null>(null);

  useEffect(() => {
    if (!l) return;
    const from = new Date().toISOString();
    const to = new Date(Date.now() + 30 * 24 * HOUR).toISOString();
    getAvailability(l.id, from, to).then(setBusy).catch(() => setBusy([]));
  }, [l]);

  if (!l) {
    return (
      <Screen onRefresh={reload} refreshing={loading}>
        <Stack.Screen options={{ title: "Listing" }} />
        {loading ? <Loading /> : <ErrorText>{error}</ErrorText>}
      </Screen>
    );
  }

  const isOwner = l.owner.id === user?.id;
  const photoList = l.photoUrls ?? [];
  // Free listings: no pricing unit, the fee is always 0 (ROUTES.md "Free listings").
  const fee = l.isFree ? (end > start ? 0 : null) : unit ? estimateFee(l, unit, start, end) : null;
  const clash = busy.some((r) => new Date(r.startsAt) < end && new Date(r.endsAt) > start);
  const lenMs = end.getTime() - start.getTime();
  const tooLong =
    lenMs > 30 * 24 * HOUR
      ? "Bookings can be at most 30 days."
      : !l.isFree && unit === "weekend" && lenMs > 72 * HOUR
        ? "A weekend booking can be at most 72 hours."
        : null;
  const valid = (l.isFree || !!unit) && end > start && start.getTime() > now && !clash && !tooLong;

  async function askQuestion() {
    await ask.run(async () => {
      let c;
      try {
        // 200 = the chat I already have about this listing, 201 = a new one.
        c = await createConversation(l!.id);
      } catch (err) {
        throw new Error(chatError(err));
      }
      router.push(`/chat/${c.id}`);
    });
  }

  async function request() {
    const ok = await action.run(async () => {
      let b;
      try {
        b = await createBooking({ listingId: l!.id, startsAt: start.toISOString(), endsAt: end.toISOString(), ...(l!.isFree ? {} : { pricing: unit! }) });
      } catch (err) {
        // 403 = unpaid dispute award or trust < 2.0: explain instead of "not allowed".
        throw new Error(bookingRequestError(err));
      }
      router.replace(`/booking/${b.id}`);
    });
    if (!ok) void getAvailability(l!.id, new Date().toISOString(), new Date(Date.now() + 30 * 24 * HOUR).toISOString()).then(setBusy).catch(() => {});
  }

  return (
    <Screen onRefresh={reload} refreshing={loading}>
      <Stack.Screen options={{ title: l.kind === "item" ? "Item" : "Skill" }} />
      {photoList.length ? (
        <ScrollView horizontal pagingEnabled showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -16 }}>
          {photoList.map((u) => (
            <Image key={u} source={{ uri: u }} style={{ width: 360, height: 240, backgroundColor: colors.bgSubtle }} resizeMode="cover" />
          ))}
        </ScrollView>
      ) : null}
      <H1>{l.title}</H1>
      {l.isFree ? (
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8, backgroundColor: "#ecfdf5", borderRadius: 12, padding: 10 }}>
          <FreeBadge large />
          <Text style={{ flex: 1, fontWeight: "700", color: FREE_GREEN }}>
            {l.kind === "skill" ? loc("Offered for free by your neighbour", l.country) : loc("Lent for free by your neighbour", l.country)}
          </Text>
        </View>
      ) : (
        <Text style={{ fontSize: 16, fontWeight: "700", color: colors.accent }}>{priceLine(l)}</Text>
      )}
      {l.status === "removed" ? (
        <Card style={{ borderColor: colors.danger }}>
          <H2>{loc("Removed by a society admin", l.country)}</H2>
          {l.removal?.note ? <P>{l.removal.note}</P> : null}
          <P muted>{"Nobody else can see it, and it can't be put back. Bookings that are already running carry on."}</P>
        </Card>
      ) : l.status !== "active" ? (
        <Chip label={`This listing is ${l.status}`} tone="warn" />
      ) : null}
      <Card>
        <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
          <View>
            <Text style={{ fontWeight: "700", color: colors.fg }}>{isOwner ? "You" : l.owner.displayName}</Text>
            <P muted>
              {l.owner.towerName}-{l.owner.flatNo}
            </P>
          </View>
          <TrustBadge trust={l.owner.trust} />
        </View>
        {!isOwner ? (
          <>
            <Button
              title="Ask a question"
              variant="secondary"
              icon="chatbubble-ellipses-outline"
              busy={ask.busy}
              onPress={() => void askQuestion()}
            />
            <ErrorText>{ask.error}</ErrorText>
            <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}>
              <Chip
                label={`Block ${l.owner.displayName}`}
                onPress={() => void confirmBlock(l.owner).then((ok) => ok && router.back())}
              />
              <Chip
                label={`Report ${l.owner.displayName}`}
                onPress={() => setReport({ type: "user", id: l.owner.id, name: l.owner.displayName })}
              />
              <Chip label="Report listing" onPress={() => setReport({ type: "listing", id: l.id, name: l.title })} />
            </View>
          </>
        ) : null}
      </Card>
      {l.description ? <P>{l.description}</P> : null}
      <Card>
        {l.depositPaise > 0 ? <KV k={l.isFree ? "Refundable deposit" : "Deposit"} v={formatMoney(l.depositPaise, l.country)} /> : null}
        {l.replacementValuePaise ? <KV k="Replacement value" v={formatMoney(l.replacementValuePaise, l.country)} /> : null}
        <KV k="Category" v={categoryLabel(l.category)} />
      </Card>
      {l.kind === "item" && (l.requiredPhotoSlots.length || l.checklistTemplate.length) ? (
        <Card>
          <H2>Checked at handover & return</H2>
          <P muted>Photos: {l.requiredPhotoSlots.map(slotTitle).join(", ")}</P>
          {l.checklistTemplate.map((c) => (
            <P key={c.id}>• {c.label}</P>
          ))}
        </Card>
      ) : null}

      {!isOwner && l.status === "active" ? (
        <Card>
          <H2>Request to book</H2>
          {l.isFree ? null : (
            <View style={{ flexDirection: "row", gap: 8 }}>
              {units.map((u) => (
                <Chip key={u} label={`${PRICING_LABEL[u]} · ${formatMoney(l[`${u}Paise` as const], l.country)}`} selected={unit === u} onPress={() => setUnit(u)} />
              ))}
            </View>
          )}
          <DateTimeField
            label="From"
            value={start}
            minimumDate={new Date()}
            timezone={l.timezone}
            onChange={(d) => {
              const len = end.getTime() - start.getTime();
              setStart(d);
              setEnd(new Date(d.getTime() + Math.max(len, HOUR)));
            }}
          />
          <DateTimeField label="Until" value={end} minimumDate={start} timezone={l.timezone} onChange={setEnd} />
          {busy.length ? (
            <View>
              <P muted>Already booked:</P>
              {busy.slice(0, 5).map((r) => (
                <P key={r.startsAt} muted>
                  • {formatDateTime(r.startsAt, l.timezone)} → {formatDateTime(r.endsAt, l.timezone)}
                </P>
              ))}
            </View>
          ) : null}
          {clash ? <ErrorText>Those times overlap an existing booking.</ErrorText> : null}
          {end <= start ? <ErrorText>End must be after start.</ErrorText> : null}
          {tooLong ? <ErrorText>{tooLong}</ErrorText> : null}
          {fee !== null ? <KV k={l.isFree ? "Fee" : "Estimated fee"} v={feeLabel(fee, l.country)} /> : null}
          {l.depositPaise > 0 ? <KV k={l.isFree ? "Refundable deposit" : "Deposit"} v={formatMoney(l.depositPaise, l.country)} /> : null}
          <P muted>
            {l.isFree
              ? l.depositPaise > 0
                ? loc("No rental fee. If your society uses paid deposits, you pay the refundable deposit after the lender accepts.", l.country)
                : "Nothing to pay. Once the lender accepts, just meet for the handover."
              : `You pay the lender directly ${l.country === "US" ? "through their payment app" : "by UPI"} after they accept. BorrowVault adds no fee.`}
          </P>
          <ErrorText>{action.error}</ErrorText>
          <Button title="Send request" onPress={request} busy={action.busy} disabled={!valid} />
        </Card>
      ) : null}
      <ReportModal target={report} onClose={() => setReport(null)} />
    </Screen>
  );
}
