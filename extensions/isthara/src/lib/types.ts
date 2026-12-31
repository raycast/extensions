// Shapes of the parts of Isthara's API responses that this extension reads.
// The API is unofficial, so every field is treated as possibly missing.

export type MenuItem = {
  id: string;
  vendorId: string;
  vendorName?: string;
  foodCourtId: string;
  name: string;
  description?: string | null;
  itemImageUrl?: string | null;
  itemCategory?: string | null;
  price: number;
  taxPercentPerItem?: number;
  taxValue?: number;
  sellingPrice?: number;
  markUpPrice: number;
  markUpTaxValue?: number;
  rating?: number | null;
  reviewCount?: number | null;
  packagingCharge?: number | null;
  posCode?: number | null;
  vendorPosCode?: number | null;
  cuisineCategory?: string[] | null;
  /** Finer kinds of dish, such as "veg burger". */
  subCategoryMenuItem?: string[] | null;
  mealCategory?: string[] | null;
  availableOn?: string[] | null;
  menuCustomizationList?: CustomizationGroup[] | null;
  customizationRequired?: boolean;
  itemType?: "VEG" | "NON_VEG" | string;
  taxCategory?: string;
  itemStatus?: string;
  mrpItem?: boolean;
  active?: boolean;
  /** "READY_TO_SERVE" (packed, at the counter) or "NEED_TO_PREPARE" (cooked after you order). */
  itemServingType?: string | null;
  /** Isthara's own pick of popular dishes. */
  trending?: boolean;
};

export type CartItem = {
  itemId: string;
  appItemId?: string;
  vendorId: string;
  vendorName?: string;
  itemName: string;
  itemCategory?: string | null;
  itemMealCategory?: string | null;
  itemStatus?: string;
  taxCategory?: string;
  price: number;
  markUpPrice: number;
  itemTaxPercentage?: number;
  taxPerItem?: number;
  totalTax?: number;
  totalPrice?: number;
  markUpTaxPerItem?: number;
  markUpTotalPrice?: number;
  markUpTotalTax?: number;
  itemQuantity: number;
  veg?: boolean | null;
  imgUrl?: string | null;
  cookingInstruction?: string | null;
  orderedItemCustomizations?: OrderedOption[] | null;
  [key: string]: unknown;
};

export type Cart = {
  userId: string;
  foodCourtId?: string | null;
  foodCourtName?: string | null;
  userName?: string | null;
  mobile?: string | null;
  orderType?: string;
  platform?: string;
  orderNote?: string | null;
  itemsList: CartItem[];
  billDetails?: {
    breakup?: Record<string, number | null>;
    finalPrice?: number;
  } | null;
  [key: string]: unknown;
};

export type FoodCourtVendor = {
  vendorId: string;
  brandName?: string | null;
  imgUrl?: string | null;
  rating?: number | null;
  reviewCount?: number | null;
  terminated?: boolean;
  /** Whether the counter takes orders right now; false outside its hours. */
  acceptingOrders?: boolean | null;
};

export type FoodCourtSummary = {
  foodCourtId: string;
  foodCourtName?: string | null;
  siteName?: string | null;
  vendorCount?: number;
  active?: boolean;
  city?: string | null;
  state?: string | null;
  geolocation?: { latitude?: number | null; longitude?: number | null } | null;
};

export type FoodCourt = {
  foodCourtId: string;
  foodCourtName?: string;
  siteName?: string;
  vendorList?: FoodCourtVendor[];
  orderType?: { orderType: string; active?: boolean }[] | null;
};

export type LoginResult = {
  token: string;
  user: { userId: string; fullName?: string | null; mobile?: string | null };
};

// Order shapes are not confirmed yet; see orders.tsx for how fields are read.
export type Order = Record<string, unknown>;

/** One choice group on a dish, such as "Quantity" or "Choose your dip". */
export type CustomizationGroup = {
  customizationId?: string;
  customizationCategoryName?: string | null;
  maxOptionAllowed?: number | null;
  required?: boolean | null;
  customizedItemsForMenuList?: {
    uniqueId: string;
    subTitle?: string | null;
    price?: number | null;
    markupPrice?: number | null;
    packingCharge?: number | null;
    isDefault?: boolean | null;
    active?: boolean | null;
  }[];
};

/** A picked option on a cart line, in the shape Isthara's website sends. */
export type OrderedOption = {
  active: boolean;
  category: "CUSTOMIZE";
  categoryId: string;
  name: string;
  price: number;
  markupPrice: number;
  packagingCharge: number;
  type: string | null;
};
