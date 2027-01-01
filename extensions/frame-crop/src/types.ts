export interface Artwork {
  id: number;
  image_id: string;
  profile_link: string | null;
  profile_image: string;
  username: string;
  full_url: string;
  regular_url: string;
  thumb_url: string;
  quality: string;
  created_at: string;
  source: string;
  download_count: number;
}
