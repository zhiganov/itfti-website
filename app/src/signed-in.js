// The DID of the account signed in on this device, so public pages can offer
// its owner a next step without loading the OAuth client. It is a hint only:
// the editor checks the real sign-in before any change.
const SIGNED_IN_KEY = 'itfti.signedInDid';

export function rememberSignedIn(did) {
  try {
    if (did) localStorage.setItem(SIGNED_IN_KEY, did);
    else localStorage.removeItem(SIGNED_IN_KEY);
  } catch { /* Storage can be unavailable; the hint is optional. */ }
}

export function signedInHint() {
  try { return localStorage.getItem(SIGNED_IN_KEY) || ''; } catch { return ''; }
}
