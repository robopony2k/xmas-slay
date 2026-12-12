/** LootLocker returns items:null for an empty ranked board, with total:0. */
export function leaderboardItems(result: unknown): unknown[] {
  if (result && typeof result === "object") {
    const data = result as { items?: unknown; pagination?: { total?: unknown } | null };
    if (Array.isArray(data.items)) return data.items;
    if (data.items === null && data.pagination?.total === 0) return [];
  }
  throw new Error("The leaderboard returned an invalid list.");
}
