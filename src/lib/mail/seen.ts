// Artists whose emails come from their own web address instead of the builder's
// (docs/INBOX.md). Their inbox address, and what fans see in its place. Replies
// still go to the inbox address, so theirs keeps its own mailbox as it is.
// Only add one once its web address is verified in Resend, or nothing sends.
const OWN: Record<string, string> = {
  "jadenwakefield@mail.jadenwakefield.com": "jaden@jadenwakefield.com",
};

export const seenAs = (address: string): string => (Object.hasOwn(OWN, address) ? OWN[address] : address);
