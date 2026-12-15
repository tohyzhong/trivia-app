const text = (value: unknown) =>
  typeof value === "string" && value !== "" ? value : undefined;

/**
 * The message a failed API call carries. A validation refusal lists every rule in `errors`
 * (its `message` repeats only the first), so the list wins; then `message`, then `error`.
 */
export const messageOf = (result: unknown, fallback: string): string => {
  const body = (result ?? {}) as Record<string, unknown>;
  const rules = Array.isArray(body.errors)
    ? body.errors.map((rule) => text((rule as { msg?: unknown } | null)?.msg))
    : [];
  const listed = rules.filter(Boolean).join("\n");

  return listed || text(body.message) || text(body.error) || fallback;
};
