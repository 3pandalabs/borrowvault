// Types mirror api/ROUTES.md (the final Phase 1 contract) exactly.

/** Per-axis rating reputation (yes answers out of all non-null ones); null until first rating. */
export type RatingAxes = {
  punctual: { yes: number; total: number };
  careful: { yes: number; total: number };
  asDescribed: { yes: number; total: number };
};

export type Trust = { score: number; completed: number; disputesLost: number; axes: RatingAxes | null };

export type User = {
  id: string;
  email: string;
  /** False until the signup address is confirmed; joining a society needs it. */
  emailVerified: boolean;
  displayName: string;
  phone: string;
  upiVpa: string | null;
  /** US payout rail the user chose, and their handle on it (IN users use upiVpa). */
  payRail: UsRail | null;
  payHandle: string | null;
  isPlatformAdmin: boolean;
  /** Chat push notifications on (default) or off (PATCH /me). App-only; web has no push. */
  chatPushEnabled: boolean;
  trust: Trust;
};

/** US no-custody payment rails (api lib/paymentRail.ts). IN pays over UPI. */
export type UsRail = "venmo" | "zelle" | "cashapp" | "paypal";
export type Rail = "upi" | UsRail;

/** How the borrower pays a party on a booking. `link` is null for Zelle (copy the handle). */
export type PaymentInstruction = {
  rail: Rail;
  link: string | null;
  text: string;
  handle: string;
  amountMinor: number;
};

export type AuthResponse = { accessToken: string; refreshToken: string; user: User };

export type MembershipStatus = "pending" | "approved" | "rejected" | "revoked";
export type Occupancy = "owner" | "tenant" | "family";

export type Membership = {
  id: string;
  societyId: string;
  societyName: string;
  societyTier: SocietyTier;
  /** Society's country + resolved IANA timezone; drives this membership's copy/dates. */
  country: Country;
  timezone: string;
  towerName: string;
  flatNo: string;
  role: "resident" | "society_admin";
  status: MembershipStatus;
  occupancy: Occupancy;
  createdAt: string;
};

export type Me = { user: User; memberships: Membership[] };

export type SocietyTier = "pilot" | "verified";

/** Region a society lives in; drives currency, payment rail, phone, copy (see api lib/region.ts). */
export type Country = "IN" | "US";

/** `full` = a pilot society at its member cap. */
export type SocietySearchResult = { id: string; name: string; city: string; country: Country; tier: SocietyTier; full: boolean };
export type Tower = { id: string; name: string };

export type AdminMembership = Membership & {
  user: { id: string; displayName: string; email: string; phone: string };
  proofKey: string | null;
};

/** A pending member-removal awaiting a co-admin's approval (api/ROUTES.md "Member removal"). */
export type RemovalRequest = {
  id: string;
  societyId: string;
  targetMembershipId: string;
  targetName: string;
  initiatorId: string;
  initiatorName: string;
  reason: string | null;
  status: "pending" | "approved" | "rejected" | "cancelled";
  createdAt: string;
};

/** POST /admin/memberships/:id/remove — removed immediately, or queued for co-admin approval. */
export type RemoveResult =
  | { removed: true; membership: Membership }
  | { removed: false; pending: true; removalRequest: RemovalRequest };

export type DepositMode = "declared" | "p2p";

export type Society = {
  id: string;
  name: string;
  city: string;
  centerLat: number;
  centerLng: number;
  radiusM: number;
  country: Country;
  /** IANA zone, already resolved to the country default when unset on the row. */
  timezone: string;
  settings: { depositMode: DepositMode };
  status: string;
  tier: SocietyTier;
  verifiedAt: string | null;
  /** Approved memberships, admins included. */
  memberCount: number;
  createdAt: string;
};

export type SocietyPatch = {
  centerLat?: number;
  centerLng?: number;
  radiusM?: number;
  settings?: { depositMode?: DepositMode };
};

export type InviteCode = { code: string; towerId: string; towerName: string; expiresAt: string; usedCount: number };

/** Founding-member card data (GET /societies/:id/founding). `isFounder` is cosmetic. */
export type Founding = {
  isFounder: boolean;
  tier: SocietyTier;
  community: string;
  memberCount: number;
  myListingCount: number;
  towerId: string | null;
  inviteCode: string | null;
};

export type PresignPurpose = "proof" | "listing_photo" | "listing_video" | "admin_doc";

// ---- Admin requests (becoming a society admin) ----

