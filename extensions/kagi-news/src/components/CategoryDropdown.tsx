// Category picker shown in the search bar of both commands, with favorites marked by a star

import { Color, Icon, List } from "@raycast/api";
import { useFavoriteCategories } from "../hooks/useFavoriteCategories";
import { Category } from "../interfaces";

interface CategoryDropdownProps {
  categories: Category[];
  value: string;
  onChange: (categoryId: string) => void;
}

export function CategoryDropdown({ categories, value, onChange }: CategoryDropdownProps) {
  const { isFavorite } = useFavoriteCategories();

  return (
    <List.Dropdown tooltip="Select Category" value={value} onChange={onChange}>
      {categories.map((category) => (
        <List.Dropdown.Item
          key={category.categoryId}
          title={category.name}
          icon={isFavorite(category.categoryId) ? { source: Icon.Star, tintColor: Color.Yellow } : Icon.StarDisabled}
          value={category.categoryId}
        />
      ))}
    </List.Dropdown>
  );
}
