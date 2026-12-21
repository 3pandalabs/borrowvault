import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { Pressable, Switch, Text, View } from "react-native";
import { GreenCount, NominationBox } from "../../src/components/Nomination";
import { Button, Card, Chip, ErrorText, Field, H2, KV, P, Screen, TrustBadge } from "../../src/components/ui";
import { VerifyEmailBanner } from "../../src/components/VerifyEmailBanner";
import { useAction, useLoader } from "../../src/hooks/useAsync";
import { useAuth } from "../../src/hooks/useAuth";
import { useJoinRequests } from "../../src/hooks/useJoinRequests";
import { useNominations } from "../../src/hooks/useNominations";
import { joinRequestsHeadline } from "../../src/lib/joinRequests";
import { awaitingNominations, nominationHeadline } from "../../src/lib/nominations";
import { doUnblock } from "../../src/components/Safety";
import { listBlocks, listListings, listMyAdminRequests, updateListing, updateMe } from "../../src/lib/api";
import { formatDate } from "../../src/lib/format";
import { priceLine } from "../../src/lib/labels";
import { openWeb } from "../../src/lib/openWeb";
import { idProofExamples, loc } from "../../src/lib/terms";
import { colors } from "../../src/lib/theme";
import type { AdminRequest, ListingSummary, Membership, User, UsRail } from "../../src/lib/types";
import { DIAL_CODES, type DialCode, isValidVpa, normalisePhone, splitPhone } from "../../src/lib/validation";
import { adminRequestUrl, societyAdminsUrl } from "../../src/lib/web";

const US_RAIL_NAME: Record<UsRail, string> = { venmo: "Venmo", zelle: "Zelle", cashapp: "Cash App", paypal: "PayPal" };

