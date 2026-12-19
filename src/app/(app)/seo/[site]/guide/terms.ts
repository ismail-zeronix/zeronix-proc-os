/** The word list of the guide: what a word means in one or two plain sentences, and the page of the app that shows it. */
export interface Term {
  term: string;
  means: string;
  /** A page of the project, e.g. "backlinks". */
  page?: string;
  /** Other names people search it by. */
  also?: string;
}

const T = (term: string, means: string, page?: string, also?: string): Term => ({ term, means, page, also });

export const TERMS: { group: string; terms: Term[] }[] = [
  {
    group: "Searches and keywords",
    terms: [
      T("Keyword", "What somebody types into a search engine, from one word to a whole question.", "keywords", "search term, query"),
      T("Searches a month", "About how many times a keyword is typed into Google in one country in an average month. An estimate, best for comparing.", "research", "search volume"),
      T("Difficulty", "How hard it is to reach page one, from 0 (easy) to 100, judged by the links of the pages there now.", "research", "KD, keyword difficulty"),
      T("Price per click", "What advertisers pay Google for one click on this keyword. A high price usually means the visitors buy.", "research", "CPC, cost per click"),
      T("What they want", "The reason behind a search: learning, comparing, buying, or looking for one known website. The page must fit it.", "research", "search intent"),
      T("Long-tail keyword", 'A longer, exact search such as "hp elitebook 840 g11 price dubai". Few searches each, easier to win, and closer to buying.'),
      T("Seed keyword", "The first word you put into a tool to get more ideas from it.", "keywords"),
      T("Cluster", "Keywords about one subject, worked on together: usually one main page and several that support it.", "keywords", "topic cluster, pillar page"),
      T("Branded search", "A search with our name in it. More of these is a sign that people know us.", "google"),
      T("People also ask", "The questions Google shows between its results. Good headings for a page.", "rankings", "PAA"),
      T("Competitor gap", "Keywords that competitors rank for and we do not.", "competitors", "content gap, keyword gap"),
      T("Pages that compete", "Two of our own pages trying to rank for the same search, so neither does well.", "google", "keyword cannibalisation"),
    ],
  },
  {
    group: "Results and numbers",
    terms: [
      T("SEO", "Search engine optimisation: the work that makes a website show up higher in search, without paying for ads."),
      T("SEA", "Paid ads in search engines, such as Google Ads. They stop when the money stops.", undefined, "PPC, SEM"),
      T("Position", "The place of our page in the results; 1 to 10 is page one. Search Console gives the average over many searches, so 8.4 is normal.", "rankings", "rank, ranking"),
      T("Results page", "The page Google shows after a search, with ads, map, pictures, AI answer and normal results.", "research", "SERP"),
      T("Organic", "The normal results and the visits from them, which nobody paid for.", "google"),
      T("Times shown", "How often our page appeared in somebody's results.", "google", "impressions"),
      T("Click rate", "Of 100 times shown, how many were clicked. Low on page one means the title does not convince.", "google", "CTR, click-through rate"),
      T("Featured snippet", "An answer Google copies from one page and shows above the results.", "research", "answer box, position zero"),
      T("Rich result", "A result with more than text: price, stock, stars, pictures. It needs structured data."),
      T("Map results", "The businesses shown with a map for local searches.", "site-check", "local pack"),
      T("Conversion", "A visitor who did what we hoped: sent an enquiry, called, or bought. The number that counts in the end."),
      T("Algorithm update", "Google changed how it ranks. Places can move for two weeks; wait before changing pages.", "rankings", "core update"),
    ],
  },
  {
    group: "Pages and content",
    terms: [
      T("Title", "The blue line in the results and the text in the browser tab. The most important words of a page.", "site-check", "title tag, meta title"),
      T("Description", "The lines under the title in the results. It does not change the place, but it brings clicks.", "site-check", "meta description"),
      T("Main heading", "The big heading on the page. One on each page, saying what the page is about.", "site-check", "H1"),
      T("Thin content", "A page with too little of its own to be useful. Improve it, join it with another, or take it away.", "site-check"),
      T("Double content", "The same text under two addresses, or copied from another website. Google shows only one of them.", "site-check", "duplicate content"),
      T("Experience and trust", "What Google looks for in a good page: first-hand experience, expert knowledge, a good name, and a source you can trust.", undefined, "E-E-A-T"),
      T("Internal link", "A link from one of our pages to another. It shows Google which pages matter.", "site-check"),
      T("Picture description", "Words that say what a picture shows, for blind visitors and for search.", "site-check", "alt text"),
      T("Landing page", "The first page a visitor opens.", "google"),
      T("Evergreen", "Content that stays useful for years, unlike news."),
    ],
  },
  {
    group: "Technical",
    terms: [
      T("Crawl", "A program opens page after page and follows the links, as Google does. Our Site check does the same.", "site-check", "crawler, spider, bot"),
      T("Index", "The list of pages Google knows and can show. A page that is not in it cannot be found.", "google", "indexing, indexed"),
      T("Sitemap", "A file that lists all our pages for search engines.", undefined, "sitemap.xml"),
      T("robots.txt", "A file that says which programs may read which parts of the website. One wrong line can hide everything."),
      T("noindex", "A mark that keeps a page out of search. Right for a cart, wrong for a product.", "site-check"),
      T("Canonical", "A mark that says which address is the real one when several show the same page.", "site-check", "canonical URL"),
      T("Redirect", "Sends visitors and search engines from an old address to a new one. 301 is for good, 302 for a time.", "site-check", "301, 302"),
      T("404", "The answer for a page that does not exist. Links to it are wasted.", "site-check", "broken link, not found"),
      T("Orphan page", "A page no other page links to, so it is hard to find.", "site-check"),
      T("Page speed", "How fast a page is usable, above all on a phone. Good is: main content within 2.5 s (LCP), reaction within 0.2 s (INP), almost no jumping (CLS 0.1 or less).", "site-check", "Core Web Vitals, LCP, INP, CLS, Lighthouse"),
      T("Structured data", 'Hidden labels that tell search engines "this is a product, it costs…".', undefined, "schema, JSON-LD"),
      T("IndexNow", "A free message to Bing and others that a page is new or changed. Google does not use it."),
      T("hreflang", "Marks which page is for which language or country, for example English and Arabic."),
      T("HTTPS", "The safe connection with the lock. Buyers and search engines expect it.", "site-check", "SSL"),
    ],
  },
  {
    group: "Links",
    terms: [
      T("Backlink", "A link from another website to ours. It counts as a recommendation.", "backlinks", "inbound link"),
      T("Linking site", "A website that links to us, counted once however many links it has. The better number to watch.", "backlinks", "referring domain"),
      T("Dofollow", "A normal link, which passes its strength on.", "backlinks"),
      T("Nofollow", 'A link marked as "no recommendation". It brings visitors and mentions, but little strength. Paid links must be marked sponsored.', "backlinks", "sponsored, ugc"),
      T("Link text", 'The words you click on. "HP laptops Dubai" tells Google more than "here", but the same words everywhere look bought.', "backlinks", "anchor text"),
      T("Strength", "How strong a website's own links are, 0 to 100. Each tool has its own scale, and none of them is Google's.", "backlinks", "DR, DA, domain rating, domain authority, rank"),
      T("Spam score", "How much a linking website looks like a link farm, 0 to 100.", "backlinks", "toxic links"),
      T("Link gap", "Sites that link to our competitors and not to us.", "backlinks"),
      T("Outreach", "Writing to other websites to be listed, linked or quoted.", "backlinks", "link building"),
      T("Disavow", "Telling Google to ignore links. Only after a penalty for bought links; otherwise leave it alone."),
    ],
  },
  {
    group: "AI search",
    terms: [
      T("AI Overview", "The answer Google writes above the results, with links to the pages it used.", "ai-answers", "AIO, SGE"),
      T("AI Mode", "Google's chat-like search, where the whole page is an AI answer.", "ai-answers"),
      T("AEO", "Answer engine optimisation: being the source an answer is taken from.", "ai-answers"),
      T("GEO", "Generative engine optimisation: being named and quoted by AI assistants. Mostly good SEO, plus being mentioned elsewhere.", "ai-answers", "AI SEO, AISEO, LLMO"),
      T("Named", "The assistant says our name in its answer.", "ai-answers", "mention"),
      T("Cited", "The assistant links to our website as a source.", "ai-answers", "citation"),
      T("Grounding", "An assistant searches the web and bases its answer on what it finds, instead of on memory.", undefined, "RAG"),
      T("Query fan-out", "The AI turns one question into several searches. A page that answers the side questions too is found more often."),
      T("AI readers", "The programs that read websites for AI: OAI-SearchBot, PerplexityBot and Claude-SearchBot for answers; GPTBot and ClaudeBot for training.", undefined, "AI crawler"),
      T("llms.txt", "A file that sums up a website for AI. Google does not use it; others may. It does no harm."),
    ],
  },
  {
    group: "Local, shops and tools",
    terms: [
      T("Google Business Profile", "Our entry on Google Maps and in local results, with hours, photos and reviews.", "site-check", "GBP, Google My Business"),
      T("Name, address, phone", "They must be the same everywhere, so that search engines are sure it is one business.", undefined, "NAP, local citations"),
      T("Merchant Center", "Where Google gets our products and prices for Shopping, free and paid."),
      T("Product feed", "The file with all products, prices and stock that Merchant Center reads."),
      T("Search Console", "Google's free tool with our real searches, clicks and index problems. This app reads it every day.", "google", "GSC"),
      T("Bing Webmaster Tools", "The same from Bing, also free.", "backlinks"),
      T("Analytics", "Google's tool for what visitors do on the website.", undefined, "GA4"),
      T("DataForSEO", "The paid service behind rankings, volumes, competitors and links in this app."),
      T("Penalty", "Google lowers or removes a website for breaking its rules. Search Console › Manual actions says so.", undefined, "manual action"),
      T("Black hat", "Tricks against the rules, such as bought links, hidden text and copied pages."),
    ],
  },
];
