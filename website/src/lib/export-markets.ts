/**
 * Countries we sell to from Dubai (owner 2026-11-29): every African and Middle Eastern country except Iran and Syria
 * (sanctions; see website/content/reports/Dubai IT export markets and SEO.md), on /export with a flag, the main
 * business city and the usual way goods get there from Dubai. Routes are general geography, not quotes: the team
 * confirms freight per order. `focus` marks the markets with the most search interest (the export research).
 */

export type Market = {
  slug: string;
  name: string;
  flag: string;
  region: "Middle East" | "East Africa" | "West Africa" | "Central Africa" | "Southern Africa" | "North Africa" | "Indian Ocean";
  /** Main business city. */
  hub: string;
  /** How goods usually travel from Dubai. */
  route: string;
  focus?: boolean;
};

const m = (slug: string, name: string, flag: string, region: Market["region"], hub: string, route: string, focus = false): Market => ({ slug, name, flag, region, hub, route, focus });

export const MARKETS: Market[] = [
  // Middle East
  m("saudi-arabia", "Saudi Arabia", "🇸🇦", "Middle East", "Riyadh, Jeddah, Dammam", "By road across the border, or sea to Jeddah or Dammam", true),
  m("oman", "Oman", "🇴🇲", "Middle East", "Muscat", "By road from Dubai, usually within days"),
  m("qatar", "Qatar", "🇶🇦", "Middle East", "Doha", "Sea to Hamad Port, or air to Doha"),
  m("bahrain", "Bahrain", "🇧🇭", "Middle East", "Manama", "By road via Saudi Arabia, or air"),
  m("kuwait", "Kuwait", "🇰🇼", "Middle East", "Kuwait City", "By road via Saudi Arabia, or sea to Shuwaikh"),
  m("iraq", "Iraq", "🇮🇶", "Middle East", "Baghdad, Erbil, Basra", "Sea to Umm Qasr, or air to Baghdad or Erbil", true),
  m("jordan", "Jordan", "🇯🇴", "Middle East", "Amman", "Sea to Aqaba, or air to Amman"),
  m("lebanon", "Lebanon", "🇱🇧", "Middle East", "Beirut", "Sea or air to Beirut"),
  m("yemen", "Yemen", "🇾🇪", "Middle East", "Aden", "Sea to Aden, often through a Dubai cargo agent"),
  // East Africa
  m("kenya", "Kenya", "🇰🇪", "East Africa", "Nairobi, Mombasa", "Sea to Mombasa, or air to Nairobi", true),
  m("tanzania", "Tanzania", "🇹🇿", "East Africa", "Dar es Salaam", "Sea to Dar es Salaam, or air", true),
  m("uganda", "Uganda", "🇺🇬", "East Africa", "Kampala", "Sea to Mombasa then by road, or air to Entebbe", true),
  m("ethiopia", "Ethiopia", "🇪🇹", "East Africa", "Addis Ababa", "Sea to Djibouti then by road or rail, or air to Addis Ababa", true),
  m("somalia", "Somalia", "🇸🇴", "East Africa", "Mogadishu, Hargeisa", "Sea to Mogadishu or Berbera, or air", true),
  m("rwanda", "Rwanda", "🇷🇼", "East Africa", "Kigali", "Sea to Mombasa or Dar es Salaam then by road, or air to Kigali"),
  m("burundi", "Burundi", "🇧🇮", "East Africa", "Bujumbura", "Sea to Dar es Salaam then by road"),
  m("south-sudan", "South Sudan", "🇸🇸", "East Africa", "Juba", "Sea to Mombasa then by road, or air to Juba"),
  m("sudan", "Sudan", "🇸🇩", "East Africa", "Khartoum, Port Sudan", "Sea to Port Sudan"),
  m("djibouti", "Djibouti", "🇩🇯", "East Africa", "Djibouti City", "Sea to the Port of Djibouti"),
  m("eritrea", "Eritrea", "🇪🇷", "East Africa", "Asmara", "Sea to Massawa"),
  // West Africa
  m("nigeria", "Nigeria", "🇳🇬", "West Africa", "Lagos, Abuja", "Sea to Lagos (Apapa), or air to Lagos", true),
  m("ghana", "Ghana", "🇬🇭", "West Africa", "Accra", "Sea to Tema, or air to Accra", true),
  m("cote-divoire", "Côte d'Ivoire", "🇨🇮", "West Africa", "Abidjan", "Sea to Abidjan"),
  m("senegal", "Senegal", "🇸🇳", "West Africa", "Dakar", "Sea to Dakar"),
  m("cameroon", "Cameroon", "🇨🇲", "West Africa", "Douala, Yaoundé", "Sea to Douala"),
  m("benin", "Benin", "🇧🇯", "West Africa", "Cotonou", "Sea to Cotonou"),
  m("togo", "Togo", "🇹🇬", "West Africa", "Lomé", "Sea to Lomé"),
  m("guinea", "Guinea", "🇬🇳", "West Africa", "Conakry", "Sea to Conakry"),
  m("sierra-leone", "Sierra Leone", "🇸🇱", "West Africa", "Freetown", "Sea to Freetown"),
  m("liberia", "Liberia", "🇱🇷", "West Africa", "Monrovia", "Sea to Monrovia"),
  m("gambia", "The Gambia", "🇬🇲", "West Africa", "Banjul", "Sea to Banjul"),
  m("guinea-bissau", "Guinea-Bissau", "🇬🇼", "West Africa", "Bissau", "Sea to Bissau"),
  m("cabo-verde", "Cabo Verde", "🇨🇻", "West Africa", "Praia", "Sea or air to Praia"),
  m("mali", "Mali", "🇲🇱", "West Africa", "Bamako", "Sea to Dakar or Abidjan then by road"),
  m("burkina-faso", "Burkina Faso", "🇧🇫", "West Africa", "Ouagadougou", "Sea to Abidjan, Tema or Lomé then by road"),
  m("niger", "Niger", "🇳🇪", "West Africa", "Niamey", "Sea to Cotonou or Lomé then by road"),
  m("mauritania", "Mauritania", "🇲🇷", "West Africa", "Nouakchott", "Sea to Nouakchott"),
  // Central Africa
  m("dr-congo", "DR Congo", "🇨🇩", "Central Africa", "Kinshasa, Lubumbashi", "Sea to Matadi, or to Dar es Salaam for the east"),
  m("congo", "Republic of the Congo", "🇨🇬", "Central Africa", "Brazzaville, Pointe-Noire", "Sea to Pointe-Noire"),
  m("gabon", "Gabon", "🇬🇦", "Central Africa", "Libreville", "Sea to Libreville (Owendo)"),
  m("equatorial-guinea", "Equatorial Guinea", "🇬🇶", "Central Africa", "Malabo, Bata", "Sea to Malabo or Bata"),
  m("chad", "Chad", "🇹🇩", "Central Africa", "N'Djamena", "Sea to Douala then by road"),
  m("central-african-republic", "Central African Republic", "🇨🇫", "Central Africa", "Bangui", "Sea to Douala then by road"),
  m("sao-tome-and-principe", "São Tomé and Príncipe", "🇸🇹", "Central Africa", "São Tomé", "Sea or air to São Tomé"),
  // Southern Africa
  m("south-africa", "South Africa", "🇿🇦", "Southern Africa", "Johannesburg, Cape Town", "Sea to Durban, or air to Johannesburg"),
  m("zimbabwe", "Zimbabwe", "🇿🇼", "Southern Africa", "Harare", "Sea to Beira or Durban then by road, or air to Harare", true),
  m("zambia", "Zambia", "🇿🇲", "Southern Africa", "Lusaka", "Sea to Dar es Salaam or Durban then by road"),
  m("mozambique", "Mozambique", "🇲🇿", "Southern Africa", "Maputo, Beira", "Sea to Maputo or Beira"),
  m("malawi", "Malawi", "🇲🇼", "Southern Africa", "Lilongwe, Blantyre", "Sea to Beira or Dar es Salaam then by road"),
  m("angola", "Angola", "🇦🇴", "Southern Africa", "Luanda", "Sea to Luanda"),
  m("namibia", "Namibia", "🇳🇦", "Southern Africa", "Windhoek", "Sea to Walvis Bay"),
  m("botswana", "Botswana", "🇧🇼", "Southern Africa", "Gaborone", "Sea to Durban or Walvis Bay then by road"),
  m("eswatini", "Eswatini", "🇸🇿", "Southern Africa", "Mbabane, Manzini", "Sea to Durban or Maputo then by road"),
  m("lesotho", "Lesotho", "🇱🇸", "Southern Africa", "Maseru", "Sea to Durban then by road"),
  // North Africa
  m("egypt", "Egypt", "🇪🇬", "North Africa", "Cairo, Alexandria", "Sea to Port Said or Alexandria, or air to Cairo"),
  m("morocco", "Morocco", "🇲🇦", "North Africa", "Casablanca", "Sea to Casablanca or Tanger Med"),
  m("algeria", "Algeria", "🇩🇿", "North Africa", "Algiers", "Sea to Algiers"),
  m("tunisia", "Tunisia", "🇹🇳", "North Africa", "Tunis", "Sea to Radès"),
  m("libya", "Libya", "🇱🇾", "North Africa", "Tripoli, Benghazi", "Sea to Misrata or Benghazi"),
  // Indian Ocean
  m("mauritius", "Mauritius", "🇲🇺", "Indian Ocean", "Port Louis", "Sea or air to Port Louis"),
  m("seychelles", "Seychelles", "🇸🇨", "Indian Ocean", "Victoria", "Air or sea to Victoria"),
  m("madagascar", "Madagascar", "🇲🇬", "Indian Ocean", "Antananarivo", "Sea to Toamasina"),
  m("comoros", "Comoros", "🇰🇲", "Indian Ocean", "Moroni", "Sea or air to Moroni"),
];

export const REGIONS: Market["region"][] = ["Middle East", "East Africa", "West Africa", "Central Africa", "Southern Africa", "North Africa", "Indian Ocean"];

export const marketHref = (slug: string) => `/export#${slug}`;

/** The country's flag picture (public/images/flags, from flagcdn.com, 80px wide): emoji flags do not show on Windows. */
export const flagSrc = (x: Pick<Market, "flag">) => `/images/flags/${[...x.flag].map((c) => String.fromCharCode(c.codePointAt(0)! - 0x1f1e6 + 97)).join("")}.png`;
