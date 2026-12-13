import type { Language } from "./types";

export interface CityPreset {
  id: string;
  nameEn: string;
  nameAr: string;
  countryEn: string;
  latitude: number;
  longitude: number;
}

export const CITY_PRESETS: readonly CityPreset[] = [
  // Saudi Arabia
  {
    id: "riyadh",
    nameEn: "Riyadh",
    nameAr: "الرياض",
    countryEn: "Saudi Arabia",
    latitude: 24.7136,
    longitude: 46.6753,
  },
  {
    id: "makkah",
    nameEn: "Makkah",
    nameAr: "مكة المكرمة",
    countryEn: "Saudi Arabia",
    latitude: 21.4225,
    longitude: 39.8262,
  },
  {
    id: "madinah",
    nameEn: "Madinah",
    nameAr: "المدينة المنورة",
    countryEn: "Saudi Arabia",
    latitude: 24.4672,
    longitude: 39.6111,
  },
  { id: "jeddah", nameEn: "Jeddah", nameAr: "جدة", countryEn: "Saudi Arabia", latitude: 21.4858, longitude: 39.1925 },
  {
    id: "dammam",
    nameEn: "Dammam",
    nameAr: "الدمام",
    countryEn: "Saudi Arabia",
    latitude: 26.4207,
    longitude: 50.0888,
  },
  { id: "khobar", nameEn: "Khobar", nameAr: "الخبر", countryEn: "Saudi Arabia", latitude: 26.2172, longitude: 50.1971 },
  { id: "taif", nameEn: "Taif", nameAr: "الطائف", countryEn: "Saudi Arabia", latitude: 21.2703, longitude: 40.4158 },
  { id: "abha", nameEn: "Abha", nameAr: "أبها", countryEn: "Saudi Arabia", latitude: 18.2164, longitude: 42.5053 },
  { id: "tabuk", nameEn: "Tabuk", nameAr: "تبوك", countryEn: "Saudi Arabia", latitude: 28.3835, longitude: 36.5662 },
  {
    id: "buraidah",
    nameEn: "Buraidah",
    nameAr: "بريدة",
    countryEn: "Saudi Arabia",
    latitude: 26.326,
    longitude: 43.975,
  },

  // Gulf & MENA
  { id: "dubai", nameEn: "Dubai", nameAr: "دبي", countryEn: "UAE", latitude: 25.2048, longitude: 55.2708 },
  { id: "abu-dhabi", nameEn: "Abu Dhabi", nameAr: "أبوظبي", countryEn: "UAE", latitude: 24.4539, longitude: 54.3773 },
  { id: "doha", nameEn: "Doha", nameAr: "الدوحة", countryEn: "Qatar", latitude: 25.2854, longitude: 51.531 },
  {
    id: "kuwait-city",
    nameEn: "Kuwait City",
    nameAr: "مدينة الكويت",
    countryEn: "Kuwait",
    latitude: 29.3759,
    longitude: 47.9774,
  },
  { id: "manama", nameEn: "Manama", nameAr: "المنامة", countryEn: "Bahrain", latitude: 26.2285, longitude: 50.586 },
  { id: "muscat", nameEn: "Muscat", nameAr: "مسقط", countryEn: "Oman", latitude: 23.588, longitude: 58.3829 },
  { id: "amman", nameEn: "Amman", nameAr: "عمّان", countryEn: "Jordan", latitude: 31.9454, longitude: 35.9284 },
  { id: "cairo", nameEn: "Cairo", nameAr: "القاهرة", countryEn: "Egypt", latitude: 30.0444, longitude: 31.2357 },
  {
    id: "alexandria",
    nameEn: "Alexandria",
    nameAr: "الإسكندرية",
    countryEn: "Egypt",
    latitude: 31.2001,
    longitude: 29.9187,
  },
  { id: "beirut", nameEn: "Beirut", nameAr: "بيروت", countryEn: "Lebanon", latitude: 33.8938, longitude: 35.5018 },
  { id: "damascus", nameEn: "Damascus", nameAr: "دمشق", countryEn: "Syria", latitude: 33.5138, longitude: 36.2765 },
  { id: "baghdad", nameEn: "Baghdad", nameAr: "بغداد", countryEn: "Iraq", latitude: 33.3152, longitude: 44.3661 },
  {
    id: "casablanca",
    nameEn: "Casablanca",
    nameAr: "الدار البيضاء",
    countryEn: "Morocco",
    latitude: 33.5731,
    longitude: -7.5898,
  },
  { id: "tunis", nameEn: "Tunis", nameAr: "تونس", countryEn: "Tunisia", latitude: 36.8065, longitude: 10.1815 },
  { id: "algiers", nameEn: "Algiers", nameAr: "الجزائر", countryEn: "Algeria", latitude: 36.7538, longitude: 3.0588 },
  { id: "khartoum", nameEn: "Khartoum", nameAr: "الخرطوم", countryEn: "Sudan", latitude: 15.5007, longitude: 32.5599 },
  { id: "sanaa", nameEn: "Sana'a", nameAr: "صنعاء", countryEn: "Yemen", latitude: 15.3694, longitude: 44.191 },

  // Europe, Americas, Asia & Oceania
  { id: "istanbul", nameEn: "Istanbul", nameAr: "إسطنبول", countryEn: "Turkey", latitude: 41.0082, longitude: 28.9784 },
  { id: "ankara", nameEn: "Ankara", nameAr: "أنقرة", countryEn: "Turkey", latitude: 39.9334, longitude: 32.8597 },
  { id: "london", nameEn: "London", nameAr: "لندن", countryEn: "UK", latitude: 51.5072, longitude: -0.1276 },
  { id: "paris", nameEn: "Paris", nameAr: "باريس", countryEn: "France", latitude: 48.8566, longitude: 2.3522 },
  { id: "berlin", nameEn: "Berlin", nameAr: "برلين", countryEn: "Germany", latitude: 52.52, longitude: 13.405 },
  {
    id: "amsterdam",
    nameEn: "Amsterdam",
    nameAr: "أمستردام",
    countryEn: "Netherlands",
    latitude: 52.3676,
    longitude: 4.9041,
  },
  { id: "toronto", nameEn: "Toronto", nameAr: "تورونتو", countryEn: "Canada", latitude: 43.6532, longitude: -79.3832 },
  { id: "new-york", nameEn: "New York", nameAr: "نيويورك", countryEn: "USA", latitude: 40.7128, longitude: -74.006 },
  { id: "chicago", nameEn: "Chicago", nameAr: "شيكاغو", countryEn: "USA", latitude: 41.8781, longitude: -87.6298 },
  {
    id: "los-angeles",
    nameEn: "Los Angeles",
    nameAr: "لوس أنجلوس",
    countryEn: "USA",
    latitude: 34.0522,
    longitude: -118.2437,
  },
  { id: "houston", nameEn: "Houston", nameAr: "هيوستن", countryEn: "USA", latitude: 29.7604, longitude: -95.3698 },
  {
    id: "washington-dc",
    nameEn: "Washington, D.C.",
    nameAr: "واشنطن",
    countryEn: "USA",
    latitude: 38.9072,
    longitude: -77.0369,
  },
  {
    id: "kuala-lumpur",
    nameEn: "Kuala Lumpur",
    nameAr: "كوالالمبور",
    countryEn: "Malaysia",
    latitude: 3.139,
    longitude: 101.6869,
  },
  {
    id: "jakarta",
    nameEn: "Jakarta",
    nameAr: "جاكرتا",
    countryEn: "Indonesia",
    latitude: -6.2088,
    longitude: 106.8456,
  },
  {
    id: "singapore",
    nameEn: "Singapore",
    nameAr: "سنغافورة",
    countryEn: "Singapore",
    latitude: 1.3521,
    longitude: 103.8198,
  },
  { id: "karachi", nameEn: "Karachi", nameAr: "كراتشي", countryEn: "Pakistan", latitude: 24.8607, longitude: 67.0011 },
  { id: "lahore", nameEn: "Lahore", nameAr: "لاهور", countryEn: "Pakistan", latitude: 31.5204, longitude: 74.3587 },
  {
    id: "islamabad",
    nameEn: "Islamabad",
    nameAr: "إسلام آباد",
    countryEn: "Pakistan",
    latitude: 33.6844,
    longitude: 73.0479,
  },
  { id: "dhaka", nameEn: "Dhaka", nameAr: "دكا", countryEn: "Bangladesh", latitude: 23.8103, longitude: 90.4125 },
  { id: "delhi", nameEn: "Delhi", nameAr: "دلهي", countryEn: "India", latitude: 28.6139, longitude: 77.209 },
  { id: "mumbai", nameEn: "Mumbai", nameAr: "مومباي", countryEn: "India", latitude: 19.076, longitude: 72.8777 },
  { id: "sydney", nameEn: "Sydney", nameAr: "سيدني", countryEn: "Australia", latitude: -33.8688, longitude: 151.2093 },
  {
    id: "melbourne",
    nameEn: "Melbourne",
    nameAr: "ملبورن",
    countryEn: "Australia",
    latitude: -37.8136,
    longitude: 144.9631,
  },
  { id: "tokyo", nameEn: "Tokyo", nameAr: "طوكيو", countryEn: "Japan", latitude: 35.6762, longitude: 139.6503 },
] as const;

const CITY_MAP = new Map<string, CityPreset>(CITY_PRESETS.map((city) => [city.id, city]));

export function getCityPreset(id: string | undefined): CityPreset | undefined {
  if (!id) {
    return undefined;
  }
  return CITY_MAP.get(id);
}

export function getLocalizedCityName(city: CityPreset, language: Language): string {
  return language === "ar" ? city.nameAr : city.nameEn;
}
