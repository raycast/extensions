import { bear } from "../connection";

type Input = {
  /** Start at 1. Pass nextPage from the previous result to continue. */
  page?: number;
};
export default async function listImages({ page = 1 }: Input) {
  const { count, next_page, media } = await bear().images(page);
  return { total: count, nextPage: next_page, images: media };
}
