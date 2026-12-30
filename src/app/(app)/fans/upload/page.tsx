import { Page, PageHeader } from "@/components/shell/page";
import type { Metadata } from "next";
import { Upload } from "./Upload";

export const metadata: Metadata = { title: "Upload a list" };

export default function UploadPage() {
  return (
    <Page>
      <PageHeader title="Upload a list" back={{ href: "/fans", label: "Your fans" }} />
      <div className="max-w-2xl space-y-6">
        <Upload />
      </div>
    </Page>
  );
}
