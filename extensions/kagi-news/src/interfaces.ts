// TypeScript interfaces and type definitions for the app

export interface Category {
  name: string;
  id: string;
  // Stable slug (e.g. "world", "technology") that persists across batches, unlike `id`
  // which is a per-batch UUID. Favorites must be keyed on this, not on `id`.
  categoryId: string;
}

export interface Source {
  name: string;
  url: string;
}

// Same shape as Category; kept as a separate name for readability where it's used for a batch's categories
export type CategoryItem = Category;

export interface BatchItem {
  id: string;
  createdAt: string;
  totalCategories: number;
  totalClusters: number;
  totalArticles: number;
}

export interface Article {
  id: string;
  title: string;
  summary: string;
  sources?: Source[];
  uniqueDomains?: number;
  numberOfTitles?: number;
  businessAnglePoints?: string[];
  businessAngleText?: string;
  category: string;
  culinarySignificance?: string;
  designPrinciples?: string;
  destinationHighlights?: string;
  didYouKnow?: string;
  diyTips?: string;
  economicImplications?: string;
  emoji?: string;
  futureOutlook?: string;
  gameplayMechanics?: string[];
  geopoliticalContext?: string;
  highlights?: string[];
  historicalBackground?: string;
  humanitarianImpact?: string;
  industryImpact?: string[];
  internationalReactions?: string[];
  keyPlayers?: string[];
  leagueStandings?: string;
  location?: string;
  otherAngles?: RelatedStory[];
  performanceStatistics?: string[];
  perspectives?: Array<{ text: string; sources?: Source[] }>;
  previousStory?: RelatedStory;
  primary_image?: { url: string; caption: string; credit: string };
  quote?: string;
  quoteAttribution?: string;
  quoteAuthor?: string;
  quoteSourceUrl?: string;
  scientificSignificance?: string[];
  secondary_image?: { url: string; caption: string; credit: string };
  suggestedQna?: Array<{ question: string; answer: string }>;
  technicalDetails?: string[];
  technicalSpecifications?: string;
  timeline?: Array<{ date: string; content: string }>;
  travelAdvisory?: string[];
  userActionItems?: string[];
  userExperienceImpact?: string;
}

// A link to another story on news.kagi.com (`url` is a path relative to the site)
export interface RelatedStory {
  title: string;
  url: string;
  category_name?: string;
}

// An upcoming event from Coming Up; `date` is YYYY-MM-DD, or just YYYY-MM / YYYY when the exact day isn't known yet
export interface ComingUpEvent {
  date: string;
  title: string;
  stories: RelatedStory[];
}

export interface HistoricalEvent {
  year: string;
  content: string;
  type: string;
  sort_year: number;
}
