import { createFileRoute } from "@tanstack/react-router";

/**
 * Catch-all route.
 *
 * The whole product is a client-side app mounted by the root route, which owns
 * URL parsing (src/aoh/lib/publicRoutes.ts). TanStack Start still needs a route
 * to match a deep link such as /programmes/computer-basics, otherwise the dev server (and
 * SSR) answers 404 before the client app can render. This catch-all renders no
 * server content of its own — exactly like src/routes/index.tsx — and leaves
 * routing to the app.
 *
 * The Cloudflare Worker keeps its own allowlist (sites/worker.js
 * PUBLIC_ROUTE), so only known public paths reach this route: unknown URLs are
 * still a genuine 404 rather than a soft-404 home page.
 */
export const Route = createFileRoute("/$")({
  component: () => null,
});
