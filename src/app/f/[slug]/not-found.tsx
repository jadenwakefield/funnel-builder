import { FanNotFound } from "@/fan/NotFound";
import { SITE_URL } from "@/lib/site";

// Online, every address the first artist's site doesn't have lands here too, so
// it points back to their homepage.
export default function FunnelNotFound() {
  return <FanNotFound home={SITE_URL || "/"} />;
}
