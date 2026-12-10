import { getWearingToday } from '../lib/api';
import { toolError } from '../lib/tool-helpers';

/** Get what the user is wearing today (Scent of the Day) and their recent wears on Noteboxd. */
export default async function tool() {
  try {
    const res = await getWearingToday(false);
    return {
      today: res.today.map((w) => ({
        id: w.fragranceId,
        name: w.fragrance.name,
        brand: w.fragrance.brand.name,
        note: w.note,
      })),
      recent: res.recent.slice(0, 7).map((w) => ({
        id: w.fragranceId,
        name: w.fragrance.name,
        brand: w.fragrance.brand.name,
        wornAt: w.createdAt,
      })),
    };
  } catch (err) {
    return toolError(err);
  }
}
