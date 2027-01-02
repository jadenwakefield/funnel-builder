import { PageTabs } from "@/components/shell/page";

export const Tabs = ({ here }: { here: "room" | "people" | "settings" }) => (
  <PageTabs
    label="Side Stage"
    tabs={[
      { href: "/side-stage", label: "Room", current: here === "room" },
      { href: "/side-stage/people", label: "People", current: here === "people" },
      { href: "/side-stage/settings", label: "Settings", current: here === "settings" },
    ]}
  />
);
