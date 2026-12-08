/**
 * Wars being fought now, reviewed by hand. A live event feed was tried first
 * (GDELT) and ranked Washington and London above Sudan: it counts news about
 * conflict, not conflict. A war is slow-moving and well documented, so a short
 * reviewed list is both simpler and more accurate than any feed.
 *
 * Source: Wikipedia, "List of ongoing armed conflicts" (CC BY-SA 4.0), its
 * major (10,000+ deaths in this or last year) and minor (1,000–9,999) tiers.
 * Names, start years and death tallies are that page's; pin positions are ours,
 * placed on the main area of fighting. `since` and `total` describe the same
 * span: the source groups long chains of conflict, so both run from the chain's
 * first year. Gaza is the exception: the source folds it into a regional row,
 * so it has its own pin and its own figure from the Gaza Health Ministry.
 *
 * To review: reread the source, add or retire rows, update `deaths`, then bump
 * WARS_REVIEWED. The layer takes itself off the globe when the date gets old.
 */
export const WARS_REVIEWED = "2026-12-08";
export const WARS_SOURCE_URL = "https://en.wikipedia.org/wiki/List_of_ongoing_armed_conflicts";
const GAZA_SOURCE_URL = "https://en.wikipedia.org/wiki/Casualties_of_the_Gaza_war";

export interface ActiveWar {
  id: string;
  name: string;
  tier: "major" | "minor";
  since: number;
  lat: number;
  lon: number;
  /** Higher of the source's tallies for this year and last: the figure its tier rests on. */
  deaths: number;
  deathsYear?: number;
  /** The source's own wording when the tally is a range. */
  deathsText?: string;
  /** Deaths over the whole span from `since`, in the source's wording. */
  total?: string;
  /** When the figures are not the list's own. */
  source?: { label: string; url: string };
  note?: string;
}

export const ACTIVE_WARS: ActiveWar[] = [
  { id: "ukraine", name: "Russo-Ukrainian war", tier: "major", since: 2014, lat: 48.0, lon: 37.8, deaths: 80245, deathsYear: 2025, total: "369,028–827,000+" },
  {
    id: "gaza", name: "Gaza war", tier: "major", since: 2023, lat: 31.5, lon: 34.47,
    // The yearly figure is the source's for its whole regional row; it only sets the tier.
    deaths: 28111,
    // Ministry daily reports of 5 and 7 December 2026 (74,812 and 74,818).
    total: "74,800+",
    source: { label: "Gaza Health Ministry", url: GAZA_SOURCE_URL },
    note:
      "Palestinians killed in Gaza, as counted by the Gaza Health Ministry. Independent studies put the violent " +
      "toll higher. Part of the wider Arab–Israeli and Iran–Israel wars, which also reach the West Bank, Lebanon and Iran.",
  },
  { id: "sahel", name: "War in the Sahel and Maghreb", tier: "major", since: 2002, lat: 14.1, lon: -1.63, deaths: 24046, deathsYear: 2025, total: "488,500+" },
  { id: "sudan", name: "Sudanese civil wars", tier: "major", since: 1955, lat: 15.5, lon: 32.56, deaths: 21994, deathsYear: 2025, deathsText: "21,994–80,000+", total: "1,521,000+" },
  { id: "myanmar", name: "Myanmar conflict", tier: "major", since: 1948, lat: 21.9, lon: 96.1, deaths: 15917, deathsYear: 2025, total: "214,000+" },
  { id: "yemen", name: "Yemeni civil war", tier: "major", since: 2011, lat: 15.35, lon: 44.2, deaths: 12893, deathsYear: 2026, total: "385,000+" },
  { id: "somalia", name: "Somali civil war", tier: "major", since: 1978, lat: 2.05, lon: 45.32, deaths: 10788, deathsYear: 2025, total: "376,200–1,000,000+" },
  { id: "mexico", name: "Mexican drug war", tier: "major", since: 2006, lat: 24.8, lon: -107.4, deaths: 10767, deathsYear: 2025, deathsText: "8,973–10,767", total: "358,000–417,000" },
  { id: "congo", name: "Congolese conflicts", tier: "major", since: 1960, lat: -1.68, lon: 29.22, deaths: 10000, deathsYear: 2025, deathsText: "7,737–10,000+", total: "219,700+" },
  { id: "syria", name: "Aftermath of the Syrian civil war", tier: "minor", since: 2011, lat: 33.5, lon: 36.3, deaths: 8837, deathsYear: 2025, total: "664,800+" },
  { id: "ethiopia", name: "Ethiopian civil conflicts", tier: "minor", since: 1961, lat: 11.6, lon: 37.4, deaths: 7125, deathsYear: 2026, total: "500,000–616,300+" },
  { id: "iran", name: "Insurgencies in Iran and the 2026 Iran war", tier: "minor", since: 1918, lat: 35.31, lon: 47.0, deaths: 7060, deathsYear: 2026, deathsText: "7,060+", total: "47,900+" },
  { id: "afghanistan", name: "Afghanistan conflicts", tier: "minor", since: 1978, lat: 34.5, lon: 69.2, deaths: 6344, deathsYear: 2026, total: "380,000–2,805,000+" },
  { id: "haiti", name: "Haitian crisis", tier: "minor", since: 2018, lat: 18.54, lon: -72.34, deaths: 4828, deathsYear: 2025, total: "26,300+" },
  { id: "ecuador", name: "Ecuadorian conflict", tier: "minor", since: 1993, lat: -2.2, lon: -79.9, deaths: 4073, deathsYear: 2025, total: "13,000+" },
  { id: "nigeria", name: "Civil conflicts in Nigeria", tier: "minor", since: 1998, lat: 9.9, lon: 8.9, deaths: 3650, deathsYear: 2026, total: "107,300+" },
  // No total: the source's running figure (540+) is lower than its own tally for 2025.
  { id: "venezuela", name: "Venezuelan conflict", tier: "minor", since: 2010, lat: 10.5, lon: -66.9, deaths: 2602, deathsYear: 2025 },
  { id: "colombia", name: "Colombian conflict", tier: "minor", since: 1964, lat: 8.1, lon: -72.8, deaths: 2293, deathsYear: 2025, total: "460,300+" },
  { id: "pakistan", name: "Insurgencies in Pakistan", tier: "minor", since: 1948, lat: 34.0, lon: 71.5, deaths: 2028, deathsYear: 2026, total: "23,100+" },
  { id: "cameroon", name: "Cameroonian conflicts", tier: "minor", since: 2012, lat: 5.96, lon: 10.15, deaths: 1966, deathsYear: 2025, total: "11,000+" },
  { id: "car", name: "Central African Republic civil war", tier: "minor", since: 2012, lat: 4.39, lon: 18.56, deaths: 1276, deathsYear: 2025, total: "16,300+" },
];
