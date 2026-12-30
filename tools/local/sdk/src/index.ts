// Local stand-in for the parts of the Muse space SDK this app uses. It has
// only the shapes the app needs to type-check, test and run on a laptop; the
// real SDK is supplied by Muse at build time.
import { z } from "zod";
import type { BunSQLiteDatabase } from "drizzle-orm/bun-sqlite";

export { z };

export interface Contract<Req extends z.ZodType = z.ZodType, Res extends z.ZodType = z.ZodType> {
  request: Req;
  response: Res;
}
export type NamedContract<Req extends z.ZodType = z.ZodType, Res extends z.ZodType = z.ZodType> =
  Contract<Req, Res> & { contractName: string };

// Mirrors the real SDK's Viewer (server-contract): the source says HOW the
// person arrives (their own Muse, a shared link, or a partner's Muse),
// never whether they own the copy — that is isOwner, true only for the
// owner. Keeping "owner" out of the source union is what lets the local
// type check catch a comparison the platform would refuse to build.
export interface Viewer {
  source: "local" | "cloudflare" | "peer";
  isOwner: boolean;
  role?: "edit" | "view";
  name?: string;
}

export interface Ctx {
  viewer: Viewer | null;
  db<S extends Record<string, unknown>>(): BunSQLiteDatabase<S>;
  executePrivileged<Req extends z.ZodType, Res extends z.ZodType>(
    contract: NamedContract<Req, Res>, args: z.input<Req>,
  ): Promise<z.output<Res>>;
  invalidateQueries(): void;
}

export interface ActionDef<Req extends z.ZodType = z.ZodType, Res extends z.ZodType = z.ZodType> {
  description: string;
  request: Req;
  response: Res;
  privileged?: readonly NamedContract[];
  handler(ctx: Ctx, args: z.output<Req>): Promise<z.output<Res>> | z.output<Res>;
}
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type ActionsModule = Record<string, ActionDef<any, any>>;

export function defineAction<Req extends z.ZodType, Res extends z.ZodType>(def: ActionDef<Req, Res>): ActionDef<Req, Res> {
  return def;
}

export function definePrivilegedContracts<T extends Record<string, Contract>>(contracts: T) {
  return Object.fromEntries(Object.entries(contracts).map(([k, v]) => [k, { ...v, contractName: k }])) as unknown as {
    [K in keyof T]: NamedContract<T[K]["request"], T[K]["response"]>;
  };
}

export function definePrivilegedHandlers<T extends Record<string, NamedContract>>(
  _contracts: T,
  handlers: { [K in keyof T]: (args: z.output<T[K]["request"]>) => Promise<z.input<T[K]["response"]>> },
) {
  return handlers;
}
