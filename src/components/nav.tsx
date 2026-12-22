"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icon } from "./ui";

const ITEMS = [
  { href: "/", label: "Tasks", icon: "tasks" },
  { href: "/properties", label: "Properties", icon: "home" },
  { href: "/alerts", label: "Alerts", icon: "bell" },
  { href: "/more", label: "More", icon: "more" },
];

function isActive(path: string, href: string) {
  if (href === "/") return path === "/" || path.startsWith("/tasks");
  return path.startsWith(href);
}

export function Nav({ unread, userName }: { unread: number; userName: string }) {
  const path = usePathname();
  return (
    <>
      {/* Phone: bar along the bottom */}
      <nav
        aria-label="Main"
        className="safe-bottom fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white md:hidden"
      >
        <ul className="mx-auto flex max-w-xl">
          {ITEMS.map((it) => {
            const on = isActive(path, it.href);
            return (
              <li key={it.href} className="flex-1">
                <Link
                  href={it.href}
                  aria-current={on ? "page" : undefined}
                  className={`relative flex h-16 flex-col items-center justify-center gap-1 text-xs font-semibold ${
                    on ? "text-brand-700" : "text-slate-500"
                  }`}
                >
                  <span className="relative">
                    <Icon name={it.icon} size={24} />
                    {it.href === "/alerts" && unread > 0 && <Badge n={unread} className="absolute -top-2 -right-3" />}
                  </span>
                  {it.label}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>

      {/* Computer: list down the left side */}
      <nav
        aria-label="Main"
        className="fixed inset-y-0 left-0 z-30 hidden w-60 flex-col border-r border-slate-200 bg-white p-4 md:flex"
      >
        <div className="mb-8 flex items-center gap-3 px-2 pt-2">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/icon-192.png" alt="" width={40} height={40} className="rounded-xl" />
          <div className="leading-tight">
            <div className="font-bold text-slate-900">Reliable Tasks</div>
            <div className="text-xs text-slate-500">Management &amp; Rentals</div>
          </div>
        </div>
        <ul className="space-y-1">
          {ITEMS.map((it) => {
            const on = isActive(path, it.href);
            return (
              <li key={it.href}>
                <Link
                  href={it.href}
                  aria-current={on ? "page" : undefined}
                  className={`flex min-h-12 items-center gap-3 rounded-xl px-3 font-semibold ${
                    on ? "bg-brand-50 text-brand-800" : "text-slate-600 hover:bg-slate-50"
                  }`}
                >
                  <Icon name={it.icon} size={22} />
                  <span className="flex-1">{it.label}</span>
                  {it.href === "/alerts" && unread > 0 && <Badge n={unread} />}
                </Link>
              </li>
            );
          })}
        </ul>
        <Link href="/tasks/new" className="btn btn-primary mt-6">
          <Icon name="plus" /> Add task
        </Link>
        <div className="mt-auto px-2 text-sm text-slate-500">Signed in as {userName}</div>
      </nav>
    </>
  );
}

function Badge({ n, className = "" }: { n: number; className?: string }) {
  return (
    <span
      className={`inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-red-600 px-1.5 text-[11px] font-bold text-white ${className}`}
    >
      {n > 99 ? "99+" : n}
      <span className="sr-only"> unread</span>
    </span>
  );
}
