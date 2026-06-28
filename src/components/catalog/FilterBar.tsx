"use client";

// FilterBar - client component (Req 2.3, 2.4, 2.5, 2.6, 2.8).
//
// Surfaces a search input, a sort select, and tag filter controls for a
// collection page. It is a controlled component: it reports the current
// search term, sort option, and selected tags back to the parent via
// `onChange`, and the parent applies `searchProducts` / `sortProducts` /
// `filterByTags` (from `src/lib/catalog.ts`) to compute the visible products.
//
// Because the parent owns the state, the active search term and selected tags
// are RETAINED even when the result set is empty - the parent simply renders
// its empty state while this bar keeps showing the active criteria (Req 2.8).
import * as React from "react";

import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { SortOption } from "@/lib/products";

/** The active filter criteria owned by the parent collection page. */
export interface FilterState {
  search: string;
  sort: SortOption;
  tags: string[];
}

export interface FilterBarProps {
  /** All selectable tags for the current collection. */
  tags: string[];
  /** The current filter state (controlled). */
  value: FilterState;
  /** Called whenever the visitor changes the search, sort, or tag selection. */
  onChange: (value: FilterState) => void;
  className?: string;
}

/** Sort options in display order; "Newest" is the default (Req 2.5). */
const SORT_OPTIONS: { value: SortOption; label: string }[] = [
  { value: "price-asc", label: "Price Low→High" },
  { value: "price-desc", label: "Price High→Low" },
  { value: "bestsellers", label: "Bestsellers" },
  { value: "newest", label: "Newest" },
];

/** The default sort applied when a collection page first loads (Req 2.5). */
export const DEFAULT_SORT: SortOption = "newest";

export function FilterBar({
  tags,
  value,
  onChange,
  className,
}: FilterBarProps) {
  const handleSearchChange = (
    event: React.ChangeEvent<HTMLInputElement>,
  ) => {
    // Emit the raw term; `searchProducts` trims and enforces the 1–100 char
    // window. `maxLength` caps input length defensively (Req 2.3).
    onChange({ ...value, search: event.target.value });
  };

  const handleSortChange = (next: string) => {
    onChange({ ...value, sort: next as SortOption });
  };

  const toggleTag = (tag: string) => {
    const isSelected = value.tags.includes(tag);
    const nextTags = isSelected
      ? value.tags.filter((t) => t !== tag)
      : [...value.tags, tag];
    onChange({ ...value, tags: nextTags });
  };

  return (
    <div className={cn("flex flex-col gap-4", className)}>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <Input
          type="search"
          inputMode="search"
          placeholder="Search this collection…"
          aria-label="Search products"
          maxLength={100}
          value={value.search}
          onChange={handleSearchChange}
          className="sm:max-w-xs"
        />

        <Select value={value.sort} onValueChange={handleSortChange}>
          <SelectTrigger
            aria-label="Sort products"
            className="sm:w-56"
          >
            <SelectValue placeholder="Newest" />
          </SelectTrigger>
          <SelectContent>
            {SORT_OPTIONS.map((option) => (
              <SelectItem key={option.value} value={option.value}>
                {option.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {tags.length > 0 && (
        <div
          role="group"
          aria-label="Filter by tag"
          className="flex flex-wrap gap-2"
        >
          {tags.map((tag) => {
            const isSelected = value.tags.includes(tag);
            return (
              <Button
                key={tag}
                type="button"
                size="sm"
                variant={isSelected ? "default" : "outline"}
                aria-pressed={isSelected}
                onClick={() => toggleTag(tag)}
                className={cn(
                  isSelected &&
                    "bg-[#C4A35A] text-[#1A1A2E] hover:bg-[#b08f47]",
                )}
              >
                {tag}
              </Button>
            );
          })}
        </div>
      )}
    </div>
  );
}

export default FilterBar;
