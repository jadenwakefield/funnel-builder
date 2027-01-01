"use client";

import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { copyText } from "@/lib/copy";

// For every copy button on the artist's side: says "Copied" for a moment, or
// what to do when the browser won't allow it.
export function useCopy(): [boolean, (words: string) => Promise<void>] {
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const copy = async (words: string) => {
    if (!(await copyText(words))) {
      toast.error("Your browser won't let us copy. Select it and copy it yourself.");
      return;
    }
    setCopied(true);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setCopied(false), 1800);
  };
  return [copied, copy];
}
