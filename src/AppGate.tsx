import { lazy, Suspense } from "react";
import type { ComponentType } from "react";
import { L } from "./lib/translations";

/**
 * Thin application gate.
 *
 * The full app shell (auth, Firestore, routing, every view) lives in
 * App and is loaded as a separate chunk. This keeps firebase (~200KB
 * gzip) and the rest of the heavy runtime out of the entry chunk so the
 * landing page can start rendering sooner on slow mobile connections.
 *
 * The inline splash in index.html (#rafiqi-inline-splash) covers the screen
 * until this gate mounts; the Suspense fallback below matches its color so
 * the handoff to the code-split shell is seamless.
 */
/**
 * Load the shell without depending on chunk evaluation order.
 *
 * `lazy(() => import("./App"))` reads the module's default binding the moment the
 * import promise resolves. That is not guaranteed to be after the binding is
 * initialized: when the shell sits in a cycle with the entry chunk, the module
 * object can exist while its default export is still undefined, and React then
 * unwraps `undefined.default` and takes the whole app to the error screen. That
 * is what happened on a phone while the same build loaded fine in a desktop tab.
 *
 * So: import the module, then read the export, and if it is not a component yet,
 * wait and read it again. The module object is cached by the bundler, so a retry
 * costs nothing and sees the settled binding.
 */
const APP_EXPORTS = ["default", "App"] as const;

async function loadApp(): Promise<{ default: ComponentType }> {
  let lastError: unknown;
  for (let attempt = 0; attempt < 4; attempt += 1) {
    try {
      const mod = (await import("./App")) as unknown as Record<string, unknown>;
      const component = APP_EXPORTS.map((name) => mod?.[name]).find(
        (candidate): candidate is ComponentType => typeof candidate === "function",
      );
      if (component) return { default: component };
      lastError = new Error("App module did not expose a component");
    } catch (error) {
      lastError = error;
    }
    await new Promise((resolve) => setTimeout(resolve, 40 * (attempt + 1)));
  }
  throw lastError instanceof Error ? lastError : new Error("App failed to load");
}

const AppContent = lazy(loadApp);

export default function AppGate() {
  return (
    <Suspense
      fallback={
        <div
          role="status"
          aria-label={L('Rafiqi is loading')}
          style={{
            position: "fixed",
            inset: 0,
            background: "#0F172A",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
          }}
        />
      }
    >
      <AppContent />
    </Suspense>
  );
}
