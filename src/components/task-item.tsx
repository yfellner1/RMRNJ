"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { setDone } from "@/lib/actions";
import { Avatar, Icon } from "./ui";

export type TaskItemData = {
  id: number;
  title: string;
  done: boolean;
  urgent: boolean;
  dueLabel: string | null;
  overdue: boolean;
  property: string | null;
  assignee: string | null;
  assigneeColor: string | null;
  comments: number;
  attachments: number;
  repeats: boolean;
  category: string | null;
  categoryColor: string | null;
  checkDone: number;
  checkTotal: number;
  doneNote?: string;
};

export function TaskItem({ task, showAssignee }: { task: TaskItemData; showAssignee: boolean }) {
  const [done, setLocal] = useState(task.done);
  const [pending, start] = useTransition();
  const toggle = () => {
    const next = !done;
    setLocal(next);
    start(() => setDone(task.id, next));
  };
  return (
    <li className={`flex items-stretch ${pending ? "opacity-60" : ""}`}>
      <button
        type="button"
        onClick={toggle}
        aria-pressed={done}
        aria-label={done ? `Mark “${task.title}” as not done` : `Mark “${task.title}” as done`}
        className="flex w-16 shrink-0 cursor-pointer items-start justify-center pt-3.5"
      >
        <span
          className={`flex h-9 w-9 items-center justify-center rounded-full border-2 transition ${
            done ? "border-brand-700 bg-brand-700 text-white" : "border-slate-400 bg-white text-transparent hover:border-brand-700"
          }`}
        >
          <Icon name="check" size={20} />
        </span>
      </button>
      <Link href={`/tasks/${task.id}`} className="flex min-w-0 flex-1 items-center gap-3 py-3.5 pr-3">
        <span className="min-w-0 flex-1">
          <span className={`block font-semibold break-words ${done ? "text-slate-400 line-through" : "text-slate-900"}`}>
            {task.title}
          </span>
          <span className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-sm text-slate-600">
            {task.urgent && !done && (
              <span className="inline-flex items-center gap-1 rounded-md bg-red-600 px-2 py-0.5 text-xs font-bold tracking-wide text-white">
                <Icon name="flag" size={12} /> URGENT
              </span>
            )}
            {task.doneNote && <span>{task.doneNote}</span>}
            {!task.doneNote && task.dueLabel && (
              <span className={task.overdue ? "font-semibold text-red-700" : ""}>
                {task.overdue ? `Was due ${task.dueLabel}` : task.dueLabel}
              </span>
            )}
            {task.property && (
              <span className="inline-flex max-w-full items-center gap-1">
                <Icon name="home" size={14} className="shrink-0 text-slate-400" />
                <span className="truncate">{task.property}</span>
              </span>
            )}
            {task.category && (
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full" style={{ background: task.categoryColor ?? "#94a3b8" }} />
                {task.category}
              </span>
            )}
            {showAssignee && (
              <span className="inline-flex items-center gap-1.5">
                <Avatar name={task.assignee} color={task.assigneeColor} size={20} />
                {task.assignee ?? "No one yet"}
              </span>
            )}
            {task.repeats && <Icon name="repeat" size={14} className="text-slate-400" />}
            {task.checkTotal > 0 && (
              <span className="inline-flex items-center gap-1 text-slate-500">
                <Icon name="list" size={14} /> {task.checkDone}/{task.checkTotal}
              </span>
            )}
            {task.comments > 0 && (
              <span className="inline-flex items-center gap-1 text-slate-500">
                <Icon name="chat" size={14} /> {task.comments}
              </span>
            )}
            {task.attachments > 0 && (
              <span className="inline-flex items-center gap-1 text-slate-500">
                <Icon name="clip" size={14} /> {task.attachments}
              </span>
            )}
          </span>
        </span>
        <Icon name="chevron" size={18} className="shrink-0 text-slate-300" />
      </Link>
    </li>
  );
}
