export const hidePublicSignIn = process.env.NEXT_PUBLIC_HIDE_SIGN_IN === "true";

export function customerEntryHref(signedIn: boolean, service?: string) {
  if (hidePublicSignIn && !signedIn) {
    return service ? `/contact?service=${encodeURIComponent(service)}` : "/contact";
  }
  const dashboard = service
    ? `/dashboard?service=${encodeURIComponent(service)}`
    : "/dashboard";
  return signedIn ? dashboard : `/login?next=${encodeURIComponent(dashboard)}`;
}
