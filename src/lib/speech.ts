// Turns a spoken sentence such as
//   "urgent call the plumber at 6 Anchor Road for Mayra tomorrow"
// into task fields. Deliberately simple: it only picks out things it is sure about.

export type Spoken = {
  title: string;
  urgent: boolean;
  assigneeId: number | null;
  propertyId: number | null;
  due: string | null;
  found: string[];
};

type Person = { id: number; name: string };
type Place = { id: number; name: string };

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const STREET = "road|rd|street|st|avenue|ave|boulevard|blvd|drive|dr|lane|ln|court|ct|place|pl|way|terrace";
const DAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
const pad = (n: number) => String(n).padStart(2, "0");

function addDays(d: string, n: number): string {
  const [y, m, day] = d.split("-").map(Number);
  const x = new Date(Date.UTC(y, m - 1, day + n));
  return `${x.getUTCFullYear()}-${pad(x.getUTCMonth() + 1)}-${pad(x.getUTCDate())}`;
}
function weekday(d: string): number {
  const [y, m, day] = d.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, day)).getUTCDay();
}

export function parseSpoken(text: string, people: Person[], places: Place[], today: string): Spoken {
  let rest = ` ${text.trim()} `;
  const found: string[] = [];
  const out: Spoken = { title: "", urgent: false, assigneeId: null, propertyId: null, due: null, found };
  const take = (re: RegExp) => {
    const m = re.exec(rest);
    if (m) rest = rest.slice(0, m.index) + " " + rest.slice(m.index + m[0].length);
    return m;
  };

  if (take(/\s(?:this is |it'?s |mark(?: it| this)?(?: as)? )?(?:very |really )?urgent(?:ly)?[,.!]?(?=\s)/i)) {
    out.urgent = true;
    found.push("urgent");
  }

  // Property: house number + first word of the street ("6 Anchor ...").
  for (const p of [...places].sort((a, b) => b.name.length - a.name.length)) {
    const m = /^(\d+)\s+(\S+)(?:\s+(\S+))?/.exec(p.name);
    if (!m) continue;
    const second = m[3] && !new RegExp(`^(?:${STREET})\\.?$`, "i").test(m[3]) ? `(?:\\s+${esc(m[3])})?` : "";
    const re = new RegExp(
      `\\s(?:(?:at|for|in|on|to)\\s+)?${m[1]}\\s+${esc(m[2])}${second}(?:\\s+(?:${STREET})\\b\\.?)?(?=[\\s,.!])`,
      "i",
    );
    if (take(re)) {
      out.propertyId = p.id;
      found.push(p.name);
      break;
    }
  }

  // Person: "for Mayra", "assign to Mayra", "Mayra should ...", or a name at the very end.
  for (const p of people) {
    const first = esc(p.name.split(/\s+/)[0]);
    const full = esc(p.name);
    const name = `(?:${full}|${first})`;
    const m =
      take(new RegExp(`\\s(?:and\\s+)?(?:assign(?:ed)?(?: (?:it|this))? to|give (?:it|this) to|for)\\s+${name}(?=[\\s,.!])`, "i")) ||
      take(new RegExp(`^\\s${name}\\s+(?:should|needs to|has to|must|please)\\s`, "i")) ||
      take(new RegExp(`\\s${name}[,.!]?\\s$`, "i"));
    if (m) {
      out.assigneeId = p.id;
      found.push(p.name.split(/\s+/)[0]);
      break;
    }
  }

  // Due date.
  const pre = "(?:(?:due|by|on|for)\\s+)?";
  if (take(new RegExp(`\\s${pre}(?:today|tonight)(?=[\\s,.!])`, "i"))) out.due = today;
  else if (take(new RegExp(`\\s${pre}tomorrow(?=[\\s,.!])`, "i"))) out.due = addDays(today, 1);
  else if (take(new RegExp(`\\s${pre}next week(?=[\\s,.!])`, "i"))) out.due = addDays(today, 7);
  else {
    const m = take(new RegExp(`\\s${pre}(?:(next|this)\\s+)?(${DAYS.join("|")})(?=[\\s,.!])`, "i"));
    if (m) {
      const target = DAYS.indexOf(m[2].toLowerCase());
      let ahead = (target - weekday(today) + 7) % 7;
      if (ahead === 0) ahead = 7;
      out.due = addDays(today, ahead);
    }
  }
  if (out.due) found.push("due date");

  const title = rest.replace(/\s+/g, " ").replace(/^[\s,.]+|[\s,.]+$/g, "");
  out.title = title ? title[0].toUpperCase() + title.slice(1) : text.trim();
  return out;
}
