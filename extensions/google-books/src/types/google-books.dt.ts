/** Only the fields requested by `FIELDS` in `useSearch`. Google sends nothing else. */
export interface GoogleBooksResponse {
  items?: VolumeItem[];
}
export interface VolumeItem {
  id: string;
  selfLink: string;
  volumeInfo: VolumeInfo;
  saleInfo: SaleInfo;
}
interface VolumeInfo {
  title: string;
  subtitle?: string;
  authors?: string[];
  publisher?: string;
  publishedDate: string;
  description?: string;
  industryIdentifiers?: IndustryIdentifiersItem[];
  pageCount: number;
  printType: string;
  categories?: string[];
  averageRating?: number;
  ratingsCount?: number;
  maturityRating: string;
  imageLinks: ImageLinks;
  language: string;
  infoLink: string;
}
interface IndustryIdentifiersItem {
  type: string;
  identifier: string;
}
interface ImageLinks {
  thumbnail: string;
}
interface SaleInfo {
  isEbook: boolean;
  listPrice?: Price;
  retailPrice?: Price;
  buyLink?: string;
}
interface Price {
  amount?: number;
  currencyCode: string;
}
