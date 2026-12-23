// SUBSCRIPTION CHECK GOES HERE (not built yet; everyone gets in for now).
//
// Called with a good pass, before it is used and before any account is found,
// made or signed in. Return false and the artist sees "Funnels isn't part of
// your plan yet." Artist OS knows who pays, so the likely way is one more
// signed field in the pass, read in pass.ts and checked here.
//
// This only guards the way in from Artist OS. The email sign-in link and
// people already signed in would need their own check.
export async function mayUseBuilder(artistOsUserId: string): Promise<boolean> {
  void artistOsUserId;
  return true;
}
