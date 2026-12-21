import type { Metadata } from "next";
import { A, H3, LegalPage, Mail, PRIVACY_EMAIL, Section, SUPPORT_EMAIL, UL } from "@/components/legal";

export const metadata: Metadata = {
  title: "Privacy Policy",
  description: "What personal data BorrowVault collects, why, who can see it, and your rights in India and the United States.",
  alternates: { canonical: "/privacy" },
};

const TOC = [
  { id: "who-we-are", title: "Who we are" },
  { id: "what-we-collect", title: "What we collect" },
  { id: "what-we-dont", title: "What we don’t collect" },
  { id: "why", title: "Why we use it" },
  { id: "who-sees", title: "Who can see your data" },
  { id: "processors", title: "Service providers and where data is kept" },
  { id: "retention", title: "How long we keep it" },
  { id: "rights", title: "Your rights" },
  { id: "grievance", title: "Grievance Officer" },
  { id: "security", title: "Security" },
  { id: "children", title: "Children" },
  { id: "changes", title: "Changes to this policy" },
  { id: "contact", title: "Contact" },
];

export default function PrivacyPage() {
  return (
    <LegalPage
      title="Privacy Policy"
      toc={TOC}
      intro={
        <>
          <p>
            BorrowVault lets verified residents of an apartment society or community borrow, lend and offer skills to each other. It runs in India and in the United States. To do
            that safely we need some personal data about you. This policy explains what we collect, why, who can see
            it, how long we keep it, and what you can do about it.
          </p>
          {/* Not reviewed by a lawyer. One policy for both countries; US-only rights are in section 8. */}
          <p>
            This policy says “society” and “flat”. In the United States the app says “community” and “unit”, and the words
            mean the same here. For people in India, we wrote it to meet the Digital Personal Data Protection Act, 2023
            (the “DPDP Act”) and the Information Technology Act, 2000 and its rules. For people in the United States,
            see <a href="#us-rights" className="font-medium text-accent hover:underline">If you live in the United States</a>. When you create an account you consent to the processing
            described here. You can withdraw that consent at any time (see <a href="#rights" className="font-medium text-accent hover:underline">Your rights</a>).
          </p>
        </>
      }
    >
      <Section id="who-we-are" title="1. Who we are">
        <p>
          BorrowVault is run by 3PandaLabs LLC, a limited liability company registered in New Jersey, USA (“3PandaLabs”,
          “we”, “us”). For the DPDP Act, 3PandaLabs is the Data Fiduciary for the personal data described here.
        </p>
        <p>
          Society admins are residents of your society, not 3PandaLabs staff. They see some of your data so they can
          verify members and settle disputes (see <a href="#who-sees" className="font-medium text-accent hover:underline">Who can see your data</a>).
        </p>
      </Section>

      <Section id="what-we-collect" title="2. What we collect">
        <H3>Your account</H3>
        <UL>
          <li>Email address, display name and mobile number.</li>
          <li>Your password, stored only as a one-way hash. We can’t read it.</li>
          <li>How you get paid, if you add it: your UPI ID (VPA) in India, or your Venmo, Zelle, Cash App or PayPal handle in the United States. You need it to lend for a fee or a paid deposit, so borrowers can pay you.</li>
          <li>Your setting for chat push notifications.</li>
        </UL>

        <H3>Society membership</H3>
        <UL>
          <li>The society, tower and flat number you join, and whether you are an owner, tenant or family member.</li>
          <li>
            A proof-of-residence document, if you upload one (for example a rent agreement, maintenance bill or
            utility bill).
          </li>
          <li>The admin’s decision on your membership (approved, rejected or revoked) and any note they add.</li>
        </UL>

        <H3>If you apply to be a society admin</H3>
        <UL>
          <li>
            Your role in the society (for example “Resident” or “Secretary”), an optional statement, and a copy of your
            own ID proof. In India we ask for a masked Aadhaar (only the last 4 digits visible), PAN, passport or driving
            licence, never a full Aadhaar. In the United States we ask for a driver’s license, state ID or passport.
          </li>
          <li>
            If you register a new society: its name, city, address, a map location and radius (the society’s geofence),
            your tower and flat, and a proof that you live there (for example a maintenance bill, rent agreement,
            allotment letter or electricity bill).
          </li>
          <li>
            If a society admin nominates you as a co-admin: who nominated you, and when you accepted. You upload your
            own ID proof to accept.
          </li>
        </UL>

        <H3>Listings</H3>
        <UL>
          <li>Titles, descriptions, categories, photos, prices, deposit, replacement value and condition checklists.</li>
        </UL>

        <H3>Wanted requests and listing alerts</H3>
        <UL>
          <li>
            “Wanted” requests you post (title, description, category, dates) and offers you make on neighbours’
            requests. Approved members of the same society only can see them.
          </li>
          <li>Saved listing alerts (a category, kind or search word), so we can email you when a matching listing appears.</li>
        </UL>

        <H3>Bookings and payments</H3>
        <UL>
          <li>Who booked what, when, at what price, and every change of booking status with its time.</li>
          <li>
            Payment confirmations you and the other party record in the app: “I’ve paid”, “Received”, refunds and
            dispute awards, and a payment reference (such as a UPI UTR) if you choose to enter one.
          </li>
        </UL>

        <H3>Handover and return inspections</H3>
        <UL>
          <li>
            Photos and videos you take with your phone&rsquo;s camera on the BorrowVault booking page (in the Android
            app or a browser) at handover and return, and any photos you add to a dispute or objection. These can show your home, the item and, sometimes, people.
          </li>
          <li>
            For each capture: your device’s location (latitude, longitude and accuracy) if it has a fix, the time it
            was taken and received, whether it was inside your society’s geofence, and a fingerprint (hash) of the file
            so it can’t be swapped later.
          </li>
          <li>Your checklist answers and notes.</li>
        </UL>
        <p>
          BorrowVault reads your location only while a handover or return inspection is open on the booking page, and
          only if you allow it when Chrome (or your browser) asks. While it is open, it follows your position so each
          photo or video can be matched to a recent fix and we can confirm it was taken inside your society. When you
          leave that page, it stops. We never read your location in the background, and we only store it with the
          photos and videos you take. If you don&rsquo;t allow location, your photos are still accepted but marked
          &ldquo;no location&rdquo;. Camera access is also asked for by Chrome or your browser, and only when you tap
          to take a photo.
        </p>

        <H3>Disputes, ratings and trust</H3>
        <UL>
          <li>Dispute claims, descriptions, evidence, responses, offers, rulings and any award recorded as a debt.</li>
          <li>
            Ratings you give and receive (stars, “punctual”, “careful”, “as described” and comments), and the trust
            score we calculate from your bookings, ratings, no-shows and disputes lost.
          </li>
        </UL>

        <H3>Chat</H3>
        <UL>
          <li>
            Messages between a lender and a borrower about a listing, and when you last read them. Messages can’t be
            edited or deleted once sent, because they can be evidence in a dispute.
          </li>
          <li>Reports you make about a message, with your reason, and the admin’s review.</li>
        </UL>

        <H3>Blocks and reports</H3>
        <UL>
          <li>
            The people you block, and when. We use this to stop you messaging each other, starting new bookings with
            each other, and seeing each other’s listings. The person you block isn’t told.
          </li>
          <li>
            Reports you make about a person or a listing: the reason you pick, any details you write, and the admin’s
            decision. Admins don’t tell the person who reported them.
          </li>
        </UL>

        <H3>Your device and technical data</H3>
        <UL>
          <li>
            If you still use an older version of the mobile app: a push notification token for your device and its
            platform (iOS or Android), so we can notify you of new messages. The current Android app runs the
            BorrowVault website in Chrome and doesn&rsquo;t register one; new messages reach you by email instead.
          </li>
          <li>
            Sign-in tokens, stored in your browser’s local storage or on your device, so you stay signed in. We don’t
            use advertising or analytics cookies.
          </li>
          <li>
            Your IP address and basic request details, which our servers use to block abuse (rate limiting) and record
            in short-lived logs for security and debugging.
          </li>
          <li>
            <strong>Visit counts, in total only:</strong> we count visits to this site ourselves — the day, the section
            of the site, the kind of place the visit came from (for example Facebook, WhatsApp, or a site that links to
            us), the country and the type of device. We don’t store your IP address, your browser details or anything
            that identifies you, we set no cookies for it, and we keep no record of any one visitor.
          </li>
        </UL>
      </Section>

      <Section id="what-we-dont" title="3. What we don’t collect">
        <UL>
          <li>
            We don’t collect or store card numbers, bank account numbers, UPI PINs or payment app passwords. Payments
            happen in your own payment app, directly between you and the other resident. BorrowVault never holds, receives or processes your money.
          </li>
          <li>We don’t sell your personal data or share it for targeted advertising, and we don’t use it for advertising.</li>
          <li>We don’t ask for your full Aadhaar number, and we don’t use DigiLocker or any Aadhaar authentication.</li>
        </UL>
      </Section>

      <Section id="why" title="4. Why we use it">
        <p>We use your personal data only for these purposes:</p>
        <UL>
          <li>To create and secure your account, and to let you sign in and reset your password.</li>
          <li>To verify that you live in the society you join, and that society admins are who they say they are.</li>
          <li>To show your listings to neighbours, and to run bookings, reminders and deadlines.</li>
          <li>To show the lender’s payment details and build payment links to them, and to record the payment confirmations you make.</li>
          <li>To keep tamper-proof evidence of an item’s condition at handover and return.</li>
          <li>To handle disputes, record awards, and pause borrowing for people who owe an unpaid award.</li>
          <li>To calculate and show trust scores and ratings, so neighbours can decide whom to deal with.</li>
          <li>To deliver chat messages and notifications, and to act on reported messages.</li>
          <li>To send service emails (for example password resets and admin-request decisions).</li>
          <li>To prevent fraud and abuse, keep the service secure, and fix problems.</li>
          <li>To comply with the law, respond to lawful requests, and establish or defend legal claims.</li>
        </UL>
        <p>
          We rely on your consent for most of this. Where the DPDP Act allows processing without consent (for example
          to comply with a law or a court order), we rely on that instead. We don’t use your data for any unrelated
          purpose without asking you first.
        </p>
      </Section>

      <Section id="who-sees" title="5. Who can see your data">
        <H3>Approved members of your society</H3>
        <p>
          Your display name, tower, flat number and trust score appear on your listings, bookings and chats. Your
          listings (with photos and prices) are visible to approved members of the same society only. Nobody outside
          your society can see them.
        </p>
        <H3>The other party to a booking</H3>
        <p>
          They see the booking details, inspection photos and videos, checklist answers, dispute details, and the
          ratings you give them. A borrower sees the lender’s UPI ID or payment app handle when it is time to pay. The lender sees the borrower’s when a refund or award is owed.
        </p>
        <H3>Society admins</H3>
        <UL>
          <li>
            Your name, email, mobile number, tower, flat, occupancy and proof-of-residence document, so they can approve
            your membership.
          </li>
          <li>
            For a booking in dispute (or resolved after a dispute): the booking, its evidence, and the whole chat
            between the lender and borrower about that listing. Admins can’t read your chats at any other time.
          </li>
          <li>
            A reported message, with up to 5 messages before and after it for context. Admins who are a party, or who
            live in a party’s flat, are excluded from ruling and from seeing reports about that chat.
          </li>
          <li>
            Reports about a person or a listing in their society: who reported, who or what was reported, the reason
            and details. Platform admins see reports about people too. Admins can take a listing down.
          </li>
        </UL>
        <p>Society admins don’t see the documents you upload to apply to become an admin.</p>
        <H3>3PandaLabs platform admins</H3>
        <p>
          A small number of 3PandaLabs staff can review admin applications and their documents, rule on escalated
          disputes, and access data when needed to run, secure or support the service. In a pilot society (a newly
          registered society that we haven’t verified yet), only platform admins rule on disputes, so they see that
          booking’s evidence and chat.
        </p>
        <H3>Others</H3>
        <p>
          Our service providers (below), and authorities when the law requires it. If 3PandaLabs is ever merged or
          sold, your data may move to the new owner under this policy.
        </p>
      </Section>

      <Section id="processors" title="6. Service providers and where data is kept">
        <p>We use these companies to run BorrowVault. They process data on our instructions only.</p>
        <UL>
          <li>
            <strong>Cloudflare, Inc.</strong>: website hosting, DNS, network protection, and file storage (R2) for
            photos, videos and documents.
          </li>
          <li>
            <strong>Hetzner Online GmbH</strong>: the servers that run our API, database and background jobs, in a data
            centre in Germany. Our workflow engine (Temporal) is self-hosted on these same servers.
          </li>
          <li>
            <strong>Google LLC</strong>: sends our service emails (for example password resets and admin-request
            decisions) through Gmail, from 3pandalabs@gmail.com. Google handles the email address, subject and text of
            each email.
          </li>
          <li>
            <strong>Expo (650 Industries, Inc.)</strong>, <strong>Apple</strong> and <strong>Google</strong>: deliver
            push notifications to older versions of the mobile app. A notification contains the sender’s name, the listing title and the
            first 100 characters of the message.
          </li>
          <li>
            <strong>Functional Software, Inc. (Sentry)</strong>: receives crash reports from older versions of the mobile app so we can fix
            bugs. A report contains the error, the screen and device details (model, operating system, app version) and
            your account&rsquo;s internal ID. It does not contain your name, email, phone number, IP address or message
            text.
          </li>
        </UL>
        <p>
          This means your personal data is stored in the European Union (Germany) and processed there and in the United
          States, wherever you live. For people in India, the DPDP Act allows this unless the Government of India restricts transfers to a particular
          country. We will follow any such restriction.
        </p>
      </Section>

      {/* The 3-year rule below needs a purge job before the first data turns
          3 years old (November 2029). What it must delete and keep is listed in
          api/ROUTES.md "Data retention". */}
      <Section id="retention" title="7. How long we keep it">
        <p>We keep personal data only as long as we need it for the purposes above, or as the law requires.</p>
        <p>
          <strong>Our rule: we keep your personal data for 3 years after your last activity on BorrowVault, then delete
          it.</strong> Your last activity is the later of your last sign-in and the end of your last booking, dispute or
          admin request. Closing your account counts as your last activity. This covers your account details, society
          membership and proofs, admin application documents, listings, bookings, payment confirmations, inspection
          photos and videos, disputes, awards, ratings and chat messages. The 3 years give time for late disputes,
          unpaid awards and legal claims.
        </p>
        <p>Some things are kept for less time:</p>
        <UL>
          <li>Password reset links expire after 30 minutes and work once. Sign-in sessions expire after 30 days.</li>
          <li>Upload and viewing links for files expire within minutes. Society invite codes expire after 30 days.</li>
          <li>Push tokens are deleted when you sign out of the app, reset your password, or the device stops accepting notifications.</li>
          <li>
            Server logs: up to 30 days. Database backups: up to 30 days, on a rolling basis. So data we delete is gone
            from backups within 30 days.
          </li>
        </UL>
        <p>
          If a dispute is still open, an award is unpaid, or a law, court order or legal claim needs us to keep
          something, we keep only what is needed, only for that reason, and delete it when the reason ends. When a
          booking or chat also belongs to another resident who is still active, we remove your name and details from it
          instead of deleting their record.
        </p>
        <H3>Statistics we keep</H3>
        <p>
          We keep counts of activity, such as how many bookings were made and completed and how many listings were
          created, per society and per day. <strong>These counts contain no personal data.</strong> They hold no names,
          emails, phone numbers, user IDs, flats, messages or photos, and they can’t be traced back to you. We keep them
          for at least 5 years, and may keep them indefinitely, to understand how BorrowVault is used.
        </p>
      </Section>

      <Section id="rights" title="8. Your rights">
        <p>Wherever you live, you can ask us to do the things below. For people in India these are rights under the DPDP Act:</p>
        <UL>
          <li>
            <strong>Access</strong>: get a summary of the personal data we hold about you, what we do with it, and who
            we have shared it with.
          </li>
          <li>
            <strong>Correction and updating</strong>: fix inaccurate or incomplete data. You can change your name, phone
            and payment details yourself in your profile.
          </li>
          <li>
            <strong>Erasure</strong>: delete your account yourself, in the app (Profile → Delete account) or on the web
            at <A href="/delete-account">borrowvault.3pandalabs.com/delete-account</A>. You confirm with your password.
            You can also email us from the address on your account. We will delete your account and data, except what
            we must keep (see below).
          </li>
          <li>
            <strong>Withdraw consent</strong>: as easily as you gave it, by emailing us. Withdrawing consent means we
            close your account, because we can’t run bookings without your data. It doesn’t affect processing that
            happened before.
          </li>
          <li>
            <strong>Grievance redressal</strong>: complain to our Grievance Officer (below), and then, in India, to the Data Protection Board of India if you are not satisfied.
          </li>
          <li>
            <strong>Nominate</strong>: name someone who can exercise these rights for you if you die or become unable to
            do so. Email us with their name and contact details.
          </li>
        </UL>
        <p>
          <strong>What happens when you delete your account.</strong> You can delete it once you have no booking in
          progress, no open dispute, no unpaid award and no refund still owed. Then, straight away: your name becomes
          “Deleted user”; your email, mobile number, payment details and password are removed; your listings are taken down and
          their photos deleted; your “wanted” requests are closed and blanked, and your offers and saved listing alerts are deleted; your society memberships end and your proof of residence is deleted; any admin
          application is closed and its documents deleted; and you are signed out everywhere. Your email address can be
          used to sign up again as a new account.
        </p>
        <p>
          <strong>What we may keep after a deletion request.</strong> Chat messages, inspection evidence, booking
          history, disputes and awards also belong to the other resident’s record. We may keep them while a booking or
          dispute is open, while an award is unpaid, or as the law requires. We remove them once those reasons end, in
          line with the 3-year rule above. Until then they show you only as “Deleted user”. Inspection photos and videos
          can’t be changed or deleted early, because both sides rely on them as evidence. Anonymous activity counts (see
          “Statistics we keep”) are not affected.
        </p>
        <p>
          To use any right, email <Mail to={PRIVACY_EMAIL} /> from the email address on your account. We may ask you to
          confirm your identity. We don’t charge for this.
        </p>
        <div id="us-rights" className="scroll-mt-24">
          <H3>If you live in the United States</H3>
        </div>
        <p>
          Some states give residents privacy rights by law, such as the right to know what we hold, to get a copy, to
          correct it, to delete it, and to opt out of its sale or of targeted advertising. We offer access, correction
          and deletion to everyone in the United States, whatever the state, by the email address above. We don’t sell
          personal data or share it for targeted advertising, so there is nothing to opt out of. Precise location,
          which some states treat as sensitive, is used only to check where handover, return and dispute photos were
          taken. We won’t treat you differently for using these rights. If we say no to a request, you can reply asking
          us to look at it again, and you can complain to your state’s attorney general.
        </p>
      </Section>

      <Section id="grievance" title="9. Grievance Officer">
        <p>If you have a complaint about how we handle your personal data or about content on BorrowVault, contact:</p>
        <p className="rounded-2xl border border-line bg-bg-subtle p-4">
          Grievance Officer, 3PandaLabs
          <br />
          Email: <Mail to={PRIVACY_EMAIL} />
        </p>
        <p>
          We acknowledge complaints within 24 hours and aim to resolve them within 15 days. If you are not satisfied with our response, you can complain to the Data Protection Board of India or, in the United States, to your state’s attorney general.
        </p>
      </Section>

      <Section id="security" title="10. Security">
        <p>
          We protect your data with encryption in transit (HTTPS), hashed passwords, short-lived sign-in tokens, private
          file storage that is only reachable through links that expire in minutes, and access rules that keep each
          society’s data inside that society. No system is perfectly secure. If a personal data breach affects you, we
          will tell you, and the authorities where you live, as the law requires.
        </p>
      </Section>

      <Section id="children" title="11. Children">
        <p>
          BorrowVault is only for people aged 18 or over. We don’t knowingly collect data from children. If you think a
          child has signed up, email <Mail to={PRIVACY_EMAIL} /> and we will delete the account.
        </p>
      </Section>

      <Section id="changes" title="12. Changes to this policy">
        <p>
          We may update this policy as the service changes. We will change the “last updated” date above, and for
          significant changes we will tell you by email or in the app before they apply. If a change needs fresh consent,
          we will ask for it.
        </p>
      </Section>

      <Section id="contact" title="13. Contact">
        <p>
          Privacy questions and requests: <Mail to={PRIVACY_EMAIL} />. Anything else: <Mail to={SUPPORT_EMAIL} />.
        </p>
        <p>
          See also our <A href="/terms">Terms of Service</A>.
        </p>
      </Section>
    </LegalPage>
  );
}
