import { Search } from "lucide-react";

interface SearchFieldProps {
  readonly label: string;
  readonly placeholder: string;
  readonly value: string;
  readonly onChange: (value: string) => void;
}

export function SearchField({ label, placeholder, value, onChange }: SearchFieldProps) {
  return (
    <div className="search-field">
      <Search aria-hidden size={16} />
      <input
        aria-label={label}
        onChange={({ target }) => {
          onChange(target.value);
        }}
        placeholder={placeholder}
        type="search"
        value={value}
      />
    </div>
  );
}
