"use client";

import { useRouter } from "next/navigation";
import { RequireApproved } from "@/components/AppShell";
import { PageHeader } from "@/components/common";
import { WantedForm } from "@/components/WantedForm";
import { createWanted } from "@/lib/api";
import { useSession } from "@/lib/session";

export default function NewWantedPage() {
  return (
    <RequireApproved>
      <NewWanted />
    </RequireApproved>
  );
}

function NewWanted() {
  const router = useRouter();
  const { active } = useSession();
  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title="Post a request" subtitle={`Tell ${active!.societyName} what you're after. Neighbours who have it can offer.`} />
      <WantedForm
        submitLabel="Post request"
        onSubmit={async (v) => {
          const w = await createWanted({ ...v, societyId: active!.societyId });
          router.push(`/wanted/${w.id}`);
        }}
      />
    </div>
  );
}
