import type { Instrumentation } from "next";

/** Writes every server-side page or action failure to the Worker logs with the page it happened on. */
export const onRequestError: Instrumentation.onRequestError = async (err, request, context) => {
  const e = err as Error & { digest?: string };
  console.error(
    JSON.stringify({
      at: "request-error",
      path: request.path,
      method: request.method,
      route: context.routePath,
      kind: context.routeType,
      digest: e?.digest,
      message: e?.message,
      stack: e?.stack?.split("\n").slice(0, 6).join(" | "),
    }),
  );
};
