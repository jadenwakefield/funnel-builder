import { ShoppingBag as Icon } from "lucide-react";
import { useRuntime } from "@/runtime/context";
import type { BlockDef } from "../types";
import { imageOr, str, themedButton } from "../shared";

// Part 2 (Stripe): the user picks a product they sell instead of typing it in,
// and the button adds it to the funnel's checkout step.
export const offer: BlockDef = {
  type: "offer",
  label: "Offer card",
  icon: Icon,
  group: "Action",
  defaults: () => ({ name: "Tour shirt", price: "$35", description: "Heavyweight cotton. Printed in Australia.", image: "", buttonLabel: "Buy now", link: "" }),
  fields: [
    { key: "name", label: "Product name", kind: "text" },
    { key: "price", label: "Price", kind: "text", placeholder: "$35" },
    { key: "description", label: "Short description", kind: "textarea", rows: 3 },
    { key: "image", label: "Picture", kind: "image" },
    { key: "buttonLabel", label: "Button label", kind: "text" },
    { key: "link", label: "Button opens", kind: "url", placeholder: "https://...", help: "For now a link. With Stripe (part 2) it adds the product to checkout." },
  ],
  summary: (p) => `${str(p.name)} ${str(p.price)}`.trim(),
  Render: function OfferRender({ block }) {
    const rt = useRuntime();
    const p = block.props;
    const image = imageOr(p.image, "");
    const link = str(p.link);
    return (
      <div className="overflow-hidden rounded-[var(--fb-radius)] bg-[var(--fb-surface)] text-left @xl:flex">
        {image && (
          // eslint-disable-next-line @next/next/no-img-element -- product images come from any host
          <img src={image} alt={str(p.name)} loading="lazy" className="aspect-square w-full object-cover @xl:w-56" />
        )}
        <div className="flex flex-1 flex-col gap-2 p-5">
          <div className="flex items-baseline justify-between gap-3">
            <p className="text-lg font-bold">{str(p.name)}</p>
            <p className="text-lg font-semibold text-[var(--fb-accent)]">{str(p.price)}</p>
          </div>
          {str(p.description) && <p className="text-sm text-[var(--fb-muted)]">{str(p.description)}</p>}
          <button
            type="button"
            className={`${themedButton} mt-2 w-full`}
            onClick={() => {
              if (rt.mode !== "live") return;
              rt.click(block.id, [str(p.buttonLabel, "Buy now"), str(p.name)].filter(Boolean).join(": "));
              if (/^https?:\/\//.test(link)) window.open(link, "_blank", "noopener,noreferrer");
            }}
          >
            {str(p.buttonLabel, "Buy now")}
          </button>
        </div>
      </div>
    );
  },
};