export type SocietyAdmin = {
  membershipId: string;
  user: { id: string; displayName: string; email: string; phone: string };
  /** null for admins created by direct POST /platform/societies. */
  towerName: string | null;
  flatNo: string | null;
  /** When they became admin. */
  since: string;
};

export type AdminRequestKind = "new_society" | "join_admin" | "nominate_admin";
export type AdminRequestStatus =
  | "nominated"
  | "pending"
  | "approved"
  | "rejected"
  | "withdrawn"
  | "declined"
  | "cancelled";

export type ProposedSociety = {
  name: string;
  country: Country;
  state: string;
  postalCode: string;
  city: string;
  address: string;
  centerLat: number;
  centerLng: number;
  radiusM: number;
  towerName: string;
  flatNo: string;
  occupancy: Occupancy;
};

export type AdminRequest = {
  id: string;
  kind: AdminRequestKind;
  status: AdminRequestStatus;
  requesterId: string;
  /** join_admin: always set. new_society: null until approved. */
  societyId: string | null;
  /** join_admin: the society's name. new_society: the proposed name. */
  societyName: string;
  /** new_society only, as submitted (approval overrides aren't reflected). */
  proposedSociety: ProposedSociety | null;
  committeeRole: string;
  statement: string | null;
  docs: {
    /** null only on a nomination the nominee hasn't accepted. */
    idProofKey: string | null;
    residenceProofKey: string | null;
    /** Legacy, read-only. */
    rwaRegistrationKey: string | null;
    authorizationKey: string | null;
  };
  /** nominate_admin only. */
  nominatedBy: { id: string; displayName: string } | null;
  nomineeAcceptedAt: string | null;
  autoApproveAt: string | null;
  reviewNote: string | null;
  reviewedAt: string | null;
  createdAt: string;
  updatedAt: string;
};

export type PlatformAdminRequest = AdminRequest & {
  requester: { id: string; displayName: string; email: string; phone: string };
  society: { id: string; name: string; city: string; tier: SocietyTier; memberCount: number } | null;
  /** new_society: the tier approval creates. Other kinds: null. */
  resultingTier: "pilot" | null;
  /** Presigned GETs (10 min) for the docs present. */
  docUrls: { idProof?: string; residenceProof?: string; rwaRegistration?: string; authorization?: string };
};

/** A society that looks like a duplicate of a proposed one (api lib/societyDuplicates.ts). */
export type SocietyMatch = {
  source: "society" | "pending_request";
  id: string;
  name: string;
  city: string | null;
  postalCode: string | null;
  /** Metres from the proposed centre, or null if unknown. */
  distanceM: number | null;
  reason: "name" | "location" | "name_and_location";
  /** source === "society" only. */
  societyId?: string;
  tier?: SocietyTier;
  memberCount?: number;
};

export type NewSocietyRequestInput = {
  kind: "new_society";
  societyName: string;
  /** Set to register anyway after being shown likely duplicates. */
  confirmDuplicate?: boolean;
  /** Cloudflare Turnstile token (ignored when the check is disabled). */
  turnstileToken?: string;
  country: Country;
  state: string;
  postalCode: string;
  city: string;
  address: string;
  centerLat: number;
  centerLng: number;
  radiusM: number;
  towerName: string;
  flatNo: string;
  occupancy: Occupancy;
  committeeRole: string;
  statement?: string;
  docs: { idProofKey: string; residenceProofKey: string };
};

export type JoinAdminRequestInput = {
  kind: "join_admin";
  societyId: string;
  committeeRole: string;
  statement?: string;
  /** Cloudflare Turnstile token (ignored when the check is disabled). */
  turnstileToken?: string;
  docs: { idProofKey: string };
};

export type AdminRequestInput = NewSocietyRequestInput | JoinAdminRequestInput;

export type ApproveAdminRequestInput = {
  note?: string;
  /** new_society only; ignored for join_admin. */
  centerLat?: number;
  centerLng?: number;
  radiusM?: number;
};

export type PartyInfo = {
  id: string;
  displayName: string;
  towerName: string;
  flatNo: string;
  trust: Trust;
};

// ---- Listings ----

export type ListingKind = "item" | "skill";
export type ListingStatus = "active" | "paused" | "archived" | "removed";
/** Statuses an owner can set with PATCH (an admin sets "removed"). */
export type OwnerListingStatus = "active" | "paused" | "archived";
export type ChecklistType = "bool" | "percent" | "choice" | "count" | "text";

