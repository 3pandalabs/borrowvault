import type { HelpTopic } from "@/lib/help/match";

// What the panda helper can answer. Plain text we wrote; keep it true when a
// screen moves, a fee changes or a rule changes. Check with:
// node scripts/help-check.mjs

const BROWSE = { label: "Browse items", href: "/listings" };
const LISTNEW = { label: "List an item", href: "/listings/new" };
const BOOKINGS = { label: "My bookings", href: "/bookings" };
const MESSAGES = { label: "Messages", href: "/messages" };

export const TOPICS: HelpTopic[] = [
  {
    id: "start",
    q: "How does BorrowVault work?",
    a: "BorrowVault lets verified neighbours in your community borrow, lend and share things — a drill, a stroller, a ladder — and offer small gigs. Browse what people nearby have listed, request to borrow it, agree a time, and hand it over in person. Everything stays inside your own verified society.",
    keys: ["how borrowvault work", "get started", "begin", "how use", "overview"],
    links: [BROWSE],
  },
  {
    id: "list",
    q: "How do I list an item to lend?",
    a: "Open List an item, add a few photos, a short description and your price (or free), and post it. Your neighbours in the same society can then find it and ask to borrow it.",
    keys: ["list item", "lend", "lend item", "post item", "add item", "put up", "rent out", "list"],
    links: [LISTNEW],
  },
  {
    id: "borrow",
    q: "How do I borrow something?",
    a: "Browse items, open the one you want, pick your dates and send a request. The owner approves it, you agree a handover time, and you collect it in person.",
    keys: ["borrow", "request item", "rent", "book item", "reserve", "how borrow", "borrow something"],
    links: [BROWSE, BOOKINGS],
  },
  {
    id: "payment",
    q: "How do I pay the owner?",
    a: "BorrowVault never holds your money. You pay the owner directly — by UPI in India, or by Venmo, Zelle, Cash App or PayPal where those are used — and the owner confirms they received it. The app just shows the payment link and tracks the confirmation.",
    keys: ["pay", "how pay", "payment", "money", "upi", "venmo", "zelle", "cash app", "paypal"],
    links: [BOOKINGS],
  },
  {
    id: "deposit",
    q: "How does the deposit work?",
    a: "A deposit is set by your society. In declared mode no money moves and a deposit is only a recorded promise. In peer-to-peer mode you pay the deposit to the owner and they refund it when you return the item in good condition.",
    keys: ["deposit", "security deposit", "refundable deposit", "deposit back", "deposit refund", "hold money"],
    links: [BOOKINGS],
  },
  {
    id: "handover",
    q: "What are the handover photos for?",
    a: "At pickup and at return, each person takes photos of the item from their own account. That shared photo record protects both the owner and the borrower if there's ever a question about the item's condition.",
    keys: ["handover", "photo", "photos", "inspection", "pickup photo", "proof", "condition photo", "picture"],
  },
  {
    id: "return",
    q: "How do I return an item?",
    a: "Return it to the owner at the agreed time, take the return photos, and the owner marks it returned. In peer-to-peer deposit mode your deposit is refunded to you then.",
    keys: ["return", "return item", "give back", "hand back", "bring back", "end booking", "finish booking"],
    links: [BOOKINGS],
  },
  {
    id: "messages",
    q: "How do I message the owner?",
    a: "Open the item or your booking and use Messages to agree a time and place. Keep the conversation in BorrowVault so there's a record if anything needs sorting out.",
    keys: ["message", "messages", "chat", "contact owner", "talk owner", "reach owner", "ask owner", "contact lender"],
    links: [MESSAGES],
  },
  {
    id: "cancel",
    q: "Can I cancel a booking?",
    a: "Yes. Open the booking from My bookings and cancel it. If you've already paid a deposit, message the owner to arrange the refund.",
    keys: ["cancel booking", "cancel", "call off", "cancel request", "cancel rental", "stop booking"],
    links: [BOOKINGS],
  },
  {
    id: "gigs",
    q: "Can I offer a service or gig?",
    a: "Yes. As well as items you can offer small gigs — an hour of tutoring, help moving a sofa, a lift to the airport. List it the same way you'd list an item, with your price.",
    keys: ["gig", "gigs", "service", "offer service", "micro gig", "task", "odd job", "tutoring"],
    links: [LISTNEW],
  },
  {
    id: "safety",
    q: "Is it safe? Who are the other members?",
    a: "You only borrow from and lend to verified members of your own gated society. BorrowVault works inside one community at a time, so the people you deal with are your actual neighbours — not strangers from across the city.",
    keys: ["safe", "safety", "verified", "neighbour", "neighbor", "member", "trust", "stranger", "community", "scam"],
  },
  {
    id: "dispute",
    q: "Something went wrong — what do I do?",
    a: "First, message the other person — most things sort out quickly. If you can't agree, a neutral member of your society (never a party to the booking) can review the handover photos and help settle it.",
    keys: ["dispute", "problem", "went wrong", "something wrong", "damaged", "broken", "not returned", "disagree", "complaint", "arbiter", "resolve"],
    links: [MESSAGES],
  },
  {
    id: "society",
    q: "How do I join my society?",
    a: "You can only use BorrowVault once your gated society is set up and your membership is approved. If your community isn't on BorrowVault yet, you can register it, and if it is, ask your society admin to approve you.",
    keys: ["join society", "society", "register society", "my building", "gated", "join", "membership", "apartment complex"],
    links: [{ label: "Register a society", href: "/societies/register" }],
  },
  {
    id: "fees",
    q: "Does BorrowVault charge a fee?",
    a: "No platform payment fees right now — money goes straight between neighbours, and BorrowVault doesn't take a cut of it. You only pay the owner the price they set for the item or gig.",
    keys: ["fee", "fees", "charge", "commission", "cut", "free", "does it cost", "cost use", "subscription"],
  },
  {
    id: "login",
    q: "I can't sign in",
    a: "Use Forgot password and we'll email you a link to choose a new one. It works once and expires after a short while.",
    keys: ["password", "login", "log in", "sign in", "signin", "forgot", "reset password", "cant sign", "locked out"],
    links: [{ label: "Forgot password", href: "/forgot-password" }, { label: "Sign in", href: "/login" }],
  },
  {
    id: "delete",
    q: "How do I delete my account?",
    a: "Open Profile and choose Delete account, or use the Delete account page. It shows what happens to your listings and bookings before you confirm.",
    keys: ["delete account", "close account", "remove account", "delete data", "delete my account", "deactivate"],
    links: [{ label: "Delete account", href: "/delete-account" }, { label: "Profile", href: "/profile" }],
  },
  {
    id: "report",
    q: "How do I report a listing or a message?",
    a: "Open the listing or the conversation and use Report. Your society admin reviews reports, and a listing reported by enough people is hidden.",
    keys: ["report", "report listing", "report message", "flag", "inappropriate", "spam", "abuse", "report item"],
    links: [MESSAGES],
  },
];

/** Offered before anything is typed. */
export const STARTERS = ["start", "list", "borrow", "payment", "safety"];
