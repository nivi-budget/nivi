import { QueryClient } from "@tanstack/react-query";
import type { z } from "zod";
import type { ActionDef } from "./index";

export const spaceQueryClient = new QueryClient({ defaultOptions: { queries: { retry: false, refetchOnWindowFocus: false } } });

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyActions = Record<string, ActionDef<any, any>>;
type Client<A extends AnyActions> = {
  [K in keyof A]: (args: z.input<A[K]["request"]>) => Promise<z.output<A[K]["response"]>>;
};
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type ApiResponse<C, K extends keyof C> = C[K] extends (...a: any[]) => Promise<infer R> ? R : never;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type ApiRequest<C, K extends keyof C> = C[K] extends (a: infer A) => any ? A : never;

/** Stand-in for the real SDK's file encoding helpers, with the same
 *  behaviour: the engine's native toBase64 when present, otherwise bounded
 *  chunks through btoa, so multi-megabyte files never hit the call-stack
 *  limit the spread pattern does. */
export function bytesToBase64(bytes: Uint8Array): string {
  const native = bytes as Uint8Array & { toBase64?: () => string };
  if (typeof native.toBase64 === "function") return native.toBase64();
  const chunkSize = 0x8000;
  let binary = "";
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode.apply(null, Array.from(bytes.subarray(i, i + chunkSize)));
  }
  return btoa(binary);
}

export async function fileToBase64(file: Blob): Promise<{ dataBase64: string; mimeType: string }> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  return { dataBase64: bytesToBase64(bytes), mimeType: file.type || "application/octet-stream" };
}

export function createActionClient<A extends AnyActions>(): Client<A> {
  return new Proxy({}, {
    get: (_t, action: string) => async (args: unknown) => {
      const res = await fetch("./actions", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action, args }),
      });
      const body = (await res.json()) as { ok: boolean; result?: unknown; error?: string };
      if (!body.ok) throw new Error(body.error ?? "That did not go through.");
      return body.result;
    },
  }) as Client<A>;
}