export default function Profile() {
  const router = useRouter();
  const { user, memberships, approved, signOut, refresh } = useAuth();
  const save = useAction();

  const mine = useLoader(() => listListings({ ownerId: "me" }), [user?.id, approved.length]);
  const adminRequests = useLoader(listMyAdminRequests, [user?.id]);
  const nominationsCtx = useNominations();
  const setNominationsFrom = nominationsCtx.setFrom;
  // This screen already loads the list: keep the tab badge in step with it.
  useEffect(() => {
    if (adminRequests.data) setNominationsFrom(adminRequests.data);
  }, [adminRequests.data, setNominationsFrom]);
  const awaiting = adminRequests.data ? awaitingNominations(adminRequests.data) : nominationsCtx.awaiting;
  const joinRequests = useJoinRequests();

  async function setStatus(l: ListingSummary, status: "active" | "paused" | "archived") {
    await save.run(() => updateListing(l.id, { status }));
    void mine.reload();
  }

  if (!user) return null;

  return (
    <Screen onRefresh={() => void refresh()}>
      <VerifyEmailBanner />
      {awaiting.map((r) => (
        <NominationBox key={r.id} kicker="You've been nominated" title={nominationHeadline(r)}>
          <P>Accept by uploading your ID proof, or decline. Co-admins approve residents, issue invite codes and settle disputes.</P>
          <Button title="Review nomination" icon="shield-checkmark" onPress={() => router.push("/admin-requests")} />
        </NominationBox>
      ))}
      {joinRequests.total > 0 ? (
        <NominationBox kicker="Join requests" title={joinRequestsHeadline(joinRequests.total)}>
          <P>{loc("Check each resident's proof against their flat, then approve or decline.")}</P>
          <Button title="Review join requests" icon="people" onPress={() => router.push("/admin/join-requests")} />
        </NominationBox>
      ) : null}
      <Card>
        <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
          <H2>{user.displayName}</H2>
          <TrustBadge trust={user.trust} />
        </View>
        <P muted>{user.email}</P>
        <P muted>
          {user.trust.completed} {loc("completed in your society")}
          {user.trust.disputesLost ? ` · ${user.trust.disputesLost} disputes lost` : ""}
        </P>
      </Card>

      {/* Keyed on the saved values so a server refresh resets the form without an effect. */}
      <DetailsForm key={`${user.displayName}|${user.phone}|${user.upiVpa}`} user={user} memberships={memberships} />

      <NotificationsCard user={user} />

      <Card>
        <H2 right={<Button title="Join another" variant="ghost" onPress={() => router.push("/onboarding")} />}>{loc("My societies")}</H2>
        {memberships.map((m) => (
          <View key={m.id} style={{ paddingVertical: 6, gap: 2 }}>
            <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
              <Text style={{ fontWeight: "700", color: colors.fg, flex: 1 }}>{m.societyName}</Text>
              <Chip
                label={m.status}
                tone={m.status === "approved" ? "good" : m.status === "pending" ? "warn" : "bad"}
              />
            </View>
            <P muted>
              {m.towerName}-{m.flatNo} · {m.occupancy}
              {m.role === "society_admin" ? loc(" · Society admin") : ""}
              {m.societyTier === "pilot" ? loc(" · Pilot society") : ""} · since {formatDate(m.createdAt)}
            </P>
          </View>
        ))}
      </Card>

      <SocietyAdminCard
        memberships={approved}
        requests={adminRequests.data ?? []}
        awaiting={awaiting.length}
        onOpenRequests={() => router.push("/admin-requests")}
        onOpenJoinRequests={() => router.push("/admin/join-requests")}
      />

      <Card>
        <H2 right={<Button title="New" variant="ghost" icon="add" onPress={() => router.push("/listing/new")} />}>My listings</H2>
        {mine.data?.length === 0 ? <P muted>You haven&apos;t listed anything yet.</P> : null}
        {mine.data?.map((l) => (
          <View key={l.id} style={{ paddingVertical: 8, gap: 4, borderTopWidth: 1, borderColor: colors.border }}>
            <Pressable onPress={() => router.push(`/listing/${l.id}`)}>
              <Text style={{ fontWeight: "700", color: colors.fg }}>{l.title}</Text>
              <P muted>{priceLine(l)}</P>
            </Pressable>
            <View style={{ flexDirection: "row", gap: 8, alignItems: "center" }}>
              <KV k="Status" v={l.status} />
              {l.status === "active" ? <Chip label="Pause" onPress={() => void setStatus(l, "paused")} /> : null}
              {l.status === "paused" ? <Chip label="Resume" onPress={() => void setStatus(l, "active")} /> : null}
              {l.status === "active" || l.status === "paused" ? (
                <Chip label="Archive" onPress={() => void setStatus(l, "archived")} />
              ) : null}
              {l.status === "removed" ? <Chip label="Removed by an admin" tone="bad" onPress={() => router.push(`/listing/${l.id}`)} /> : null}
            </View>
          </View>
        ))}
        <ErrorText>{save.error}</ErrorText>
      </Card>

      <BlockedUsersCard userId={user.id} />

      <Button title="Sign out" variant="danger" onPress={() => void signOut()} />
      <Button title="Delete account" variant="ghost" icon="trash-outline" onPress={() => router.push("/delete-account")} />
      <Text style={{ textAlign: "center", color: colors.fgMuted, fontSize: 12 }}>BorrowVault | by 3PandaLabs</Text>
    </Screen>
  );
}

/**
 * Becoming a society admin needs documents the platform verifies, so the
 * request itself is made on the web; the app explains it and tracks status.
 */
