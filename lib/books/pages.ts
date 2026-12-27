/** "Pages 3, 7–9 and 12", for messages to readers. */
export function pageList(pages: number[], most = 6): string {
  const runs: [number, number][] = [];
  for (const page of [...pages].sort((a, b) => a - b)) {
    const run = runs.at(-1);
    if (run && page === run[1] + 1) run[1] = page;
    else runs.push([page, page]);
  }
  const names = runs.map(([from, to]) => (from === to ? `${from}` : to === from + 1 ? `${from}, ${to}` : `${from}–${to}`));
  if (names.length > most) return `${pages.length} pages`;
  const last = names.pop();
  return `${pages.length === 1 ? "Page" : "Pages"} ${names.length ? `${names.join(", ")} and ` : ""}${last}`;
}
