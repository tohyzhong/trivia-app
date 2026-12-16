import React from "react";

/** A number box. The value is what was typed, as a number: an empty box is not a valid one. */
const NumberField: React.FC<{
  label: string;
  min: number;
  max: number;
  value: number;
  onChange: (value: number) => void;
}> = ({ label, min, max, value, onChange }) => (
  <>
    <label>
      <strong>{label}</strong>
    </label>
    <input
      type="number"
      min={min}
      max={max}
      value={value}
      onChange={(e) => onChange(Number(e.target.value))}
    />
  </>
);

export default NumberField;