function SocietyAdminCard({
  memberships,
  requests,
  awaiting,
  onOpenRequests,
  onOpenJoinRequests,
}: {
  memberships: Membership[];
  requests: AdminRequest[];
  /** Co-admin nominations waiting for this user's answer (green count). */
  awaiting: number;
  onOpenRequests: () => void;
  onOpenJoinRequests: () => void;
}) {
  const { country } = useAuth();
  const [error, setError] = useState<string | null>(null);
  const eligible = memberships.filter((m) => m.status === "approved" && m.role !== "society_admin");
  const isAdmin = memberships.some((m) => m.status === "approved" && m.role === "society_admin");
  if (eligible.length === 0 && requests.length === 0 && !isAdmin) return null;

  const pendingFor = (societyId: string) =>
    requests.some((r) => r.kind === "join_admin" && r.status === "pending" && r.societyId === societyId);

  async function apply(societyId: string) {
    setError(await openWeb(adminRequestUrl(societyId)));
  }

  return (
    <Card>
      <H2
        right={
          requests.length > 0 ? (
            <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
              <GreenCount n={awaiting} />
              <Button title="My admin requests" variant="ghost" onPress={onOpenRequests} />
            </View>
          ) : undefined
        }
      >
        {loc("Society admin")}
      </H2>
      {eligible.length > 0 ? (
        <>
          <P muted>
            {loc("Admins approve residents and settle disputes for their society. To become one, upload your own ID proof on the BorrowVault website")}
            {` (${idProofExamples(country)}). `}
            An admin can also nominate you. The BorrowVault team checks every admin.
          </P>
          {eligible.map((m) =>
            pendingFor(m.societyId) ? (
              <View key={m.id} style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                <Text style={{ color: colors.fg, flex: 1 }}>{m.societyName}</Text>
                <Chip label="Under review" tone="warn" onPress={onOpenRequests} />
              </View>
            ) : (
              <Button
                key={m.id}
                title={eligible.length > 1 ? `Become an admin of ${m.societyName}` : loc("Become a society admin")}
                icon="open-outline"
                variant="secondary"
                onPress={() => void apply(m.societyId)}
              />
            ),
          )}
          <ErrorText>{error}</ErrorText>
        </>
      ) : (
        <P muted>Track your admin requests and co-admin nominations.</P>
      )}
      {isAdmin ? (
        <Button title="Join requests" icon="people-outline" variant="secondary" onPress={onOpenJoinRequests} />
      ) : null}
      {memberships
        .filter((m) => m.status === "approved" && m.role === "society_admin")
        .map((m) => (
          <Button
            key={m.id}
            title={`Nominate a co-admin for ${m.societyName}`}
            icon="open-outline"
            variant="ghost"
            onPress={() => void openWeb(societyAdminsUrl(m.societyId)).then(setError)}
          />
        ))}
    </Card>
  );
}

/** PATCH /me {chatPushEnabled}: chat push on/off for all of this user's devices. */
function NotificationsCard({ user }: { user: User }) {
  const { setUser } = useAuth();
  const save = useAction();

  async function toggle(next: boolean) {
    await save.run(async () => {
      const res = await updateMe({ chatPushEnabled: next });
      setUser(res.user);
    });
  }

  return (
    <Card>
      <H2>Notifications</H2>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
        <View style={{ flex: 1 }}>
          <Text style={{ fontWeight: "700", color: colors.fg }}>Chat notifications</Text>
          <P muted>{loc("A notification when a neighbour messages you about a listing or booking.")}</P>
        </View>
        <Switch
          value={user.chatPushEnabled}
          onValueChange={(v) => void toggle(v)}
          disabled={save.busy}
          trackColor={{ true: colors.accent }}
          accessibilityLabel="Chat notifications"
        />
      </View>
      <ErrorText>{save.error}</ErrorText>
    </Card>
  );
}

