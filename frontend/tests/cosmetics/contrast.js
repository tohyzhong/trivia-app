/** WCAG 2 relative luminance of #rgb, #rrggbb or rgb(r, g, b). */
export const luminance = (colour) => {
  const rgb = colour.startsWith("#")
    ? (colour.length === 4 ? colour.replace(/[^#]/g, "$&$&") : colour)
        .match(/[0-9a-f]{2}/gi)
        .map((pair) => parseInt(pair, 16))
    : colour.match(/\d+/g).map(Number);
  const [r, g, b] = rgb.map((channel) => {
    const share = channel / 255;
    return share <= 0.03928 ? share / 12.92 : ((share + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

/** The WCAG contrast ratio of two colours. */
export const contrast = (one, other) => {
  const [light, dark] = [luminance(one), luminance(other)].sort(
    (a, b) => b - a
  );
  return (light + 0.05) / (dark + 0.05);
};
