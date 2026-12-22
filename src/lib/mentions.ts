export type Person = { id: number; name: string; username: string };

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

function tokens(p: Person): string[] {
  return [...new Set([p.name, p.name.split(/\s+/)[0], p.username])].filter(Boolean);
}

/** The handle inserted when you tag someone, e.g. "@Mayra". */
export function handle(p: Person, everyone: Person[]): string {
  const first = p.name.split(/\s+/)[0];
  const clash = everyone.some((o) => o.id !== p.id && o.name.split(/\s+/)[0].toLowerCase() === first.toLowerCase());
  return "@" + (clash ? p.name : first);
}

export function findMentions(body: string, people: Person[]): number[] {
  return people
    .filter((p) => tokens(p).some((t) => new RegExp(`@${esc(t)}(?![\\w])`, "i").test(body)))
    .map((p) => p.id);
}

/** Split a comment into plain and @mention pieces for display. */
export function splitMentions(body: string, people: Person[]): { text: string; mention: boolean }[] {
  const all = people.flatMap(tokens).sort((a, b) => b.length - a.length).map(esc);
  if (!all.length) return [{ text: body, mention: false }];
  const re = new RegExp(`(@(?:${all.join("|")})(?![\\w]))`, "gi");
  return body
    .split(re)
    .map((text, i) => ({ text, mention: i % 2 === 1 }))
    .filter((part) => part.text !== "");
}
