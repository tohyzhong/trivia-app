/** The question's own category as the dropdown can show it: "Community" is a placeholder, not a choice. */
export const listedCategory = (categories: string[], category?: string) =>
  category && categories.includes(category) ? category : "";
