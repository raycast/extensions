// time-travel.tsx
// Time Travel command - browse Kagi News archives by selecting a specific date

import { List, Action, ActionPanel, Icon, getPreferenceValues, Form } from "@raycast/api";
import { useEffect, useState } from "react";
import { CategoryDropdown } from "./components/CategoryDropdown";
import { CategoryFeed } from "./components/CategoryFeed";
import { useBatchesByDate } from "./hooks/useBatchesByDate";
import { useCategories } from "./hooks/useCategories";
import { useCategoryFeed } from "./hooks/useCategoryFeed";
import { formatDateForAPI } from "./utils";

// Date Picker Component
function DatePickerScreen({ onDateSelected }: { onDateSelected: (date: string) => void }) {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const yesterday = new Date(today);
  yesterday.setDate(yesterday.getDate() - 1);
  const minDate = new Date("2025-07-08");

  return (
    <Form
      actions={
        <ActionPanel>
          <Action.SubmitForm
            onSubmit={(values: { dateInput: Date | null }) => {
              if (values.dateInput) onDateSelected(formatDateForAPI(values.dateInput));
            }}
          />
        </ActionPanel>
      }
    >
      <Form.DatePicker
        id="dateInput"
        title="Select Date"
        type={Form.DatePicker.Type.Date}
        defaultValue={yesterday}
        max={today}
        min={minDate}
      />
      <Form.Description text="Select a past date to browse the news archives, which begin on July 9, 2025." />
    </Form>
  );
}

// Batch Selector Component
function BatchSelectorScreen({
  confirmedDate,
  onBatchSelected,
  onBackToDate,
}: {
  confirmedDate: string;
  onBatchSelected: (batchId: string) => void;
  onBackToDate: () => void;
}) {
  const preferences = getPreferenceValues<Preferences>();
  const {
    batches,
    isLoading: loadingBatches,
    error: batchesError,
  } = useBatchesByDate(confirmedDate, preferences.language);

  return (
    <List isLoading={loadingBatches}>
      {batchesError ? (
        <List.EmptyView icon={Icon.ExclamationMark} title="Failed to Load Batches" description={batchesError} />
      ) : batches.length === 0 && !loadingBatches ? (
        <List.EmptyView
          icon={Icon.Calendar}
          title="No Batches Found"
          description={`No news batches found for ${confirmedDate}`}
          actions={
            <ActionPanel>
              <Action title="Pick Another Date" onAction={onBackToDate} icon={Icon.Calendar} />
            </ActionPanel>
          }
        />
      ) : (
        batches.map((batch) => (
          <List.Item
            key={batch.id}
            icon={Icon.Calendar}
            title={new Date(batch.createdAt).toLocaleString()}
            accessories={[{ tag: `${batch.totalClusters} stories` }, { tag: `${batch.totalArticles} articles` }]}
            actions={
              <ActionPanel>
                <Action title="Select Batch" onAction={() => onBatchSelected(batch.id)} icon={Icon.CheckCircle} />
                <Action title="Pick Another Date" onAction={onBackToDate} icon={Icon.Calendar} />
              </ActionPanel>
            }
          />
        ))
      )}
    </List>
  );
}

// Article List Component
function ArticleListScreen({ selectedBatch, onBackToBatches }: { selectedBatch: string; onBackToBatches: () => void }) {
  const { language } = getPreferenceValues<Preferences>();
  // World until the user picks something else. Not persisted: it's set from the first render, so the dropdown
  // already has a value when its items arrive (otherwise Raycast selects the first one, e.g. the first favorite).
  const [selectedCategory, setSelectedCategory] = useState("world");
  const { categories, isLoading: loadingCategories } = useCategories(selectedBatch);
  const currentCategory = categories.find((cat) => cat.categoryId === selectedCategory);

  // Fall back to the first category if this batch has no World
  useEffect(() => {
    if (categories.length > 0 && !currentCategory) setSelectedCategory(categories[0].categoryId);
  }, [categories, currentCategory]);

  const feed = useCategoryFeed(selectedBatch, currentCategory?.id ?? "", language);

  return (
    <List
      isLoading={loadingCategories || feed.isLoading}
      searchBarAccessory={
        <CategoryDropdown categories={categories} value={selectedCategory} onChange={setSelectedCategory} />
      }
    >
      <CategoryFeed
        feed={feed}
        category={currentCategory}
        isLoading={loadingCategories || feed.isLoading}
        errorActions={<Action title="Back to Batches" onAction={onBackToBatches} icon={Icon.ChevronLeft} />}
      />
    </List>
  );
}

// Main Command
export default function Command() {
  const [screen, setScreen] = useState<"date" | "batch" | "articles">("date");
  const [confirmedDate, setConfirmedDate] = useState("");
  const [selectedBatch, setSelectedBatch] = useState("");

  const handleDateSelected = (date: string) => {
    setConfirmedDate(date);
    setScreen("batch");
  };

  const handleBatchSelected = (batchId: string) => {
    setSelectedBatch(batchId);
    setScreen("articles");
  };

  const handleBackToDate = () => {
    setConfirmedDate("");
    setSelectedBatch("");
    setScreen("date");
  };

  const handleBackToBatches = () => {
    setSelectedBatch("");
    setScreen("batch");
  };

  switch (screen) {
    case "date":
      return <DatePickerScreen onDateSelected={handleDateSelected} />;
    case "batch":
      return (
        <BatchSelectorScreen
          confirmedDate={confirmedDate}
          onBatchSelected={handleBatchSelected}
          onBackToDate={handleBackToDate}
        />
      );
    case "articles":
      return <ArticleListScreen selectedBatch={selectedBatch} onBackToBatches={handleBackToBatches} />;
  }
}
