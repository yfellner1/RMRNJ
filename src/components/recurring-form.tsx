"use client";

import { saveRecurring } from "@/lib/actions";
import { ActionForm, SubmitButton } from "./forms";
import { TaskFields, type FormCategory, type FormPerson, type FormProperty } from "./task-form";

export function RecurringForm({
  people,
  properties,
  categories,
  rule,
}: {
  people: FormPerson[];
  properties: FormProperty[];
  categories: FormCategory[];
  rule?: {
    id: number; title: string; description: string; link_url: string | null;
    assignee_id: number | null; property_id: number | null; day_of_month: number; urgent: boolean;
    category_id: number | null; checklist: string;
  };
}) {
  return (
    <ActionForm action={saveRecurring.bind(null, rule?.id ?? null)} resetOnOk={false} className="space-y-7">
      <TaskFields
        people={people}
        properties={properties}
        categories={categories}
        checklist={rule?.checklist ?? ""}
        autoFocus={!rule}
        initial={{
          title: rule?.title ?? "", description: rule?.description ?? "", link_url: rule?.link_url ?? "",
          assignee_id: rule?.assignee_id ?? null, property_id: rule?.property_id ?? null, category_id: rule?.category_id ?? null, urgent: rule?.urgent ?? false,
        }}
      />
      <div>
        <label className="label" htmlFor="day_of_month">Due on which day of every month?</label>
        <select id="day_of_month" name="day_of_month" className="input" defaultValue={rule?.day_of_month ?? 1}>
          {Array.from({ length: 31 }, (_, i) => i + 1).map((d) => (
            <option key={d} value={d}>{d}</option>
          ))}
        </select>
        <p className="mt-2 text-sm text-slate-500">The task shows up on the list 5 days before it is due.</p>
      </div>
      <SubmitButton className="btn btn-primary w-full">{rule ? "Save changes" : "Add repeating task"}</SubmitButton>
    </ActionForm>
  );
}
