// Words shared by the page (what the fan reads) and the server (what's saved
// as their consent), so the saved wording is always what they saw.
// Single opt-in under the Spam Act 2003: the button press under this line is
// the yes, and every Kit email carries an unsubscribe link.
export function consentText(artist: string): string {
  return `By unlocking, you agree to get emails from ${artist}. You can unsubscribe any time.`;
}

export const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
