"use client";

import { useEffect, useState } from "react";
import { savePushSub, removePushSub, sendTestPush } from "@/lib/actions";

const KEY = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;

function keyBytes(base64: string): Uint8Array<ArrayBuffer> {
  const pad = "=".repeat((4 - (base64.length % 4)) % 4);
  const raw = atob((base64 + pad).replace(/-/g, "+").replace(/_/g, "/"));
  const out = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

type Mode = "loading" | "unsupported" | "needs-install" | "off" | "on" | "blocked";

export function PushToggle() {
  const [mode, setMode] = useState<Mode>("loading");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      const supported = "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
      if (!supported || !KEY) {
        const ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
        const standalone = window.matchMedia("(display-mode: standalone)").matches;
        return setMode(KEY && ios && !standalone ? "needs-install" : "unsupported");
      }
      if (Notification.permission === "denied") return setMode("blocked");
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.getSubscription();
      if (sub && Notification.permission === "granted") {
        // Re-save on each visit so the server always has the current device details.
        await savePushSub(sub.toJSON() as never).catch(() => {});
        setMode("on");
      } else setMode("off");
    })().catch(() => setMode("unsupported"));
  }, []);

  async function turnOn() {
    setBusy(true);
    setNote(null);
    try {
      const permission = await Notification.requestPermission();
      if (permission !== "granted") return setMode(permission === "denied" ? "blocked" : "off");
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(KEY!) });
      await savePushSub(sub.toJSON() as never);
      setMode("on");
      await sendTestPush();
      setNote("Done! You should see a test notification in a moment.");
    } catch {
      setNote("Could not turn on notifications. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  async function turnOff() {
    setBusy(true);
    try {
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.getSubscription();
      if (sub) {
        await removePushSub(sub.endpoint);
        await sub.unsubscribe();
      }
      setMode("off");
      setNote(null);
    } finally {
      setBusy(false);
    }
  }

  if (mode === "loading") return <p className="text-slate-500">Checking…</p>;
  if (mode === "needs-install")
    return <p className="text-slate-700">First add this app to your Home Screen (steps below). Then open it from the Home Screen and come back here to turn on notifications.</p>;
  if (mode === "unsupported")
    return <p className="text-slate-700">Notifications are not available in this browser. You will still see everything under “Alerts” inside the app.</p>;
  if (mode === "blocked")
    return <p className="text-slate-700">Notifications are blocked for this app. To allow them, open your phone’s Settings, find this app (or your browser), and allow notifications.</p>;
  return (
    <div>
      {mode === "on" ? (
        <>
          <p className="mb-3 font-semibold text-brand-800">✓ Notifications are on for this device.</p>
          <button type="button" className="btn btn-sm" disabled={busy} onClick={turnOff}>Turn off on this device</button>
        </>
      ) : (
        <button type="button" className="btn btn-primary w-full" disabled={busy} onClick={turnOn}>
          {busy ? "Turning on…" : "Turn on notifications"}
        </button>
      )}
      {note && <p role="status" className="mt-3 text-sm text-slate-700">{note}</p>}
    </div>
  );
}
