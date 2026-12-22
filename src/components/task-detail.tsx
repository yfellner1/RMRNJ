"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { addComment, setChecklistDone, setDone, setUrgent } from "@/lib/actions";
import { uploadFile } from "@/lib/files";
import { Icon } from "./ui";

export function CompleteButton({ id, done }: { id: number; done: boolean }) {
  const [pending, start] = useTransition();
  return (
    <button
      type="button"
      disabled={pending}
      onClick={() => start(() => setDone(id, !done))}
      className={done ? "btn btn-sm" : "btn btn-sm border-green-700 bg-green-700 text-white hover:bg-green-800"}
    >
      {pending ? "Saving…" : done ? "Reopen this task" : (<><Icon name="check" size={18} /> Mark as done</>)}
    </button>
  );
}

export function UrgentToggle({ id, urgent }: { id: number; urgent: boolean }) {
  const [pending, start] = useTransition();
  return (
    <button
      type="button"
      disabled={pending}
      aria-pressed={urgent}
      onClick={() => start(() => setUrgent(id, !urgent))}
      className={`btn btn-sm ${urgent ? "border-red-600 bg-red-600 text-white hover:bg-red-700" : ""}`}
    >
      <Icon name="flag" size={16} /> {urgent ? "Urgent — tap to remove" : "Mark urgent"}
    </button>
  );
}

export function Uploader({ taskId }: { taskId: number }) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [errors, setErrors] = useState<string[]>([]);

  async function onChange(e: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? []);
    e.target.value = "";
    if (!files.length) return;
    const problems: string[] = [];
    for (const [i, file] of files.entries()) {
      setStatus(`Uploading ${i + 1} of ${files.length}…`);
      const problem = await uploadFile(taskId, file);
      if (problem) problems.push(problem);
    }
    setErrors(problems);
    setStatus(null);
    router.refresh();
  }

  return (
    <div>
      <input ref={input} type="file" multiple className="sr-only" tabIndex={-1} aria-label="Choose photos or files" onChange={onChange} />
      <button type="button" className="btn w-full" disabled={!!status} onClick={() => input.current?.click()}>
        <Icon name="clip" /> {status ?? "Add photo or file"}
      </button>
      {errors.map((m) => (
        <p key={m} role="alert" className="mt-3 rounded-xl bg-red-50 px-4 py-3 text-sm font-medium text-red-800">{m}</p>
      ))}
    </div>
  );
}

export function CommentBox({ taskId, handles }: { taskId: number; handles: { name: string; handle: string }[] }) {
  const [body, setBody] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const area = useRef<HTMLTextAreaElement>(null);

  const tag = (h: string) => {
    setBody((b) => (b && !/\s$/.test(b) ? b + " " : b) + h + " ");
    area.current?.focus();
  };
  const send = (e: React.FormEvent) => {
    e.preventDefault();
    if (!body.trim() || pending) return;
    setError(null);
    const fd = new FormData();
    fd.set("body", body);
    start(async () => {
      const r = await addComment(taskId, fd).catch(() => ({ error: "Could not send. Please try again." }));
      if (r?.error) setError(r.error);
      else setBody("");
    });
  };

  return (
    <form onSubmit={send} className="card p-4">
      <label htmlFor="comment" className="sr-only">Write a comment</label>
      <textarea
        id="comment" ref={area} rows={3} value={body} onChange={(e) => setBody(e.target.value)}
        className="input" placeholder="Write a comment…" maxLength={5000}
      />
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <span className="text-sm font-semibold text-slate-600">Tag:</span>
        {handles.map((h) => (
          <button key={h.handle} type="button" className="chip min-h-10 px-3 text-sm" onClick={() => tag(h.handle)}>
            {h.handle}
          </button>
        ))}
      </div>
      {error && <p role="alert" className="mt-3 rounded-xl bg-red-50 px-4 py-3 text-sm font-medium text-red-800">{error}</p>}
      <button type="submit" className="btn btn-primary mt-4 w-full" disabled={pending || !body.trim()}>
        {pending ? "Sending…" : "Send comment"}
      </button>
    </form>
  );
}

export function ChecklistRow({ id, text, done }: { id: number; text: string; done: boolean }) {
  const [checked, setChecked] = useState(done);
  const [pending, start] = useTransition();
  return (
    <label className={`flex min-h-12 flex-1 cursor-pointer items-center gap-3 py-2 pl-4 ${pending ? "opacity-60" : ""}`}>
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => {
          const next = e.target.checked;
          setChecked(next);
          start(() => setChecklistDone(id, next));
        }}
        className="h-6 w-6 shrink-0 accent-brand-700"
      />
      <span className={`min-w-0 flex-1 break-words ${checked ? "text-slate-400 line-through" : "text-slate-900"}`}>{text}</span>
    </label>
  );
}
