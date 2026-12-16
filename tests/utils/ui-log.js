// What the UI checks record for one test: console errors, uncaught page errors, failed requests and
// HTTP statuses of 400 and above, plus the refusals the test declared.
const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g;

// stack frames carry bundle hashes and positions that change on every build
const STACK_FRAME = /\s+at\s+(\S+\s+\()?https?:[\s\S]*$/;
const clean = (text) =>
  text
    .replace(STACK_FRAME, "")
    .replace(UUID, ":id")
    .replace(/\s+/g, " ")
    .slice(0, 300);

// Only the app's own origin is watched; third-party content (images) is outside its control.
const isLocal = (url) => {
  try {
    return new URL(url).hostname === "localhost";
  } catch {
    return false;
  }
};

function pathOf(url) {
  try {
    const u = new URL(url);
    return u.protocol.startsWith("http") ? clean(u.pathname) : url;
  } catch {
    return clean(url);
  }
}

export const pageKey = (page) => (page ? pathOf(page.url()) : "unknown");

function pageOf(request) {
  try {
    return request.frame().page();
  } catch {
    return null; // service worker requests have no frame
  }
}

// A 1x1 transparent PNG.
const PLACEHOLDER_IMAGE = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=",
  "base64"
);

// The run stays on this machine: a request to any other host (question images on public sites)
// gets a placeholder image or is refused, so no outside host is contacted and none can fail a test.
export const keepLocal = (context) =>
  context.route(
    (url) => !isLocal(url.href),
    (route) =>
      route.request().resourceType() === "image"
        ? route.fulfill({ contentType: "image/png", body: PLACEHOLDER_IMAGE })
        : route.abort("blockedbyclient")
  );

// A refusal a test provokes on purpose: the test declares it (see expectRefusal) and the checks
// then ignore exactly that request and its console line in that test, and fail if it never happens.
export const sameRequest = (refusal, method, url) =>
  refusal.method === method && refusal.path.test(new URL(url).pathname);

export const declareRefusal = (log, { method, path, status }) => {
  const refusal = { method: method.toUpperCase(), path, status, hits: 0 };
  log.refusals.push(refusal);
  return refusal;
};

const declaredRefusal = (log, method, url, status) =>
  log.refusals.find((r) => sameRequest(r, method, url) && r.status === status);

// The browser's own console line for a refused request names the status, not the method.
const isDeclaredConsoleLine = (log, text, url) => {
  const status = Number(/status of (\d{3})/.exec(text)?.[1]);
  return (
    Boolean(url) &&
    log.refusals.some(
      (r) => r.status === status && r.path.test(new URL(url).pathname)
    )
  );
};

export const newUiLog = () => ({
  seen: [],
  visited: new Set(),
  axePages: new Set(),
  spacing: { screens: new Set(), findings: [] },
  viewports: [],
  refusals: []
});

export function watch(context, log) {
  const note = (kind, page, text) =>
    log.seen.push({ page: pageKey(page), kind, text: clean(text) });

  context.on("page", (page) => {
    log.viewports.push(page.viewportSize());
    page.on("framenavigated", (frame) => {
      if (frame === page.mainFrame()) log.visited.add(pageKey(page));
    });
  });
  context.on("console", (msg) => {
    const { url } = msg.location();
    if (msg.type() === "error" && (!url || isLocal(url))) {
      if (isDeclaredConsoleLine(log, msg.text(), url)) return;
      note("console", msg.page(), msg.text());
    }
  });
  context.on("weberror", (err) =>
    note("pageerror", err.page(), err.error().message)
  );
  context.on("requestfailed", (req) => {
    const reason = req.failure()?.errorText ?? "failed";
    // a request cancelled by navigation or by the app is not a failure
    if (reason !== "net::ERR_ABORTED" && isLocal(req.url())) {
      note(
        "request",
        pageOf(req),
        `${req.method()} ${pathOf(req.url())} ${reason}`
      );
    }
  });
  context.on("response", (res) => {
    if (res.status() >= 400 && isLocal(res.url())) {
      const req = res.request();
      const declared = declaredRefusal(
        log,
        req.method(),
        res.url(),
        res.status()
      );
      if (declared) {
        declared.hits++;
        return;
      }
      note(
        "http",
        pageOf(req),
        `${res.status()} ${req.method()} ${pathOf(res.url())}`
      );
    }
  });
}
