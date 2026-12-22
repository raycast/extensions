export type PalettesResponse = {
  success: boolean;
  total_results: number;
  current_page: number;
  total_pages: number;
  palettes: Palette[];
  message?: string;
};

export type Palette = {
  id: number;
  user_id: number;
  date: string;
  likes: number;
  blockOne: string;
  blockTwo: string;
  blockThree: string;
  blockFour: string;
  blockFive: string;
  blockSix: string;
  hidden: number;
  featured: number;
  hash: string | null;
  time_ago: string;
};

export type BlockEntry = {
  name: string;
  img: string;
};

export type PopularBlock = {
  block: string;
  count: number;
};

export type PopularBlocksResponse = {
  success: boolean;
  blocks: PopularBlock[];
};

export type BlockSearchResponse = {
  success: boolean;
  blocks: string[];
};
