import { afterEach, describe, expect, it, vi } from "vitest";
import { errorHandler, tooManyRequests } from "../utils/http.js";

// The parts of an Express response the helpers use, recording what they were given.
const fakeResponse = (headersSent = false) => {
  const res = { headersSent, headers: {} };
  res.set = (name, value) => {
    res.headers[name] = value;
    return res;
  };
  res.status = (code) => {
    res.statusCode = code;
    return res;
  };
  res.json = (body) => {
    res.body = body;
    return res;
  };
  return res;
};

afterEach(() => {
  vi.restoreAllMocks();
});

describe("tooManyRequests", () => {
  it("answers 429 with the wait in Retry-After and a message", () => {
    const res = fakeResponse();

    tooManyRequests(res, 7);

    expect(res.statusCode).toBe(429);
    expect(res.headers["Retry-After"]).toBe("7");
    expect(res.body).toEqual({
      message: "Too many requests. Please try again later."
    });
  });
});

describe("the last error handler", () => {
  const answer = (status) => {
    const res = fakeResponse();
    const next = vi.fn();
    errorHandler({ status }, { id: "req-1" }, res, next);
    return { res, next };
  };

  it.each([
    [400, 400, "Invalid request."],
    [404, 404, "Invalid request."],
    [413, 413, "Request body too large."],
    [499, 499, "Invalid request."],
    [500, 500, "Server error"],
    [503, 500, "Server error"],
    [302, 500, "Server error"],
    [399, 500, "Server error"],
    [undefined, 500, "Server error"]
  ])(
    "turns an error with status %s into a %s answer saying %j and naming the request",
    (status, expectedStatus, message) => {
      vi.spyOn(console, "error").mockImplementation(() => {});

      const { res, next } = answer(status);

      expect(res.statusCode).toBe(expectedStatus);
      expect(res.body).toEqual({ message, requestId: "req-1" });
      expect(next).not.toHaveBeenCalled();
    }
  );

  it("logs a server error with the request id, and a client error not at all", () => {
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    const failure = { status: 503, stack: "boom" };

    errorHandler(failure, { id: "req-9" }, fakeResponse(), vi.fn());
    expect(errors).toHaveBeenCalled();

    errors.mockClear();
    errorHandler({ status: 400 }, { id: "req-10" }, fakeResponse(), vi.fn());
    expect(errors).not.toHaveBeenCalled();
  });

  it("leaves an answer already begun to Express, which ends the connection", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const res = fakeResponse(true);
    const next = vi.fn();
    const failure = new Error("midway");

    errorHandler(failure, { id: "req-2" }, res, next);

    expect(next).toHaveBeenCalledWith(failure);
    expect(res.statusCode).toBeUndefined();
    expect(res.body).toBeUndefined();
  });
});
