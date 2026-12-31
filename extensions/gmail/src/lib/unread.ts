export const unreadQuery = "is:unread";

export function unreadSearchUrl(email: string) {
  const url = new URL("https://mail.google.com/mail/");
  url.searchParams.set("authuser", email);
  url.hash = "search/" + encodeURIComponent(unreadQuery);
  return url.href;
}
