const key = (user: string) => "lunas:seen:" + user;
export function seen(user: string): number[] {
  try {
    return JSON.parse(localStorage.getItem(key(user)) || "[]");
  } catch {
    return [];
  }
}
export function mark(user: string, ids: number[]) {
  const before = seen(user);
  if (ids.every((id) => before.includes(id))) return;
  try {
    localStorage.setItem(
      key(user),
      JSON.stringify([...new Set([...ids, ...before])].slice(0, 300)),
    );
    window.dispatchEvent(new Event("lunas:read"));
  } catch {}
}
