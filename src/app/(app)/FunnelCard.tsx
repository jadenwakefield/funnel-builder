"use client";

// One funnel on the home page: its real pages side by side, how it's doing, and
// what you can do with it. Pressing the picture opens it.

import { ChartNoAxesColumn, Check, Copy, CopyPlus, Ellipsis, ExternalLink, Mail } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTransition, type ReactNode } from "react";
import { useCopy } from "@/components/useCopy";
import { toast } from "sonner";
import { duplicateFunnel } from "@/app/actions/funnels";
import { Status } from "@/components/shell/page";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Pages } from "@/editor/Pages";
import type { Funnel } from "@/lib/types";

export function FunnelCard({ funnel, link, children }: { funnel: Funnel; link: string | null; children: ReactNode }) {
  const router = useRouter();
  const [copied, copyWords] = useCopy();
  const [pending, start] = useTransition();
  const edit = `/edit/${funnel.id}`;

  const copy = () => copyWords(link!);
  const duplicate = () =>
    start(async () => {
      const res = await duplicateFunnel(funnel.id).catch(() => ({ ok: false as const, error: "Couldn't copy it. Check your connection and try again." }));
      if (res.ok) router.push(`/edit/${res.id}`);
      else toast.error(res.error);
    });

  return (
    <li className="group relative flex flex-col overflow-hidden rounded-2xl bg-card ring-1 ring-foreground/[0.08] transition-shadow duration-300 focus-within:ring-foreground/25 hover:ring-foreground/20">
      <Pages funnel={funnel} className="h-60" />
      <div className="flex items-start gap-3 border-t px-5 pt-4 pb-4">
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-[0.9375rem] leading-6 font-semibold tracking-tight">
            <Link href={edit} className="outline-none after:absolute after:inset-0 after:rounded-2xl focus-visible:after:ring-2 focus-visible:after:ring-ring">
              {funnel.name}
            </Link>
          </h2>
          <div className="mt-1 flex min-h-5 flex-wrap items-center gap-x-4 gap-y-1">
            <Status tone={link ? "ok" : "quiet"}>{link ? "Live" : "Draft"}</Status>
            {children}
          </div>
        </div>
        <div className="relative z-10 flex shrink-0 items-center gap-1">
          {link && (
            <Button variant="outline" size="sm" onClick={copy} className="min-w-28">
              {copied ? <Check aria-hidden /> : <Copy aria-hidden />}
              <span aria-live="polite">{copied ? "Copied" : "Copy link"}</span>
            </Button>
          )}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon-sm" aria-label={`More for ${funnel.name}`} disabled={pending}>
                <Ellipsis aria-hidden />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-52">
              {link && (
                <DropdownMenuItem asChild>
                  <a href={`${link}?fresh`} target="_blank" rel="noopener">
                    <ExternalLink aria-hidden /> See it as a fan
                  </a>
                </DropdownMenuItem>
              )}
              <DropdownMenuItem asChild>
                <Link href={`/analytics?funnel=${funnel.id}`}>
                  <ChartNoAxesColumn aria-hidden /> Stats
                </Link>
              </DropdownMenuItem>
              <DropdownMenuItem asChild>
                <Link href={`${edit}/emails`}>
                  <Mail aria-hidden /> Follow-up emails
                </Link>
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem onSelect={duplicate}>
                <CopyPlus aria-hidden /> Duplicate
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
    </li>
  );
}
