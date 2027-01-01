import "server-only";
import { cookies } from "next/headers";
import { HIDE_COOKIE, MENU_COOKIE, MENU_DAYS, openMenu, sealMenu, type Menu } from "./menu";
import { passSecret } from "./pass";

// The cookies that make this look like part of Artist OS. They only change what's
// drawn: what someone can read is still decided by their sign-in.

const secret = () => passSecret(process.env.ARTIST_OS_SIGN_IN_SECRET);

// Artist OS's menu for whoever came in from there, or null.
export async function joined() {
  const jar = await cookies();
  const found = await openMenu(jar.get(MENU_COOKIE)?.value, secret());
  if (!found) return null;
  const hidden = jar.get(HIDE_COOKIE)?.value;
  return { ...found, menu: { ...found.menu, hidden: hidden ? hidden === "hidden" : found.menu.hidden } };
}

export async function keepMenu(menu: Menu, artistOsUserId: string) {
  const [jar, key] = [await cookies(), secret()];
  if (!key) return;
  const look = { sameSite: "lax", secure: menu.home.startsWith("https:"), path: "/", maxAge: MENU_DAYS * 86_400 } as const;
  jar.set(MENU_COOKIE, await sealMenu(menu, artistOsUserId, key), { ...look, httpOnly: true });
  jar.set(HIDE_COOKIE, menu.hidden ? "hidden" : "open", look); // the browser changes this one
}

// Signed out, or signed in some other way: the builder's own menu again.
export async function dropMenu() {
  (await cookies()).delete(MENU_COOKIE);
}
