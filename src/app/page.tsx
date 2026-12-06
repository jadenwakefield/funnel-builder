import type { Metadata } from "next";
import { Editor } from "@/editor/Editor";

export const metadata: Metadata = { title: "Editor · Funnel Builder" };

export default function Home() {
  return <Editor />;
}