function DetailsForm({ user, memberships }: { user: User; memberships: Membership[] }) {
  const { setUser } = useAuth();
  // Show payout fields only for the countries this person belongs to — an India-only
  // member never sees US rails, a US-only member never sees UPI.
  const hasIN = memberships.some((m) => m.country === "IN");
  const hasUS = memberships.some((m) => m.country === "US");
  const [displayName, setDisplayName] = useState(user.displayName);
  const phoneParts = splitPhone(user.phone);
  const [dial, setDial] = useState<DialCode>(phoneParts.dial);
  const [phone, setPhone] = useState(phoneParts.national);
  const [upiVpa, setUpiVpa] = useState(user.upiVpa ?? "");
  const [payRail, setPayRail] = useState<string>(user.payRail ?? "");
  const [payHandle, setPayHandle] = useState(user.payHandle ?? "");
  const [saved, setSaved] = useState(false);
  const save = useAction();

  const vpaError = hasIN && upiVpa.trim() && !isValidVpa(upiVpa) ? "Looks like name@bank, e.g. priya.s@okicici" : null;
  const phoneN = normalisePhone(phone, dial);
  const phoneError = phone && !phoneN ? "Enter a valid mobile number for the selected country" : null;
  const handle = payHandle.trim();
  const payError = hasUS ? (payRail && !handle ? "Enter your handle" : !payRail && handle ? "Pick an app for your handle" : null) : null;
  const dirty =
    displayName.trim() !== user.displayName ||
    (phoneN ?? phone) !== user.phone ||
    upiVpa.trim() !== (user.upiVpa ?? "") ||
    payRail !== (user.payRail ?? "") ||
    handle !== (user.payHandle ?? "");

  async function onSave() {
    setSaved(false);
    const ok = await save.run(async () => {
      const res = await updateMe({
        displayName: displayName.trim(),
        phone: phoneN ?? undefined,
        ...(hasIN ? { upiVpa: upiVpa.trim() || undefined } : {}),
        ...(hasUS ? { payRail: payRail ? (payRail as UsRail) : null, payHandle: payRail ? handle : null } : {}),
      });
      setUser(res.user);
    });
    if (ok) setSaved(true);
  }

  return (
    <Card>
      <H2>Your details</H2>
      <Field label="Name" value={displayName} onChangeText={setDisplayName} />
      <View style={{ flexDirection: "row", gap: 8, marginBottom: 8 }}>
        {DIAL_CODES.map((d) => (
          <Pressable
            key={d.code}
            onPress={() => setDial(d.code)}
            accessibilityRole="radio"
            accessibilityState={{ selected: dial === d.code }}
            style={{
              paddingVertical: 8,
              paddingHorizontal: 14,
              borderRadius: 999,
              borderWidth: 1,
              borderColor: dial === d.code ? colors.accent : colors.border,
              backgroundColor: dial === d.code ? colors.accentSoft : "transparent",
            }}
          >
            <Text style={{ color: dial === d.code ? colors.accent : colors.fg, fontWeight: "600" }}>{d.label}</Text>
          </Pressable>
        ))}
      </View>
      <Field label="Mobile" value={phone} onChangeText={setPhone} keyboardType="phone-pad" error={phoneError} />
      {!hasIN && !hasUS ? (
        <P muted style={{ marginTop: 4 }}>{loc("You'll set how you get paid once you join a society. The options match where it is.")}</P>
      ) : null}
      {hasIN ? (
        <Field
          label="UPI ID (VPA)"
          value={upiVpa}
          onChangeText={(t) => setUpiVpa(t.replace(/\s/g, ""))}
          autoCapitalize="none"
          placeholder="yourname@okhdfcbank"
          error={vpaError}
          hint="Borrowers pay you directly via UPI. BorrowVault never holds money. Required before you can lend."
        />
      ) : null}
      {hasUS ? (
        <>
          <P style={{ marginTop: 4, fontWeight: "600" }}>How you get paid</P>
          <P muted style={{ marginBottom: 6 }}>
            Pick the app you want to be paid in and your handle. Borrowers pay you directly; BorrowVault never holds money.
          </P>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
            {(["venmo", "zelle", "cashapp", "paypal"] as const).map((r) => (
              <Button
                key={r}
                title={US_RAIL_NAME[r]}
                variant={payRail === r ? "primary" : "secondary"}
                style={{ flexGrow: 1 }}
                onPress={() => setPayRail(payRail === r ? "" : r)}
              />
            ))}
          </View>
          {payRail ? (
            <Field
              label={`${US_RAIL_NAME[payRail as UsRail]} handle`}
              value={payHandle}
              onChangeText={(t) => setPayHandle(t.trim())}
              autoCapitalize="none"
              placeholder={payRail === "zelle" ? "email or phone" : payRail === "cashapp" ? "$cashtag" : "@handle"}
              error={payError}
            />
          ) : null}
        </>
      ) : null}
      <ErrorText>{save.error}</ErrorText>
      {saved && !dirty ? <P style={{ color: colors.accent }}>Saved ✓</P> : null}
      <Button title="Save" onPress={onSave} busy={save.busy} disabled={!dirty || !!vpaError || !!phoneError || !!payError || displayName.trim().length < 2} />
    </Card>
  );
}

/** People I blocked (GET /me/blocks), with Unblock. */
function BlockedUsersCard({ userId }: { userId: string }) {
  const blocks = useLoader(listBlocks, [userId]);
  const [busyId, setBusyId] = useState<string | null>(null);

  async function unblock(id: string) {
    setBusyId(id);
    if (await doUnblock(id)) await blocks.reload();
    setBusyId(null);
  }

  return (
    <Card>
      <H2>Blocked users</H2>
      {blocks.data?.length === 0 ? <P muted>{"You haven't blocked anyone."}</P> : null}
      {blocks.data?.map((b) => (
        <View key={b.user.id} style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
          <Text style={{ color: colors.fg, flex: 1 }}>{b.user.displayName}</Text>
          <Button title="Unblock" variant="secondary" busy={busyId === b.user.id} onPress={() => void unblock(b.user.id)} />
        </View>
      ))}
      <ErrorText>{blocks.error}</ErrorText>
    </Card>
  );
}
