import { useSyncExternalStore } from "react";

const never = () => () => {};

// False on the server and while the page wakes up, then true. For things drawn
// in the browser only, such as pictures of pages with random ids in them.
export const useInBrowser = () => useSyncExternalStore(never, () => true, () => false);
