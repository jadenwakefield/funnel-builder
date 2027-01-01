// The standard shadcn class-name helper: clsx joins conditional classes,
// tailwind-merge resolves conflicting Tailwind classes (last one wins).
import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}