/** `id` matches ^[a-z0-9_]{1,40}$; `choice` needs ≥2 options. */
export type ChecklistItem = {
  id: string;
  label: string;
  type: ChecklistType;
  options?: string[];
};

export type CategoryPreset = {
  key: string;
  label: string;
  kind: ListingKind;
  checklistTemplate: ChecklistItem[];
  requiredPhotoSlots: string[];
};

export type ListingInput = {
  societyId: string;
  kind: ListingKind;
  category: string;
  title: string;
  description: string;
  /** Lent for free: the server ignores prices and every booking costs 0. */
  isFree?: boolean;
  hourlyPaise?: number | null;
  dailyPaise?: number | null;
  weekendPaise?: number | null;
  depositPaise: number;
  replacementValuePaise?: number;
  checklistTemplate: ChecklistItem[];
  requiredPhotoSlots: string[];
  photoKeys: string[];
  /** Optional short demo clip (R2 key from an uploadFile("listing_video") upload). */
  videoKey?: string | null;
};

export type ListingPatch = Partial<Omit<ListingInput, "societyId">> & { status?: OwnerListingStatus };

export type ListingSummary = {
  id: string;
  societyId: string;
  /** Country of the listing's society; drives the currency its prices render in. */
  country: Country;
  /** Society's IANA timezone; booking start/end are picked and shown in it. */
  timezone: string;
  kind: ListingKind;
  category: string;
  title: string;
  isFree: boolean;
  hourlyPaise: number | null;
  dailyPaise: number | null;
  weekendPaise: number | null;
  depositPaise: number;
  status: ListingStatus;
  coverUrl: string | null;
  /** True when the listing has a demo clip (full listing exposes videoUrl). */
  hasVideo?: boolean;
  owner: PartyInfo;
};

export type Listing = ListingSummary & {
  description: string;
  replacementValuePaise: number | null;
  checklistTemplate: ChecklistItem[];
  requiredPhotoSlots: string[];
  photoKeys: string[];
  /** Presigned GETs (10 min), same order as photoKeys. */
  photoUrls: string[];
  videoKey: string | null;
  /** Presigned GET (10 min) for the demo clip, or null. */
  videoUrl: string | null;
  /** Set only when status is "removed" (only the owner sees a removed listing). */
  removal: { note: string; removedAt: string } | null;
  createdAt: string;
  updatedAt: string;
};

export type BusyRange = { startsAt: string; endsAt: string };

// ---- Wanted (requests board) ----

export type WantedStatus = "open" | "fulfilled" | "closed";

export type WantedRequester = {
  id: string;
  displayName: string;
  towerName: string | null;
  flatNo: string | null;
};

export type Wanted = {
  id: string;
  societyId: string;
  kind: ListingKind;
  category: string;
  title: string;
  description: string;
  neededFrom: string | null;
  neededUntil: string | null;
  status: WantedStatus;
  requester: WantedRequester;
  offerCount: number;
  /** True when the caller has already offered on this request. */
  iOffered: boolean;
  createdAt: string;
  updatedAt: string;
};

export type WantedOffer = {
  id: string;
  ownerId: string;
  displayName: string;
  listingId: string | null;
  message: string;
  createdAt: string;
};

/** The requester sees every offer; others see only their own. */
export type WantedDetail = Wanted & { offers: WantedOffer[] };

export type WantedInput = {
  societyId: string;
  kind: ListingKind;
  category: string;
  title: string;
  description?: string;
  neededFrom?: string;
  neededUntil?: string;
};

// ---- Rewards (points) ----

export type PointReason = "listing_created" | "lent" | "borrowed" | "five_star";

export type PointEvent = {
  reason: PointReason;
  points: number;
  societyId: string | null;
  refType: string | null;
  createdAt: string;
};

export type MyPoints = {
  total: number;
  breakdown: Record<PointReason, number>;
  recent: PointEvent[];
};

export type LeaderboardEntry = {
  rank: number;
  userId: string;
  displayName: string;
  towerName: string | null;
  flatNo: string | null;
  points: number;
  isMe: boolean;
};

export type Leaderboard = {
  entries: LeaderboardEntry[];
  me: { points: number; rank: number | null };
};

// ---- Bookings ----

export type BookingState =
  | "REQUESTED"
  | "ACCEPTED"
  | "DEPOSIT_HELD"
  | "HANDOVER_PENDING"
  | "ACTIVE"
  | "OVERDUE"
  | "RETURN_PENDING"
  | "COMPLETED"
  | "DISPUTED"
  | "RESOLVED"
  | "DECLINED"
  | "EXPIRED"
  | "CANCELLED";

