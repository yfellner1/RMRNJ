"use client";

import { useRouter } from "next/navigation";

/** A drop-down that filters the task list by changing one value in the page address. */
export function FilterSelect({
  param,
  label,
  allLabel,
  options,
  value,
  params,
}: {
  param: string;
  label: string;
  allLabel: string;
  options: { id: number; name: string }[];
  value: string;
  params: Record<string, string>;
}) {
  const router = useRouter();
  return (
    <select
      aria-label={label}
      className="input"
      value={value}
      onChange={(e) => {
        const p = new URLSearchParams(params);
        if (e.target.value) p.set(param, e.target.value);
        else p.delete(param);
        router.push(`/?${p.toString()}`);
      }}
    >
      <option value="">{allLabel}</option>
      {options.map((o) => (
        <option key={o.id} value={o.id}>{o.name}</option>
      ))}
    </select>
  );
}
