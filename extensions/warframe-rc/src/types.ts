export type Platform = "pc" | "ps4" | "xb1" | "swi";

export interface MarketItem {
  id: string;
  slug: string;
  gameRef: string;
  tags: string[];
  name: string;
  /** Same warframestat.us CDN image filename used by Search Items. */
  imageName?: string;
  vaulted?: boolean;
  ducats?: number;
  maxRank?: number;
  /** Best-effort category label derived from tags (Search Items–style subtitle). */
  category?: string;
  /** Best-effort type label derived from tags (Search Items–style subtitle). */
  type?: string;
}

export type MarketOrderType = "buy" | "sell";

export interface MarketOrderUser {
  id: string;
  ingameName: string;
  slug?: string;
  reputation?: number;
  platform?: string;
  status?: string;
  lastSeen?: string;
}

export interface MarketOrder {
  id: string;
  type: MarketOrderType;
  platinum: number;
  quantity: number;
  perTrade?: number;
  rank?: number;
  charges?: number;
  subtype?: string;
  user: MarketOrderUser;
}

export interface MarketTopOrders {
  sell: MarketOrder[];
  buy: MarketOrder[];
}

export interface ItemDrop {
  location?: string;
  type?: string;
  chance?: number;
  rarity?: string;
}

export interface ItemComponent {
  uniqueName?: string;
  name: string;
  description?: string;
  imageName?: string;
  itemCount?: number;
  drops?: ItemDrop[];
}

export type RelicRefinement = "Intact" | "Exceptional" | "Flawless" | "Radiant";

export interface RelicRewardItem {
  name: string;
  uniqueName?: string;
  warframeMarket?: {
    id: string;
    urlName: string;
  };
}

export interface RelicReward {
  chance: number;
  rarity?: string;
  item: RelicRewardItem;
}

/** One reward across refinements after collapsing Intact/Exceptional/Flawless/Radiant. */
export interface RelicRewardRow {
  name: string;
  uniqueName?: string;
  rarity?: string;
  chances: Partial<Record<RelicRefinement, number>>;
}

export interface WarframeItem {
  uniqueName: string;
  name: string;
  description?: string;
  type?: string;
  category?: string;
  tradable?: boolean;
  masteryReq?: number;
  health?: number;
  shield?: number;
  armor?: number;
  power?: number;
  damage?: number;
  /** Platinum cost in the in-game Market, when sold there. */
  marketCost?: number;
  /** Credit cost to buy the blueprint. */
  bpCost?: number | "";
  /** Standing cost to buy the blueprint (syndicate / faction shops). */
  bpStanding?: number;
  buildPrice?: number;
  ducats?: number;
  wikiaUrl?: string;
  imageName?: string;
  components?: ItemComponent[];
  drops?: ItemDrop[];
  /** Relic drop sources from the API (mirrored into `drops` when collapsed). */
  locations?: ItemDrop[];
  /** Raw per-refinement reward table from a single relic variant. */
  rewards?: RelicReward[];
  /** Collapsed reward rows with chances for each refinement. */
  relicRewards?: RelicRewardRow[];
  vaulted?: boolean;
}

export interface Fissure {
  id: string;
  node: string;
  missionType: string;
  enemy: string;
  tier: string;
  tierNum: number;
  expiry: string;
  isStorm: boolean;
  isHard: boolean;
}

export interface SortieVariant {
  missionType: string;
  modifier: string;
  modifierDescription?: string;
  node: string;
}

export interface Sortie {
  id: string;
  boss: string;
  faction: string;
  expiry: string;
  rewardPool?: string;
  variants: SortieVariant[];
}

export interface ArchonMission {
  node: string;
  type: string;
}

export interface ArchonHunt {
  id: string;
  boss: string;
  faction: string;
  expiry: string;
  rewardPool?: string;
  missions: ArchonMission[];
}

export interface InvasionRewardItem {
  type?: string;
  key?: string;
  count?: number;
}

export interface InvasionSide {
  faction: string;
  reward?: {
    countedItems?: InvasionRewardItem[];
    items?: string[];
    credits?: number;
    thumbnail?: string;
  };
}

export interface Invasion {
  id: string;
  node: string;
  desc: string;
  attacker: InvasionSide;
  defender: InvasionSide;
  completion: number;
  completed: boolean;
  vsInfestation?: boolean;
}

export interface OpenWorldCycle {
  id: string;
  expiry: string;
  state: string;
  timeLeft?: string;
  isDay?: boolean;
  isWarm?: boolean;
}
