export type CatalogMode =
  | 'series' | 'movie' | 'netflix-series' | 'netflix-movie'
  | 'popularity-series' | 'popularity-movie';

// Separate discovery collection; it is not an annual archive mode.
export type OtherMoviesSection = 'other-movies';
export type SortMode = 'votes' | 'rating' | 'date';
export type ViewMode = 'grid' | 'shelves';
export type YearSelection = number | 'all';
export type PopularityCategory = 'all' | 'talked' | 'rec' | 'cult';

export interface PosterInfo { u?: string; f?: string; src?: string; id?: string }
export interface CatalogRecord {
  uid: string;
  workIdentity?: string;
  collectionKey?: string;
  catalogSection?: CatalogMode | OtherMoviesSection;
  kind: 'movie' | 'series';
  year: number;
  rank?: number;
  title: string;
  /** IMDb-verified regional/original titles that resolve to the same IMDb identity. */
  titleAliases?: string[];
  slugTitle?: string;
  premiere_date?: string;
  /** Story motifs extracted from verified, spoiler-free synopsis text. */
  storyThemes?: string[];
  imdb_rating: number | null;
  imdb_votes: string;
  imdb_id?: string;
  genres: string;
  genreTags: string[];
  netflix?: boolean;
  netflixAvailable?: boolean;
  catalog_scope?: string;
  poster?: PosterInfo | null;
  poster_url?: string;
  poster_fallbacks?: string[];
  popCommunityScore?: number;
  popMetricNumber?: number;
  popMetricValue?: string;
  popMetricContext?: string;
  popSourceName?: string;
  popSourceUrl?: string;
  popEdition?: string;
  popOrigin?: string;
  popCategory?: PopularityCategory;
  popNote?: string;
  data_checked_on?: string;
  searchText: string;
  searchAliases?: string[];
  /** Exact full names from the director and featured-cast credits. */
  peopleSearchNames?: string[];
  [key: string]: unknown;
}
export interface CatalogPayload {
  schemaVersion: number;
  generatedAt: string;
  counts: Record<string, number>;
  records: CatalogRecord[];
}
export interface FilterRequest {
  requestId: number;
  type: 'FILTER';
  mode: CatalogMode;
  query: string;
  year: YearSelection;
  genres: string[];
  minRating: number;
  sort: SortMode;
  direction: 'asc' | 'desc';
  favoritesOnly: boolean;
  netflixOnly: boolean;
  favorites: string[];
  watched: string[];
  hideWatched: boolean;
  onlyWatched: boolean;
  popularityCategory: PopularityCategory;
}
export interface YearGridBaseResponse {
  mode: CatalogMode;
  ids: string[];
  yearCounts: Record<string, number>;
  totalBeforeYear: number;
}
export interface FilterResponse {
  requestId: number;
  ids: string[];
  /** Sorted IDs before applying the active year selector. */
  baseIds: string[];
  sectionBases: YearGridBaseResponse[];
  yearCounts: Record<string, number>;
  totalBeforeYear: number;
  total: number;
}
export interface SynopsisPlot {
  verified?: boolean;
  spoilerFree?: boolean;
  qualityReviewRequired?: boolean;
  qualityReviewIssues?: string[];
  qualityReviewCheckedAt?: number;
  text?: string;
  source?: string;
  sourceUrl?: string;
  translationProvider?: string;
  quality?: string;
  /** Story source timestamp in Unix milliseconds. */
  t?: number;
  workId?: string;
  workTitle?: string;
  workYear?: number;
  workKind?: string;
}
export interface AwardRecipient {
  id?: string;
  name: string;
  type?: 'person' | 'work';
  status?: 'win' | 'award' | 'nomination';
}
export interface AwardRecognition {
  id: string;
  organization: string;
  category: string;
  year: number | null;
  status: 'win' | 'award' | 'nomination';
  recipients?: AwardRecipient[];
}
export interface SynopsisAwards {
  status: 'available' | 'not_found';
  source: string;
  schemaVersion?: number;
  sourceUrl?: string;
  wikidataUrl?: string;
  imdbId?: string;
  checkedAt: number;
  wikidataCheckedAt?: number;
  wikidataSchemaVersion?: number;
  oscars?: { wins: number; nominations: number; specialAwards?: number; items?: AwardRecognition[] };
  other?: {
    status?: 'available' | 'not_found';
    source?: 'AwardDB' | 'Wikidata';
    checkedAt?: number;
    wins?: number;
    nominations?: number;
    items?: AwardRecognition[];
  };
}
export interface SynopsisEntry {
  title?: string;
  year?: number;
  kind?: string;
  plot?: SynopsisPlot;
  awards?: SynopsisAwards;
  details?: { fields?: Array<{ label: string; value: string }>; [key: string]: unknown };
}
