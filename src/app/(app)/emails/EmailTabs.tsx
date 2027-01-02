import { PageTabs } from "@/components/shell/page";

export const EmailTabs = ({ here }: { here: "written" | "sequences" }) => (
  <PageTabs
    label="Emails"
    tabs={[
      { href: "/emails", label: "Emails you write", current: here === "written" },
      { href: "/emails/sequences", label: "Email sequences", current: here === "sequences" },
    ]}
  />
);