export type PricingUnit = "hourly" | "daily" | "weekend";

export type NextAction =
  | "accept_or_decline"
  | "wait_lender"
  | "pay"
  | "confirm_payment"
  | "wait_payment"
  | "handover_inspect"
  | "handover_ack"
  | "wait_handover"
  | "return_inspect"
  | "review_return"
  | "wait_review"
  | "respond_dispute"
  | "accept_offer"
  | "wait_ruling"
  | "refund_deposit"
  | "confirm_refund"
  | "pay_award"
  | "confirm_award"
  | "rate";

export type Booking = {
  id: string;
  state: BookingState;
  /** Country of the booking's society; drives the currency all amounts render in. */
  country: Country;
  listing: { id: string; title: string; kind: ListingKind; category: string };
  lender: PartyInfo;
  borrower: PartyInfo;
  startsAt: string;
  endsAt: string;
  pricing: PricingUnit;
  feePaise: number;
  depositPaise: number;
  /** Snapshot taken at booking time; caps dispute claims. */
  replacementValuePaise: number | null;
  platformFeePaise: number;
  myRole: "lender" | "borrower" | "admin";
  nextAction: NextAction | null;
  deadlineAt: string | null;
};

export type DepositStatus = "none" | "pending" | "declared" | "held_by_lender" | "refund_claimed" | "refunded" | "released";
export type AwardStatus = "none" | "debt_recorded" | "settled_from_deposit" | "paid_claimed" | "paid";

export type Payment = {
  depositMode: DepositMode;
  feePaise: number;
  depositPaise: number;
  /** null when there is nothing to pay (free listing / no deposit). */
  feePayment: PaymentInstruction | null;
  depositPayment: PaymentInstruction | null;
  refundPayment: PaymentInstruction | null;
  awardPayment: PaymentInstruction | null;
  claimedAt: string | null;
  confirmedAt: string | null;
  utr: string | null;
  depositStatus: DepositStatus;
  refundDuePaise: number | null;
  refundClaimedAt: string | null;
  refundConfirmedAt: string | null;
  awardPaise: number | null;
  awardFromDepositPaise: number | null;
  awardStatus: AwardStatus;
  awardPayerId: string | null;
  awardPayeeId: string | null;
};

export type InspectionPhase = "handover" | "return";
export type MediaPhase = InspectionPhase | "dispute";
export type MediaMime = "image/jpeg" | "image/png" | "video/mp4" | "video/quicktime";
export type Geo = { lat: number; lng: number; accuracyM: number; capturedAt: string };

export type ChecklistAnswer = { ok?: boolean; value?: string | number; note?: string };

export type Media = {
  id: string;
  slot: string;
  url: string;
  mime: string;
  receivedAt: string;
  withinGeofence: boolean;
  noLocation: boolean;
  clockSkewFlag: boolean;
};

export type Inspection = {
  id: string;
  phase: InspectionPhase;
  party: "lender" | "borrower";
  checklistAnswers: Record<string, ChecklistAnswer>;
  withinGeofence: boolean;
  noLocation: boolean;
  submittedAt: string;
  media: Media[];
  ack: { result: "agreed" | "objected"; note: string | null; at: string; media: Media[] } | null;
};

export type DisputeCategory = "damage" | "missing_part" | "not_returned" | "not_as_described" | "late";
export type DisputeStatus = "open" | "awaiting_response" | "under_review" | "escalated" | "resolved" | "withdrawn";

export type Dispute = {
  id: string;
  /** A user id, or "system" for the auto-raised p2p refund dispute. */
  raisedBy: string;
  raisedBySystem: boolean;
  category: DisputeCategory;
  description: string;
  claimedPaise: number;
  responseText: string | null;
  offerPaise: number | null;
  status: DisputeStatus;
  awardPaise: number | null;
  rulingNote: string | null;
  resolvedAt: string | null;
  createdAt: string;
  escalatedAt: string | null;
  deadlineAt: string | null;
  /** Only in BookingDetail. */
  media?: Media[];
};

export type AdminDispute = Dispute & { booking: Booking };

export type BookingEvent = { fromState: BookingState | null; toState: BookingState; reason: string | null; at: string };

export type BookingDetail = Booking & {
  society: { id: string; name: string; country: Country; timezone: string; centerLat: number; centerLng: number; radiusM: number };
  checklistSnapshot: ChecklistItem[];
  photoSlotsSnapshot: string[];
  payment: Payment | null;
  inspections: Inspection[];
  dispute: Dispute | null;
  events: BookingEvent[];
  /** The lender↔borrower chat for this listing + borrower; null until a party opens it. */
  conversationId: string | null;
};

