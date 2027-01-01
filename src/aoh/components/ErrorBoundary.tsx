import { Component, type ErrorInfo, type ReactNode } from "react";
import { AlertTriangle, LayoutDashboard, RefreshCw } from "lucide-react";
import { logActivity } from "@/aoh/lib/activityLog";

type Props = { children: ReactNode; viewKey?: string };
type State = { error: Error | null };

/**
 * Keeps portal navigation alive when one module crashes or a lazy chunk fails
 * to download. The fallback offers "Try again" for the same module and a safe
 * route back to the dashboard.
 */
export default class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("Portal module failed", this.props.viewKey ?? "", error, info);
    void logActivity(
      "client_error",
      "module",
      this.props.viewKey ?? "",
      `Screen error: ${error.message.slice(0, 180)}`,
    );
  }

  private retry = () => {
    this.setState({ error: null });
  };

  private goDashboard = () => {
    this.setState({ error: null });
    window.dispatchEvent(new CustomEvent("aoh-open-view", { detail: "dashboard" }));
  };

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <section
        role="alert"
        aria-live="assertive"
        className="mx-auto my-6 max-w-xl rounded-3xl border border-amber-300 bg-amber-50 p-6 text-center shadow-sm"
      >
        <span className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-amber-100 text-amber-800">
          <AlertTriangle className="h-6 w-6" aria-hidden="true" />
        </span>
        <h2 className="mt-3 text-lg font-bold text-emerald-950">This screen could not open</h2>
        <p className="mt-2 text-sm leading-6 text-slate-700">
          Your sign-in and the rest of the portal are safe. This can happen on a weak connection when a screen file
          does not finish downloading.
        </p>
        <div className="mt-4 flex flex-wrap justify-center gap-2">
          <button
            type="button"
            onClick={this.retry}
            className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl bg-emerald-800 px-4 text-sm font-semibold text-white hover:bg-emerald-700"
          >
            <RefreshCw className="h-4 w-4" aria-hidden="true" /> Try again
          </button>
          <button
            type="button"
            onClick={this.goDashboard}
            className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl border border-emerald-800/25 bg-white px-4 text-sm font-semibold text-emerald-900 hover:bg-emerald-50"
          >
            <LayoutDashboard className="h-4 w-4" aria-hidden="true" /> Go to dashboard
          </button>
        </div>
      </section>
    );
  }
}
