import type { Team } from "../engine/types.js";

/** Los 30 equipos de la NBA. `nbaId` es el identificador de NBA.com (para importar datos). */
export const NBA_TEAMS: (Team & { nbaId: number })[] = [
  // Este - Atlántico
  { id: 1, nbaId: 1610612738, abbrev: "BOS", city: "Boston", name: "Celtics", conf: "East", div: "Atlántico", colors: ["#007A33", "#BA9653"] },
  { id: 2, nbaId: 1610612751, abbrev: "BKN", city: "Brooklyn", name: "Nets", conf: "East", div: "Atlántico", colors: ["#000000", "#FFFFFF"] },
  { id: 3, nbaId: 1610612752, abbrev: "NYK", city: "New York", name: "Knicks", conf: "East", div: "Atlántico", colors: ["#006BB6", "#F58426"] },
  { id: 4, nbaId: 1610612755, abbrev: "PHI", city: "Philadelphia", name: "76ers", conf: "East", div: "Atlántico", colors: ["#006BB6", "#ED174C"] },
  { id: 5, nbaId: 1610612761, abbrev: "TOR", city: "Toronto", name: "Raptors", conf: "East", div: "Atlántico", colors: ["#CE1141", "#000000"] },
  // Este - Central
  { id: 6, nbaId: 1610612741, abbrev: "CHI", city: "Chicago", name: "Bulls", conf: "East", div: "Central", colors: ["#CE1141", "#000000"] },
  { id: 7, nbaId: 1610612739, abbrev: "CLE", city: "Cleveland", name: "Cavaliers", conf: "East", div: "Central", colors: ["#860038", "#FDBB30"] },
  { id: 8, nbaId: 1610612765, abbrev: "DET", city: "Detroit", name: "Pistons", conf: "East", div: "Central", colors: ["#C8102E", "#1D42BA"] },
  { id: 9, nbaId: 1610612754, abbrev: "IND", city: "Indiana", name: "Pacers", conf: "East", div: "Central", colors: ["#002D62", "#FDBB30"] },
  { id: 10, nbaId: 1610612749, abbrev: "MIL", city: "Milwaukee", name: "Bucks", conf: "East", div: "Central", colors: ["#00471B", "#EEE1C6"] },
  // Este - Sureste
  { id: 11, nbaId: 1610612737, abbrev: "ATL", city: "Atlanta", name: "Hawks", conf: "East", div: "Sureste", colors: ["#E03A3E", "#C1D32F"] },
  { id: 12, nbaId: 1610612766, abbrev: "CHA", city: "Charlotte", name: "Hornets", conf: "East", div: "Sureste", colors: ["#1D1160", "#00788C"] },
  { id: 13, nbaId: 1610612748, abbrev: "MIA", city: "Miami", name: "Heat", conf: "East", div: "Sureste", colors: ["#98002E", "#F9A01B"] },
  { id: 14, nbaId: 1610612753, abbrev: "ORL", city: "Orlando", name: "Magic", conf: "East", div: "Sureste", colors: ["#0077C0", "#C4CED4"] },
  { id: 15, nbaId: 1610612764, abbrev: "WAS", city: "Washington", name: "Wizards", conf: "East", div: "Sureste", colors: ["#002B5C", "#E31837"] },
  // Oeste - Noroeste
  { id: 16, nbaId: 1610612743, abbrev: "DEN", city: "Denver", name: "Nuggets", conf: "West", div: "Noroeste", colors: ["#0E2240", "#FEC524"] },
  { id: 17, nbaId: 1610612750, abbrev: "MIN", city: "Minnesota", name: "Timberwolves", conf: "West", div: "Noroeste", colors: ["#0C2340", "#78BE20"] },
  { id: 18, nbaId: 1610612760, abbrev: "OKC", city: "Oklahoma City", name: "Thunder", conf: "West", div: "Noroeste", colors: ["#007AC1", "#EF3B24"] },
  { id: 19, nbaId: 1610612757, abbrev: "POR", city: "Portland", name: "Trail Blazers", conf: "West", div: "Noroeste", colors: ["#E03A3E", "#000000"] },
  { id: 20, nbaId: 1610612762, abbrev: "UTA", city: "Utah", name: "Jazz", conf: "West", div: "Noroeste", colors: ["#002B5C", "#F9A01B"] },
  // Oeste - Pacífico
  { id: 21, nbaId: 1610612744, abbrev: "GSW", city: "Golden State", name: "Warriors", conf: "West", div: "Pacífico", colors: ["#1D428A", "#FFC72C"] },
  { id: 22, nbaId: 1610612746, abbrev: "LAC", city: "Los Angeles", name: "Clippers", conf: "West", div: "Pacífico", colors: ["#C8102E", "#1D428A"] },
  { id: 23, nbaId: 1610612747, abbrev: "LAL", city: "Los Angeles", name: "Lakers", conf: "West", div: "Pacífico", colors: ["#552583", "#FDB927"] },
  { id: 24, nbaId: 1610612756, abbrev: "PHX", city: "Phoenix", name: "Suns", conf: "West", div: "Pacífico", colors: ["#1D1160", "#E56020"] },
  { id: 25, nbaId: 1610612758, abbrev: "SAC", city: "Sacramento", name: "Kings", conf: "West", div: "Pacífico", colors: ["#5A2D81", "#63727A"] },
  // Oeste - Suroeste
  { id: 26, nbaId: 1610612742, abbrev: "DAL", city: "Dallas", name: "Mavericks", conf: "West", div: "Suroeste", colors: ["#00538C", "#B8C4CA"] },
  { id: 27, nbaId: 1610612745, abbrev: "HOU", city: "Houston", name: "Rockets", conf: "West", div: "Suroeste", colors: ["#CE1141", "#000000"] },
  { id: 28, nbaId: 1610612763, abbrev: "MEM", city: "Memphis", name: "Grizzlies", conf: "West", div: "Suroeste", colors: ["#5D76A9", "#12173F"] },
  { id: 29, nbaId: 1610612740, abbrev: "NOP", city: "New Orleans", name: "Pelicans", conf: "West", div: "Suroeste", colors: ["#0C2340", "#C8102E"] },
  { id: 30, nbaId: 1610612759, abbrev: "SAS", city: "San Antonio", name: "Spurs", conf: "West", div: "Suroeste", colors: ["#C4CED4", "#000000"] },
];