export type RatingInput = {
  stars: number;
  punctual?: boolean;
  careful?: boolean;
  asDescribed?: boolean;
  comment?: string;
};

export type Rating = {
  id: string;
  bookingId: string;
  rateeId: string;
  stars: number;
  punctual: boolean | null;
  careful: boolean | null;
  asDescribed: boolean | null;
  comment: string | null;
  createdAt: string;
};

// ---- Chat (lender ↔ borrower) ----

/** Immutable: there is no edit or delete. */
export type Message = { id: string; senderId: string; body: string; createdAt: string };

export type ConversationListing = { id: string; title: string; status: ListingStatus; coverUrl: string | null };

export type ConversationBooking = { id: string; state: BookingState; startsAt: string; endsAt: string };

export type Conversation = {
  id: string;
  societyId: string;
  listing: ConversationListing;
  owner: PartyInfo;
  borrower: PartyInfo;
  /** "admin" = read-only dispute access (canSend false, unreadCount 0). */
  myRole: "owner" | "borrower" | "admin";
  canSend: boolean;
  /** The caller has blocked the other participant (false for admins). */
  blockedByMe: boolean;
  unreadCount: number;
  /** Newest live booking of this listing by this borrower. */
  activeBookingId: string | null;
  /** Every booking of this listing by this borrower, newest first. */
  bookings: ConversationBooking[];
  createdAt: string;
  lastMessageAt: string | null;
};

export type ConversationSummary = {
  id: string;
  societyId: string;
  listing: ConversationListing;
  /** The other participant. */
  other: PartyInfo;
  myRole: "owner" | "borrower";
  /** body truncated to 140 chars (ends with "…" when cut). */
  lastMessage: Message | null;
  lastMessageAt: string | null;
  unreadCount: number;
  activeBookingId: string | null;
};

export type UnreadCounts = { total: number; byConversation: Record<string, number> };

/** Always oldest first. */
export type MessagePage = { messages: Message[]; hasMore: boolean };

export type MessageReportReceipt = { id: string; messageId: string; status: "open"; createdAt: string };

// ---- Account deletion (ROUTES.md "Account deletion") ----

export type DeletionBlockerKind = "live_booking" | "open_dispute" | "unpaid_award" | "refund_owed";
export type DeletionBlocker = { kind: DeletionBlockerKind; bookingId: string; listingTitle: string; state: BookingState };
export type DeletionCheck = { canDelete: boolean; blockers: DeletionBlocker[] };

// ---- Blocking and reporting (ROUTES.md "Users: blocking and reporting") ----

export type BlockedUser = { user: { id: string; displayName: string }; createdAt: string };

export type UserReportReason = "harassment" | "spam" | "scam" | "inappropriate" | "other";
export type ListingReportReason = "prohibited_item" | "misleading" | "offensive" | "scam" | "other";
export type ReportReceipt = { id: string; status: "open"; createdAt: string };
/** Filter for the admin report lists: `closed` = every non-open status. */
export type ReportFilter = "open" | "closed";

export type UserReport = {
  id: string;
  societyId: string;
  status: "open" | "reviewed" | "dismissed";
  reason: UserReportReason;
  details: string | null;
  reporter: PartyInfo;
  reported: PartyInfo;
  createdAt: string;
  reviewedAt: string | null;
  reviewNote: string | null;
};

export type ListingReport = {
  id: string;
  societyId: string;
  status: "open" | "dismissed" | "actioned";
  reason: ListingReportReason;
  details: string | null;
  reporter: PartyInfo;
  listing: { id: string; title: string; status: ListingStatus; coverUrl: string | null; owner: PartyInfo };
  createdAt: string;
  reviewedAt: string | null;
  reviewNote: string | null;
};

export type MessageReportStatus = "open" | "reviewed";

export type MessageReport = {
  id: string;
  status: MessageReportStatus;
  reason: string;
  createdAt: string;
  reviewedAt: string | null;
  reviewNote: string | null;
  reporter: { id: string; displayName: string };
  conversation: { id: string; listing: { id: string; title: string }; owner: PartyInfo; borrower: PartyInfo };
  /** The reported message. */
  message: Message;
  /** Up to 5 before and 5 after, plus the message itself, oldest first. */
  context: Message[];
};
