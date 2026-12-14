// kagi-news.tsx
// Daily News command - browse today's categories and articles with favorites

import { Icon, LaunchProps, List, getPreferenceValues, useNavigation } from "@raycast/api";
import { useCachedState } from "@raycast/utils";
import { useEffect, useRef } from "react";
import { CategoryDropdown } from "./components/CategoryDropdown";
import { CategoryFeed } from "./components/CategoryFeed";
import { useCategories } from "./hooks/useCategories";
import { useCategoryFeed } from "./hooks/useCategoryFeed";
import { ArticleDetail } from "./views/ArticleDetail";

// Set when the command is opened from a Headlines widget, to land directly on the tapped article
interface ArticleLaunchContext {
  categoryId?: string;
  articleId?: string;
}

export default function Command({ launchContext }: LaunchProps<{ launchContext: ArticleLaunchContext }>) {
  const { language } = getPreferenceValues<Preferences>();
  const { push } = useNavigation();
  // Persisted across days as the stable categoryId slug (e.g. "world"), never the per-batch id
  const [selectedCategory, setSelectedCategory] = useCachedState<string>("selected-category", "");
  const hasOpenedLaunchArticle = useRef(false);

  const { batchId, categories, isLoading: loadingCategories, error: categoriesError } = useCategories();

  // Resolve the persisted slug to this batch's actual category (and its per-batch id)
  const currentCategory = categories.find((cat) => cat.categoryId === selectedCategory);
  const feed = useCategoryFeed(batchId, currentCategory?.id ?? "", language);

  useEffect(() => {
    if (launchContext?.categoryId) setSelectedCategory(launchContext.categoryId);
  }, [launchContext?.categoryId, setSelectedCategory]);

  // Fall back to World (or the first category) if the persisted selection doesn't match any
  // category today, e.g. when a previously selected category isn't in today's batch.
  useEffect(() => {
    if (!loadingCategories && categories.length > 0 && !currentCategory) {
      const fallback = categories.find((cat) => cat.categoryId === "world") || categories[0];
      setSelectedCategory(fallback.categoryId);
    }
  }, [loadingCategories, categories, currentCategory, setSelectedCategory]);

  // Open the article tapped in a Headlines widget once its category has loaded
  useEffect(() => {
    if (hasOpenedLaunchArticle.current || feed.isLoading || currentCategory?.categoryId !== launchContext?.categoryId) {
      return;
    }
    const article = feed.articles.find((item) => item.id === launchContext?.articleId);
    if (article) {
      hasOpenedLaunchArticle.current = true;
      push(<ArticleDetail article={article} />);
    }
  }, [feed.articles, feed.isLoading, currentCategory, launchContext, push]);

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
