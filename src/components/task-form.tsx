"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { createTask, updateTask } from "@/lib/actions";
import { fileSize, uploadFile } from "@/lib/files";
import { parseSpoken, type Spoken } from "@/lib/speech";
import { Avatar, Icon } from "./ui";

export type FormPerson = { id: number; name: string; color: string };
export type FormProperty = { id: number; name: string; town: string | null };
export type FormTask = {
  id: number;
  title: string;
  description: string;
  link_url: string | null;
  assignee_id: number | null;
  property_id: number | null;
  category_id: number | null;
  due_date: string | null;
  urgent: boolean;
};

export type FormCategory = { id: number; name: string };

type Recognition = {
  lang: string; interimResults: boolean; continuous: boolean;
  start(): void; stop(): void;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
  onend: (() => void) | null;
  onerror: ((e: { error: string }) => void) | null;
};

/** Shared fields used by both the task form and the repeating-task form. */
export function TaskFields({
  people,
  properties,
  categories,
  initial,
  autoFocus,
  checklist,
  voice,
}: {
  people: FormPerson[];
  properties: FormProperty[];
  categories: FormCategory[];
  initial: {
    title: string; description: string; link_url: string; assignee_id: number | null;
    property_id: number | null; category_id: number | null; urgent: boolean;
  };
  autoFocus?: boolean;
  /** Show a "one step per line" checklist box (new tasks and repeating tasks). */
  checklist?: string;
  /** Enables the "Speak" button. `onDue` receives a spoken due date. */
  voice?: { today: string; onDue: (d: string) => void };
}) {
  const [title, setTitle] = useState(initial.title);
  const [assignee, setAssignee] = useState(initial.assignee_id);
  const [property, setProperty] = useState(initial.property_id ? String(initial.property_id) : "");
  const [urgent, setUrgent] = useState(initial.urgent);
  const [canSpeak, setCanSpeak] = useState(false);
  const [listening, setListening] = useState(false);
  const [heard, setHeard] = useState<string | null>(null);
  const rec = useRef<Recognition | null>(null);

  useEffect(() => {
    const w = window as unknown as Record<string, unknown>;
    setCanSpeak(!!voice && !!(w.SpeechRecognition || w.webkitSpeechRecognition));
    return () => rec.current?.stop();
  }, [voice]);

  function apply(s: Spoken) {
    setTitle(s.title);
    if (s.urgent) setUrgent(true);
    if (s.assigneeId) setAssignee(s.assigneeId);
    if (s.propertyId) setProperty(String(s.propertyId));
    if (s.due) voice?.onDue(s.due);
    setHeard(s.found.length ? `Filled in: ${s.found.join(", ")}. Please check below.` : "Got it. Please check below.");
  }

  function speak() {
    if (listening) return rec.current?.stop();
    const w = window as unknown as Record<string, new () => Recognition>;
    const r = new (w.SpeechRecognition || w.webkitSpeechRecognition)();
    rec.current = r;
    r.lang = "en-US";
    r.interimResults = true;
    r.continuous = false;
    let finalText = "";
    r.onresult = (e) => {
      let text = "";
      for (let i = 0; i < e.results.length; i++) text += e.results[i][0].transcript;
      finalText = text;
      setTitle(text);
    };
    r.onerror = (e) => {
      setHeard(
        e.error === "not-allowed" || e.error === "service-not-allowed"
          ? "The microphone is blocked. Allow it in your phone’s settings, or use the microphone on your keyboard."
          : "Didn’t catch that. Tap Speak and try again.",
      );
    };
    r.onend = () => {
      setListening(false);
      if (finalText.trim()) apply(parseSpoken(finalText, people, properties, voice!.today));
    };
    setHeard(null);
    setListening(true);
    try {
      r.start();
    } catch {
      setListening(false);
    }
  }

  return (
    <>
      <div>
        <label className="label" htmlFor="title">What needs to be done?</label>
        <input
          id="title" name="title" className="input" value={title} onChange={(e) => setTitle(e.target.value)}
          required maxLength={300} placeholder="e.g. Call the plumber about the leak" autoFocus={autoFocus} autoComplete="off"
        />
        {canSpeak && (
          <button
            type="button" onClick={speak} aria-pressed={listening}
            className={`btn mt-3 w-full ${listening ? "border-red-600 bg-red-600 text-white hover:bg-red-700" : ""}`}
          >
            <Icon name="mic" /> {listening ? "Listening… tap when done" : "Speak the task"}
          </button>
        )}
        {canSpeak && !heard && !listening && (
          <p className="mt-2 text-sm text-slate-500">
            Try: “Call the plumber at 6 Anchor Road for Mayra tomorrow, urgent.”
          </p>
        )}
        {heard && <p role="status" className="mt-2 rounded-xl bg-brand-50 px-4 py-3 text-sm font-medium text-brand-800">{heard}</p>}
      </div>

      <fieldset>
        <legend className="label">Who should do it?</legend>
        <div className="flex flex-wrap gap-2">
          {people.map((p) => (
            <label key={p.id} className="chip pick relative pl-2">
              <input type="radio" name="assignee_id" value={p.id} checked={assignee === p.id} onChange={() => setAssignee(p.id)} />
              <Avatar name={p.name} color={p.color} size={28} />
              {p.name}
            </label>
          ))}
        </div>
      </fieldset>

      <div>
        <label className="label" htmlFor="property_id">Property</label>
        <select
          id="property_id" name="property_id" className="input" value={property}
          onChange={(e) => setProperty(e.target.value)}
        >
          <option value="">No property</option>
          {properties.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}{p.town ? ` — ${p.town}` : ""}
            </option>
          ))}
          <option value="new">＋ Add a new property…</option>
        </select>
        {property === "new" && (
          <input
            name="new_property" className="input mt-3" placeholder="New property name or address"
            aria-label="New property name" required autoFocus maxLength={200}
          />
        )}
      </div>

      <div>
        <label className="label" htmlFor="category_id">Category</label>
        <select id="category_id" name="category_id" className="input" defaultValue={initial.category_id ?? ""}>
          <option value="">No category</option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>{c.name}</option>
          ))}
        </select>
      </div>

      <label className="card flex min-h-14 cursor-pointer items-center gap-3 px-4 has-checked:border-red-300 has-checked:bg-red-50">
        <input type="checkbox" name="urgent" checked={urgent} onChange={(e) => setUrgent(e.target.checked)} className="h-6 w-6 accent-red-600" />
        <span className="flex-1 font-semibold text-slate-900">Urgent</span>
        <Icon name="flag" className="text-red-600" />
      </label>

      <div>
        <label className="label" htmlFor="description">Details <span className="font-normal text-slate-500">(optional)</span></label>
        <textarea id="description" name="description" rows={4} className="input" defaultValue={initial.description} maxLength={10000} />
      </div>

      {checklist !== undefined && (
        <div>
          <label className="label" htmlFor="checklist">Checklist <span className="font-normal text-slate-500">(optional)</span></label>
          <textarea
            id="checklist" name="checklist" rows={3} className="input" defaultValue={checklist}
            placeholder={"One step per line, e.g.\nChange the locks\nTake photos"}
          />
        </div>
      )}

      <div>
        <label className="label" htmlFor="link_url">Link <span className="font-normal text-slate-500">(optional)</span></label>
        <input
          id="link_url" name="link_url" className="input" defaultValue={initial.link_url} inputMode="url"
          autoCapitalize="none" autoCorrect="off" spellCheck={false} placeholder="https://"
        />
      </div>
    </>
  );
}

