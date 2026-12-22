"use client";

import { useRouter } from "next/navigation";

export function PropertyFilter({
  properties,
  value,
  params,
}: {
  properties: { id: number; name: string }[];
  value: string;
  params: Record<string, string>;
}) {
  const router = useRouter();
  return (
    <select
      aria-label="Show tasks for property"
      className="input"
      value={value}
      onChange={(e) => {
        const p = new URLSearchParams(params);
        if (e.target.value) p.set("property", e.target.value);
        else p.delete("property");
        router.push(`/?${p.toString()}`);
      }}
    >
      <option value="">All properties</option>
      {properties.map((p) => (
        <option key={p.id} value={p.id}>{p.name}</option>
      ))}
    </select>
  );
}
