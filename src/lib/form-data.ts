import "server-only";
import { listUsers } from "./auth";
import { listCategories, listProperties } from "./data";
import { today, addDays, nextBusinessDay, weekday, diffDays } from "./dates";

const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

/** Everything the task form needs: people, properties and due-date shortcuts. */
export async function taskFormData(keepPropertyId?: number | null) {
  const [users, props, categories] = await Promise.all([listUsers(), listProperties(true), listCategories()]);
  const t = today();
  const next = nextBusinessDay(t);
  let week = addDays(t, 7);
  if (weekday(week) === 6) week = addDays(week, 2);
  if (weekday(week) === 0) week = addDays(week, 1);
  return {
    people: users.map((u) => ({ id: u.id, name: u.name, color: u.color })),
    properties: props
      .filter((p) => !p.archived || p.id === keepPropertyId)
      .map((p) => ({ id: p.id, name: p.name, town: p.town })),
    categories: categories.map((c) => ({ id: c.id, name: c.name })),
    today: t,
    defaultDue: next,
    dueChoices: [
      { label: "Today", value: t },
      { label: diffDays(next, t) === 1 ? "Tomorrow" : DAYS[weekday(next)], value: next },
      { label: "Next week", value: week },
      { label: "No date", value: "" },
    ],
  };
}
