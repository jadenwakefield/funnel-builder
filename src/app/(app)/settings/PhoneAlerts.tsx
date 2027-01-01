"use client";

import { useRouter } from "next/navigation";
import { useActionState, useEffect, useMemo } from "react";
import { encode } from "uqr";
import { startPhone, stopPhone, testPhone, type PhoneState } from "./alerts";

const main = "rounded-md bg-foreground px-4 py-2 text-sm font-semibold text-background hover:bg-foreground/90 disabled:cursor-wait disabled:opacity-60";

function Problem({ text }: { text?: string }) {
  return text ? (
    <p role="alert" className="mt-3 text-sm text-destructive">
      {text}
    </p>
  ) : null;
}

export function ConnectPhone() {
  const [state, action, pending] = useActionState<PhoneState>(startPhone, {});
  const router = useRouter();
  const link = state.link;

  // They press Start in Telegram, not here: keep looking until the phone shows
  // up. The page then swaps this for the connected view. The code lasts 15 minutes.
  useEffect(() => {
    if (!link) return;
    const until = Date.now() + 15 * 60_000;
    const timer = setInterval(() => {
      if (Date.now() > until) clearInterval(timer);
      else if (document.visibilityState === "visible") router.refresh();
    }, 3000);
    return () => clearInterval(timer);
  }, [link, router]);

  const qr = useMemo(() => {
    if (!link) return null;
    const { data, size } = encode(link, { ecc: "M", border: 4 });
    return { size, path: data.flatMap((row, y) => row.flatMap((on, x) => (on ? [`M${x} ${y}h1v1h-1z`] : []))).join("") };
  }, [link]);

  if (link && qr) {
    return (
      <div className="mt-4 flex flex-col gap-4 sm:flex-row sm:items-center">
        <svg viewBox={`0 0 ${qr.size} ${qr.size}`} role="img" aria-label="QR code that opens Telegram" className="hidden size-40 shrink-0 rounded-md border bg-white sm:block" shapeRendering="crispEdges">
          <path d={qr.path} fill="#000" />
        </svg>
        <div>
          <ol className="list-decimal space-y-1 pl-5 text-sm text-foreground/85">
            <li className="hidden sm:list-item">Scan this with your phone&apos;s camera, or open Telegram on this device.</li>
            <li className="sm:hidden">Open Telegram with the button below.</li>
            <li>
              Press <strong>Start</strong> in the chat that opens.
            </li>
          </ol>
          <a href={link} target="_blank" rel="noopener noreferrer" className={`mt-3 inline-block ${main}`}>
            Open Telegram
          </a>
          <p role="status" className="mt-3 text-xs text-muted-foreground">
            Waiting for you to press Start. This page updates by itself. The link works once, for 15 minutes.
          </p>
        </div>
      </div>
    );
  }
  return (
    <form action={action} className="mt-4">
      <button type="submit" disabled={pending} className={main}>
        {pending ? "Getting your link…" : "Connect Telegram"}
      </button>
      <Problem text={state.error} />
    </form>
  );
}

export function ConnectedPhone() {
  const [test, sendTest, testing] = useActionState<PhoneState>(testPhone, {});
  const [stop, disconnect, stopping] = useActionState<PhoneState>(stopPhone, {});
  return (
    <>
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <form action={sendTest}>
          <button type="submit" disabled={testing} className="rounded-md border border-input px-3 py-2 text-sm font-medium hover:bg-foreground/[0.045] disabled:opacity-60">
            {testing ? "Sending…" : "Send a test"}
          </button>
        </form>
        <form action={disconnect}>
          <button type="submit" disabled={stopping} className="rounded-md px-3 py-2 text-sm text-destructive hover:bg-destructive/10 disabled:opacity-60">
            {stopping ? "Disconnecting…" : "Disconnect"}
          </button>
        </form>
      </div>
      {test.ok && !testing && (
        <p role="status" className="mt-3 text-sm text-ok">
          {test.ok}
        </p>
      )}
      <Problem text={test.error ?? stop.error} />
    </>
  );
}
