"use client";

import Script from "next/script";
import { useEffect, useRef } from "react";

// Meta Pixel for the /unlock funnel. Events fired before Meta's script has
// loaded wait in window.__unlockQ and are sent once it's ready.
//   PageView every page · ViewContent on the listen page · Lead on opt-in
//   InitiateCheckout when checkout shows · Purchase on the tripwire
//   BumpPurchase, UpsellView, UpsellPurchase, UpsellDecline (custom)

type Fbq = (...args: unknown[]) => void;
declare global {
  interface Window {
    fbq?: Fbq;
    __unlockQ?: unknown[][];
  }
}

const STANDARD = new Set(["PageView", "ViewContent", "Lead", "InitiateCheckout", "Purchase"]);

export function track(event: string, params: Record<string, unknown> = {}, eventID?: string): void {
  const args = [STANDARD.has(event) ? "track" : "trackCustom", event, params, ...(eventID ? [{ eventID }] : [])];
  if (window.fbq) window.fbq(...args);
  else (window.__unlockQ ??= []).push(args);
}

export function Pixel({ id }: { id: string }) {
  if (!/^\d{5,20}$/.test(id)) return null;
  return (
    <Script id="unlock-meta-pixel" strategy="afterInteractive">
      {`!function(f,b,e,v,n,t,s){if(f.fbq)return;n=f.fbq=function(){n.callMethod?n.callMethod.apply(n,arguments):n.queue.push(arguments)};if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';n.queue=[];t=b.createElement(e);t.async=!0;t.src=v;s=b.getElementsByTagName(e)[0];s.parentNode.insertBefore(t,s)}(window,document,'script','https://connect.facebook.net/en_US/fbevents.js');fbq('init','${id}');fbq('track','PageView');(window.__unlockQ||[]).forEach(function(a){fbq.apply(null,a)});window.__unlockQ=[];`}
    </Script>
  );
}

// Fires one event when a page first shows.
export function TrackOnce({ event, params, eventID }: { event: string; params?: Record<string, unknown>; eventID?: string }) {
  const done = useRef(false);
  useEffect(() => {
    if (done.current) return;
    done.current = true;
    track(event, params, eventID);
  }, [event, params, eventID]);
  return null;
}
