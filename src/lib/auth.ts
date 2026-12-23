import "server-only";
import { createHash } from "crypto";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { SignJWT, jwtVerify } from "jose";
import { q, q1, dbUrl } from "./db";

export type User = {
  id: number;
  username: string;
  name: string;
  // "limited" people (for example a maintenance worker) only ever see tasks assigned to them.
  role: "admin" | "member" | "limited";
  color: string;
  active: boolean;
};

const COOKIE = "rmr_session";
const MAX_AGE = 60 * 60 * 24 * 90; // stay signed in for 90 days

function secret(): Uint8Array {
  // Falls back to a key derived from the (secret) database URL so the app
  // works even if AUTH_SECRET was not configured.
  const s = process.env.AUTH_SECRET || createHash("sha256").update("rmr:" + dbUrl()).digest("hex");
  return new TextEncoder().encode(s);
}

export async function startSession(userId: number): Promise<void> {
  const token = await new SignJWT({})
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(String(userId))
    .setIssuedAt()
    .setExpirationTime(`${MAX_AGE}s`)
    .sign(secret());
  (await cookies()).set(COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: MAX_AGE,
  });
}

export async function endSession(): Promise<void> {
  (await cookies()).delete(COOKIE);
}

export async function getUser(): Promise<User | null> {
  const token = (await cookies()).get(COOKIE)?.value;
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, secret());
    const user = await q1<User>(
      "select id, username, name, role, color, active from users where id = $1",
      [Number(payload.sub)],
    );
    return user && user.active ? user : null;
  } catch {
    return null;
  }
}

export async function requireUser(): Promise<User> {
  const user = await getUser();
  if (!user) redirect("/login");
  return user;
}

/** Office staff only: turns away people who are limited to their own tasks. */
export async function requireStaff(): Promise<User> {
  const user = await requireUser();
  if (user.role === "limited") redirect("/");
  return user;
}

export async function requireAdmin(): Promise<User> {
  const user = await requireUser();
  if (user.role !== "admin") redirect("/");
  return user;
}

export async function listUsers(includeInactive = false): Promise<User[]> {
  return q<User>(
    `select id, username, name, role, color, active from users
     ${includeInactive ? "" : "where active"} order by name`,
  );
}

export async function userCount(): Promise<number> {
  return (await q1<{ n: number }>("select count(*) as n from users"))!.n;
}
