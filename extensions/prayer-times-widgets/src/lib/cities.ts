export interface CityPreset {
  id: string;
  name: string;
  country: string;
  latitude: number;
  longitude: number;
}

export const CITY_PRESETS: readonly CityPreset[] = [
  // Saudi Arabia
  { id: "riyadh", name: "Riyadh", country: "Saudi Arabia", latitude: 24.7136, longitude: 46.6753 },
  { id: "makkah", name: "Makkah", country: "Saudi Arabia", latitude: 21.4225, longitude: 39.8262 },
  { id: "madinah", name: "Madinah", country: "Saudi Arabia", latitude: 24.4672, longitude: 39.6111 },
  { id: "jeddah", name: "Jeddah", country: "Saudi Arabia", latitude: 21.4858, longitude: 39.1925 },
  { id: "dammam", name: "Dammam", country: "Saudi Arabia", latitude: 26.4207, longitude: 50.0888 },
  { id: "khobar", name: "Khobar", country: "Saudi Arabia", latitude: 26.2172, longitude: 50.1971 },
  { id: "taif", name: "Taif", country: "Saudi Arabia", latitude: 21.2703, longitude: 40.4158 },
  { id: "abha", name: "Abha", country: "Saudi Arabia", latitude: 18.2164, longitude: 42.5053 },
  { id: "tabuk", name: "Tabuk", country: "Saudi Arabia", latitude: 28.3835, longitude: 36.5662 },
  { id: "buraidah", name: "Buraidah", country: "Saudi Arabia", latitude: 26.326, longitude: 43.975 },

  // Gulf & MENA
  { id: "dubai", name: "Dubai", country: "UAE", latitude: 25.2048, longitude: 55.2708 },
  { id: "abu-dhabi", name: "Abu Dhabi", country: "UAE", latitude: 24.4539, longitude: 54.3773 },
  { id: "doha", name: "Doha", country: "Qatar", latitude: 25.2854, longitude: 51.531 },
  { id: "kuwait-city", name: "Kuwait City", country: "Kuwait", latitude: 29.3759, longitude: 47.9774 },
  { id: "manama", name: "Manama", country: "Bahrain", latitude: 26.2285, longitude: 50.586 },
  { id: "muscat", name: "Muscat", country: "Oman", latitude: 23.588, longitude: 58.3829 },
  { id: "amman", name: "Amman", country: "Jordan", latitude: 31.9454, longitude: 35.9284 },
  { id: "cairo", name: "Cairo", country: "Egypt", latitude: 30.0444, longitude: 31.2357 },
  { id: "alexandria", name: "Alexandria", country: "Egypt", latitude: 31.2001, longitude: 29.9187 },
  { id: "beirut", name: "Beirut", country: "Lebanon", latitude: 33.8938, longitude: 35.5018 },
  { id: "damascus", name: "Damascus", country: "Syria", latitude: 33.5138, longitude: 36.2765 },
  { id: "baghdad", name: "Baghdad", country: "Iraq", latitude: 33.3152, longitude: 44.3661 },
  { id: "casablanca", name: "Casablanca", country: "Morocco", latitude: 33.5731, longitude: -7.5898 },
  { id: "tunis", name: "Tunis", country: "Tunisia", latitude: 36.8065, longitude: 10.1815 },
  { id: "algiers", name: "Algiers", country: "Algeria", latitude: 36.7538, longitude: 3.0588 },
  { id: "khartoum", name: "Khartoum", country: "Sudan", latitude: 15.5007, longitude: 32.5599 },
  { id: "sanaa", name: "Sana'a", country: "Yemen", latitude: 15.3694, longitude: 44.191 },

  // Europe, Americas, Asia & Oceania
  { id: "istanbul", name: "Istanbul", country: "Turkey", latitude: 41.0082, longitude: 28.9784 },
  { id: "ankara", name: "Ankara", country: "Turkey", latitude: 39.9334, longitude: 32.8597 },
  { id: "london", name: "London", country: "UK", latitude: 51.5072, longitude: -0.1276 },
  { id: "paris", name: "Paris", country: "France", latitude: 48.8566, longitude: 2.3522 },
  { id: "berlin", name: "Berlin", country: "Germany", latitude: 52.52, longitude: 13.405 },
  { id: "amsterdam", name: "Amsterdam", country: "Netherlands", latitude: 52.3676, longitude: 4.9041 },
  { id: "toronto", name: "Toronto", country: "Canada", latitude: 43.6532, longitude: -79.3832 },
  { id: "new-york", name: "New York", country: "USA", latitude: 40.7128, longitude: -74.006 },
  { id: "chicago", name: "Chicago", country: "USA", latitude: 41.8781, longitude: -87.6298 },
  { id: "los-angeles", name: "Los Angeles", country: "USA", latitude: 34.0522, longitude: -118.2437 },
  { id: "houston", name: "Houston", country: "USA", latitude: 29.7604, longitude: -95.3698 },
  { id: "washington-dc", name: "Washington, D.C.", country: "USA", latitude: 38.9072, longitude: -77.0369 },
  { id: "kuala-lumpur", name: "Kuala Lumpur", country: "Malaysia", latitude: 3.139, longitude: 101.6869 },
  { id: "jakarta", name: "Jakarta", country: "Indonesia", latitude: -6.2088, longitude: 106.8456 },
  { id: "singapore", name: "Singapore", country: "Singapore", latitude: 1.3521, longitude: 103.8198 },
  { id: "karachi", name: "Karachi", country: "Pakistan", latitude: 24.8607, longitude: 67.0011 },
  { id: "lahore", name: "Lahore", country: "Pakistan", latitude: 31.5204, longitude: 74.3587 },
  { id: "islamabad", name: "Islamabad", country: "Pakistan", latitude: 33.6844, longitude: 73.0479 },
  { id: "dhaka", name: "Dhaka", country: "Bangladesh", latitude: 23.8103, longitude: 90.4125 },
  { id: "delhi", name: "Delhi", country: "India", latitude: 28.6139, longitude: 77.209 },
  { id: "mumbai", name: "Mumbai", country: "India", latitude: 19.076, longitude: 72.8777 },
  { id: "sydney", name: "Sydney", country: "Australia", latitude: -33.8688, longitude: 151.2093 },
  { id: "melbourne", name: "Melbourne", country: "Australia", latitude: -37.8136, longitude: 144.9631 },
  { id: "tokyo", name: "Tokyo", country: "Japan", latitude: 35.6762, longitude: 139.6503 },
] as const;

const CITY_MAP = new Map<string, CityPreset>(CITY_PRESETS.map((city) => [city.id, city]));

export function getCityPreset(id: string | undefined): CityPreset | undefined {
  if (!id) {
    return undefined;
  }
  return CITY_MAP.get(id);
}
