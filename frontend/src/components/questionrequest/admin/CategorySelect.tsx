import React from "react";

/** The choice that asks for a category to be typed. */
export const OTHER = "Other";

type CategorySelectProps = React.SelectHTMLAttributes<HTMLSelectElement> & {
  categories: string[];
};

const CategorySelect: React.FC<CategorySelectProps> = ({
  categories,
  ...select
}) => (
  <select {...select}>
    <option value="">Select Category</option>
    {categories.map((cat) => (
      <option key={cat} value={cat}>
        {cat}
      </option>
    ))}
    <option value={OTHER}>Other</option>
  </select>
);

export default CategorySelect;
