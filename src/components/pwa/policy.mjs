const week = 7 * 24 * 60 * 60 * 1000;
export function allowOffer(record, session, after, now) {
  if (!record) return true;
  if (record.session === session) return after && !record.after && record.first;
  return now - record.at >= week;
}
export function reserveOffer(after) {
  try {
    const key = "lunas:install-offer:v2";
    const record = JSON.parse(localStorage.getItem(key) || "null");
    const session = sessionStorage.getItem(key) || crypto.randomUUID();
    const now = Date.now();
    if (!allowOffer(record, session, after, now)) return false;
    sessionStorage.setItem(key, session);
    localStorage.setItem(
      key,
      JSON.stringify({ session, after, first: !record, at: now }),
    );
    return true;
  } catch {
    return false;
  }
}
