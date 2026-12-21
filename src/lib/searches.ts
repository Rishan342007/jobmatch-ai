export type SavedSearch = { id: string; name: string; q: string; type: string; sort: string; radius: number; created: string };

const KEY = "jm_searches_v1";

export function loadSearches(): SavedSearch[] {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return [];
    const list = JSON.parse(raw);
    return Array.isArray(list) ? list.filter((s) => s && typeof s.id === "string") : [];
  } catch { return []; }
}

function persist(list: SavedSearch[]) { try { localStorage.setItem(KEY, JSON.stringify(list)); } catch {} }

export function addSearch(s: Omit<SavedSearch, "id" | "created">): SavedSearch[] {
  const list = loadSearches().filter((x) => !(x.q === s.q && x.type === s.type && x.sort === s.sort && x.radius === s.radius));
  const next = [{ ...s, id: `s${Date.now().toString(36)}`, created: new Date().toISOString() }, ...list].slice(0, 8);
  persist(next); return next;
}

export function removeSearch(id: string): SavedSearch[] {
  const next = loadSearches().filter((s) => s.id !== id); persist(next); return next;
}

export function autoName(s: { q: string; type: string; sort: string; radius: number }): string {
  const bits: string[] = [];
  if (s.q.trim()) bits.push(s.q.trim());
  if (s.type) bits.push(s.type);
  if (s.radius < 600) bits.push(`within ${s.radius} km`);
  if (s.sort === "pay") bits.push("best pay");
  if (s.sort === "days") bits.push("closing soon");
  return bits.length ? bits.join(" · ") : "All postings";
}

export function sameFilters(a: { q: string; type: string; sort: string; radius: number }, b: { q: string; type: string; sort: string; radius: number }) {
  return a.q === b.q && a.type === b.type && a.sort === b.sort && a.radius === b.radius;
}
