// kagi-news.tsx
// Daily News command - browse today's categories and articles with favorites

import { Icon, LaunchProps, List, getPreferenceValues } from "@raycast/api";
import { useCachedState } from "@raycast/utils";
import { useEffect } from "react";
import { CategoryDropdown } from "./components/CategoryDropdown";
import { CategoryFeed } from "./components/CategoryFeed";
import { useCategories } from "./hooks/useCategories";
import { useCategoryFeed } from "./hooks/useCategoryFeed";
import { Article } from "./interfaces";
import { ArticleDetail } from "./views/ArticleDetail";

// Set when the command is opened from a Headlines widget. The article is passed whole, so it opens
// even if a newer batch has replaced it since the widget loaded.
interface ArticleLaunchContext {
  article?: Article;
}

export default function Command({ launchContext }: LaunchProps<{ launchContext: ArticleLaunchContext }>) {
  // Shown as the root view, so a single Escape closes it instead of going back to the list first
  return launchContext?.article ? <ArticleDetail article={launchContext.article} /> : <DailyNews />;
}

function DailyNews() {
  const { language } = getPreferenceValues<Preferences>();
  // Persisted across days as the stable categoryId slug (e.g. "world"), never the per-batch id
  const [selectedCategory, setSelectedCategory] = useCachedState<string>("selected-category", "");

  const { batchId, categories, isLoading: loadingCategories, error: categoriesError } = useCategories();

  // Resolve the persisted slug to this batch's actual category (and its per-batch id)
  const currentCategory = categories.find((cat) => cat.categoryId === selectedCategory);
  const feed = useCategoryFeed(batchId, currentCategory?.id ?? "", language);

  // Fall back to World (or the first category) if the persisted selection doesn't match any
  // category today, e.g. when a previously selected category isn't in today's batch.
  useEffect(() => {
    if (!loadingCategories && categories.length > 0 && !currentCategory) {
      const fallback = categories.find((cat) => cat.categoryId === "world") || categories[0];
      setSelectedCategory(fallback.categoryId);
    }
  }, [loadingCategories, categories, currentCategory, setSelectedCategory]);

  return (
    <List
      isLoading={loadingCategories || feed.isLoading}
      searchBarAccessory={
        <CategoryDropdown categories={categories} value={selectedCategory} onChange={setSelectedCategory} />
      }
    >
      {categoriesError ? (
        <List.EmptyView
          icon={Icon.ExclamationMark}
          title="Failed to Load Categories"
          description={categoriesError.message}
        />
      ) : (
        <CategoryFeed feed={feed} category={currentCategory} isLoading={loadingCategories || feed.isLoading} />
      )}
    </List>
  );
}
