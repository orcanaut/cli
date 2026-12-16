// member list | add | role | remove: the organization's members by GitHub login. Someone who has not
// signed in to Orcanaut yet is pending and joins at their first sign-in. Only admins change members;
// the API keeps the last admin and checks that GitHub has the login.
import { seg } from "../api.js";
import type { Ctx } from "../context.js";
import { EXIT, ExitError } from "../errors.js";
import { table } from "../format.js";
import type { Member, Role } from "../types.js";

const LOGIN_RE = /^[A-Za-z0-9-]{1,39}$/;

/** A GitHub login as typed (an @ in front is dropped); exit 3 before any request when it cannot be one. */
function checkLogin(login: string): string {
  const l = login.replace(/^@/, "");
  if (!LOGIN_RE.test(l)) throw new ExitError(EXIT.config, `"${login}" is not a GitHub login (letters, digits and dashes)`);
  return l;
}

function checkRole(role: string | undefined): Role {
  const r = (role ?? "member").toLowerCase();
  if (r !== "admin" && r !== "member") throw new ExitError(EXIT.config, `Role is admin or member, not "${role}"`);
  return r;
}

const state = (m: Member) => (m.pending ? "pending (joins at first sign-in)" : "joined");

export async function memberList(ctx: Ctx, o: { json?: boolean }) {
  const org = await ctx.org();
  const items = await ctx.api().all<Member>(`/v1/orgs/${seg(org)}/members`);
  if (o.json) return ctx.json(items);
  if (!items.length) return ctx.out(`No members in ${org}.`);
  ctx.out(table(["LOGIN", "NAME", "ROLE", "STATE"], items.map((m) => [m.githubLogin, m.name ?? "-", m.role, state(m)])));
}

export async function memberAdd(ctx: Ctx, login: string, o: { role?: string; json?: boolean }) {
  const githubLogin = checkLogin(login);
  const role = checkRole(o.role);
  const org = await ctx.org();
  const m = await ctx.api().request<Member>("POST", `/v1/orgs/${seg(org)}/members`, { body: { githubLogin, role } });
  if (o.json) return ctx.json(m);
  ctx.out(m.pending
    ? `Added ${m.githubLogin} to ${org} as ${m.role}. They join when they first sign in to Orcanaut with GitHub.`
    : `Added ${m.githubLogin} to ${org} as ${m.role}.`);
}

export async function memberRole(ctx: Ctx, login: string, role: string, o: { json?: boolean }) {
  const githubLogin = checkLogin(login);
  const r = checkRole(role);
  const org = await ctx.org();
  const m = await ctx.api().request<Member>("PATCH", `/v1/orgs/${seg(org)}/members/${seg(githubLogin.toLowerCase())}`, { body: { role: r } });
  if (o.json) return ctx.json(m);
  ctx.out(`${m.githubLogin} is now ${m.role} in ${org}.`);
}

export async function memberRemove(ctx: Ctx, login: string) {
  const githubLogin = checkLogin(login);
  const org = await ctx.org();
  await ctx.api().request("DELETE", `/v1/orgs/${seg(org)}/members/${seg(githubLogin.toLowerCase())}`);
  ctx.out(`Removed ${githubLogin.toLowerCase()} from ${org}.`);
}
