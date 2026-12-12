import React from "react";

const RELOAD_GUARD_KEY = "errorBoundaryChunkReload";
const STALE_CHUNK_PATTERN =
  /Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module/;

// True when this tab session has not auto reloaded yet. Blocked site storage
// throws, and then no reload is claimed so the recovery screen stays up.
function claimReload(): boolean {
  try {
    if (sessionStorage.getItem(RELOAD_GUARD_KEY) !== null) return false;
    sessionStorage.setItem(RELOAD_GUARD_KEY, "1");
    return true;
  } catch {
    return false;
  }
}

interface ErrorBoundaryProps {
  children: React.ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
}

class ErrorBoundary extends React.Component<
  ErrorBoundaryProps,
  ErrorBoundaryState
> {
  state: ErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: unknown) {
    console.error("Unhandled render error:", error);
    // A deploy renamed the chunks: one reload fetches the new ones; the
    // session guard stops a persistent failure from looping.
    const message = error instanceof Error ? error.message : String(error);
    if (STALE_CHUNK_PATTERN.test(message) && claimReload()) {
      window.location.reload();
    }
  }

  render() {
    if (!this.state.hasError) return this.props.children;
    return (
      <div role="alert">
        <h1>Something went wrong</h1>
        <button onClick={() => window.location.reload()}>Reload</button>
      </div>
    );
  }
}

export default ErrorBoundary;
