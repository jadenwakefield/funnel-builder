import { Page, PageHeader } from "@/components/shell/page";
import { LoadingState } from "@/components/shell/states";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { myOffer } from "@/lib/unlocks/store";
import { OfferForm } from "./OfferForm";

export const metadata: Metadata = { title: "Download or offer" };

type Props = PageProps<"/offers/[id]">;

export default function OfferPage({ params, searchParams }: Props) {
  return (
    <Page>
      <Suspense fallback={<LoadingState label="Loading" />}>
        <Load params={params} searchParams={searchParams} />
      </Suspense>
    </Page>
  );
}

const back = { href: "/offers", label: "Downloads and offers" };

async function Load({ params, searchParams }: Pick<Props, "params" | "searchParams">) {
  const [{ id }, { kind }] = await Promise.all([params, searchParams]);
  const offer = id === "new" ? null : await myOffer(id);
  if (!offer && id !== "new") notFound();
  const start = kind === "physical" || kind === "service" ? kind : "digital";
  return (
    <>
      <PageHeader title={offer?.name ?? "Add something for your fans"} back={back} />
      <OfferForm key={offer?.id ?? "new"} offer={offer} start={start} />
    </>
  );
}
