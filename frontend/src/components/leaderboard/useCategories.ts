import { useEffect, useState } from "react";
import { api } from "../../utils/api";

/** The categories of the classic boards. */
export const useCategories = () => {
  const [fetchedCategories, setFetchedCategories] = useState<string[]>([]);

  useEffect(() => {
    const fetchCategories = async () => {
      try {
        const data = await api<string[]>("/api/leaderboard/categories");
        // Make sure Community only appears once. Community is needed in case all questions are approved.
        const categories = ["Overall", ...data];
        if (!categories.includes("Community")) {
          categories.splice(1, 0, "Community");
        }
        setFetchedCategories(categories);
      } catch (err) {
        console.error(err);
        setFetchedCategories(["Overall", "Community"]);
      }
    };
    fetchCategories();
  }, []);

  return fetchedCategories;
};