export function TaskForm({
  people,
  properties,
  categories,
  meId,
  task,
  defaultPropertyId,
  dueChoices,
  defaultDue,
  today,
}: {
  people: FormPerson[];
  properties: FormProperty[];
  categories: FormCategory[];
  today: string;
  meId: number;
  task?: FormTask;
  defaultPropertyId?: number;
  dueChoices: { label: string; value: string }[];
  defaultDue: string;
}) {
  const router = useRouter();
  const [due, setDue] = useState(task ? (task.due_date ?? "") : defaultDue);
  const [files, setFiles] = useState<File[]>([]);
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const voice = useMemo(() => ({ today, onDue: setDue }), [today]);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (status) return;
    setError(null);
    setStatus("Saving…");
    try {
      const fd = new FormData(e.currentTarget);
      fd.delete("files");
      const res = task ? await updateTask(task.id, fd) : await createTask(fd);
      if (res.error || !res.id) {
        setError(res.error ?? "Something went wrong. Please try again.");
        setStatus(null);
        return;
      }
      const problems: string[] = [];
      for (const [i, file] of files.entries()) {
        setStatus(`Uploading file ${i + 1} of ${files.length}…`);
        const problem = await uploadFile(res.id, file);
        if (problem) problems.push(problem);
      }
      if (problems.length) window.alert(`The task was saved, but:\n\n${problems.join("\n")}`);
      router.replace(`/tasks/${res.id}`);
      router.refresh();
    } catch {
      setError("Could not save. Please check your internet connection and try again.");
      setStatus(null);
    }
  }

  return (
    <form onSubmit={onSubmit} className="space-y-7">
      <TaskFields
        people={people}
        properties={properties}
        categories={categories}
        autoFocus={!task}
        checklist={task ? undefined : ""}
        voice={task ? undefined : voice}
        initial={{
          category_id: task?.category_id ?? null,
          title: task?.title ?? "",
          description: task?.description ?? "",
          link_url: task?.link_url ?? "",
          assignee_id: task ? task.assignee_id : meId,
          property_id: task ? task.property_id : (defaultPropertyId ?? null),
          urgent: task?.urgent ?? false,
        }}
      />

      <div>
        <label className="label" htmlFor="due_date">Due date</label>
        <div className="mb-3 flex flex-wrap gap-2">
          {dueChoices.map((c) => (
            <button
              key={c.label} type="button" onClick={() => setDue(c.value)}
              aria-pressed={due === c.value}
              className={`chip ${due === c.value ? "chip-on" : ""}`}
            >
              {c.label}
            </button>
          ))}
        </div>
        <input
          id="due_date" name="due_date" type="date" className="input" value={due}
          onChange={(e) => setDue(e.target.value)}
        />
      </div>

      {!task && (
        <>
          <div>
            <label className="label" htmlFor="reminder">Reminder</label>
            <select id="reminder" name="reminder" className="input" defaultValue="none">
              <option value="none">No reminder</option>
              <option value="morning">9 AM on the due date</option>
              <option value="daybefore">9 AM the day before</option>
            </select>
            <p className="mt-2 text-sm text-slate-500">You can add more reminders after saving.</p>
          </div>

          <div>
            <span className="label">Photos or files <span className="font-normal text-slate-500">(optional)</span></span>
            <input
              ref={fileInput} type="file" name="files" multiple className="sr-only" tabIndex={-1}
              aria-label="Choose photos or files"
              onChange={(e) => {
                setFiles((f) => [...f, ...Array.from(e.target.files ?? [])]);
                e.target.value = "";
              }}
            />
            {files.length > 0 && (
              <ul className="card mb-3 divide-y divide-slate-100">
                {files.map((f, i) => (
                  <li key={i} className="flex items-center gap-3 py-2 pr-2 pl-4">
                    <Icon name="clip" size={18} className="shrink-0 text-slate-400" />
                    <span className="min-w-0 flex-1 truncate">{f.name}</span>
                    <span className="shrink-0 text-sm text-slate-500">{fileSize(f.size)}</span>
                    <button
                      type="button" aria-label={`Remove ${f.name}`} className="btn btn-sm border-0 px-2"
                      onClick={() => setFiles((all) => all.filter((_, j) => j !== i))}
                    >
                      <Icon name="x" size={18} />
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <button type="button" className="btn w-full" onClick={() => fileInput.current?.click()}>
              <Icon name="clip" /> Add photo or file
            </button>
          </div>
        </>
      )}

      {error && (
        <p role="alert" className="rounded-xl bg-red-50 px-4 py-3 text-sm font-medium text-red-800">{error}</p>
      )}
      <button type="submit" className="btn btn-primary w-full" disabled={!!status}>
        {status ?? (task ? "Save changes" : "Add task")}
      </button>
    </form>
  );
}
