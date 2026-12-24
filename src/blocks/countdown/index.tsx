import { Timer as Icon } from "lucide-react";
import { useEffect, useState } from "react";
import { useRuntime } from "@/runtime/context";
import { momentOf, toInput } from "@/lib/moment";
import type { BlockDef } from "../types";
import { num, str } from "../shared";

function endTime(blockId: string, p: Record<string, unknown>, live: boolean, now: number): number | null {
  if (p.mode === "evergreen") {
    const minutes = num(p.minutes, 15);
    if (!live) return now + minutes * 60_000;
    // "N minutes from this visitor's first visit": remember when they first saw it.
    const key = `fb:cd:${blockId}`;
    let start = Number(localStorage.getItem(key));
    if (!start) {
      start = now;
      localStorage.setItem(key, String(start));
    }
    return start + minutes * 60_000;
  }
  return momentOf(str(p.date), p.clock === "fan" ? "fan" : "same");
}

export const countdown: BlockDef = {
  type: "countdown",
  label: "Countdown",
  icon: Icon,
  group: "Action",
  styleDefaults: { align: "center" },
  defaults: () => ({ mode: "fixed", minutes: 15, date: "", clock: "same", atZero: "message", message: "Time's up.", step: "" }),
  fields: [
    {
      key: "mode",
      label: "Counts down to",
      kind: "select",
      options: [
        { value: "fixed", label: "A fixed date and time" },
        { value: "evergreen", label: "A set time after each visitor arrives" },
      ],
    },
    { key: "minutes", label: "Minutes", kind: "number", min: 1, max: 10080, showIf: (p) => p.mode === "evergreen" },
    { key: "date", label: "Ends at", kind: "datetime", showIf: (p) => p.mode === "fixed" },
    {
      key: "clock",
      label: "For fans in other countries",
      kind: "select",
      showIf: (p) => p.mode === "fixed",
      help: "Songs usually come out at midnight in each country. Sales and premieres happen at one moment.",
      options: [
        { value: "same", label: "Ends at the same moment" },
        { value: "fan", label: "Ends at that time on their clock" },
      ],
    },
    {
      key: "atZero",
      label: "At zero",
      kind: "select",
      options: [
        { value: "nothing", label: "Stay at 0:00" },
        { value: "message", label: "Show a message" },
        { value: "hide", label: "Hide the countdown" },
        { value: "step", label: "Go to a step" },
      ],
    },
    { key: "message", label: "Message", kind: "text", showIf: (p) => p.atZero === "message" },
    { key: "step", label: "Step", kind: "step", showIf: (p) => p.atZero === "step" },
  ],
  summary: (p) => (p.mode === "fixed" ? `Until ${toInput(str(p.date)).replace("T", " ") || "a date"}` : `${num(p.minutes, 15)} minutes`),
  Render: function CountdownRender({ block }) {
    const rt = useRuntime();
    const live = rt.mode === "live";
    const p = block.props;
    const [now, setNow] = useState<number | null>(null);
    useEffect(() => {
      setNow(Date.now()); // the clock starts on the client, not during server render
      const t = setInterval(() => setNow(Date.now()), 1000);
      return () => clearInterval(t);
    }, []);

    const end = now === null ? null : endTime(block.id, p, live, now);
    const left = end === null || now === null ? null : Math.max(0, end - now);
    const finished = live && left === 0;
    const { endCountdown, goToStep } = rt;

    useEffect(() => {
      if (!finished) return;
      endCountdown(block.id);
      if (p.atZero === "step" && str(p.step)) goToStep(str(p.step));
    }, [finished, block.id, p.atZero, p.step, endCountdown, goToStep]);

    if (finished && p.atZero === "hide") return null;
    if (finished && p.atZero === "message") return <p className="text-xl font-semibold">{str(p.message)}</p>;

    const total = Math.floor((left ?? 0) / 1000);
    const parts = [
      { label: "days", value: Math.floor(total / 86400) },
      { label: "hrs", value: Math.floor((total % 86400) / 3600) },
      { label: "min", value: Math.floor((total % 3600) / 60) },
      { label: "sec", value: total % 60 },
    ].filter((x, i) => i > 0 || x.value > 0);

    if (left === null && p.mode === "fixed" && now !== null) {
      if (live) return null; // nothing to count to, and that's not the fan's problem
      return <p className="text-sm text-[var(--fb-muted)]">Pick an end date in the settings.</p>;
    }
    return (
      <div className="inline-flex gap-2 tabular-nums" role="timer" aria-live="off">
        {parts.map((x) => (
          <div key={x.label} className="min-w-16 rounded-[var(--fb-radius)] bg-[var(--fb-surface)] px-3 py-2 text-center">
            <div className="text-3xl font-bold">{now === null ? "--" : String(x.value).padStart(2, "0")}</div>
            <div className="text-xs text-[var(--fb-muted)] uppercase">{x.label}</div>
          </div>
        ))}
      </div>
    );
  },
};
