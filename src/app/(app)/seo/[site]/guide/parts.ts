/**
 * The SEO guide, in Markdown. "(seo:backlinks)" links to that page of the project being shown, "(guide:internet)" to
 * another part. Facts about Google, Bing, OpenAI and Anthropic were checked in December 2026; the sources are in the text.
 */
export const GUIDE_PARTS = [
  {
    key: "start",
    title: "Start here",
    hint: "What SEO is, the order to work in, and a weekly routine",
    md: `
## What we are trying to do

People find a supplier in three ways now: they search Google or Bing, they ask an AI assistant such as ChatGPT, or they see the name somewhere and look it up. SEO is the work that makes our website the answer in all three.

It comes down to four questions, in this order:

1. **Can they read it?** Search engines and AI must be able to open our pages. If not, nothing else counts.
2. **Is there a page for what people search?** One good page for each thing a buyer looks for.
3. **Is it better than the pages above it?** More useful, more exact, with real prices, stock, photos and experience.
4. **Do others confirm it?** Links, reviews and mentions on other websites. Between two good pages, this decides.

> **Nobody can promise first place.** Google says there is no way to ask or pay for a better ranking. What we can do is the work below, every week, and watch the numbers move.

## How long it takes

| Kind of search | Example | Usual time to page one |
|---|---|---|
| Exact model or part number | hp elitebook 840 g11 price uae | weeks to 3 months |
| A question | laptop warranty uae vs international | 1 to 3 months |
| Business supplier | laptop supplier for companies dubai | 2 to 4 months |
| Big general word | laptops uae | a year or more, with many links and reviews |

So start at the top of the table. Small exact searches bring buyers sooner, and their pages lift the big words later. The times are a rule of thumb and not a promise.

## The first 30 days of a website

| Week | Do this | Where |
|---|---|---|
| 1 | Connect Search Console, add competitors, crawl the site, fix everything red | [Site check](seo:site-check) |
| 1 | Complete the Google Business Profile and ask the last ten customers for a review | [Around the internet](guide:internet) |
| 2 | Look up three competitors and research ten keywords, then put the good ones in the plan | [Look up a site](seo:lookup), [Keyword research](seo:research) |
| 2 | Give every keyword in the plan one page: an old one to improve, or a new one to write | [Keywords](seo:keywords) |
| 3 | Improve the pages that are almost on page one | [Google search](seo:google) |
| 3 | Read our links, find the link gap, send the first ten requests | [Backlinks](seo:backlinks) |
| 4 | Publish two new pages, add the questions buyers ask to AI answers, check rankings | [AI answers](seo:ai-answers), [Rankings](seo:rankings) |

## Every week, about two hours

1. Open the [Overview](seo:) and do the first three lines of **What to do next**.
2. [Google search](seo:google) › **Almost on page one**: pick two and improve their pages.
3. [Google search](seo:google) › **Seen but not clicked**: rewrite two titles and descriptions.
4. Publish or refresh one page from the [Keywords](seo:keywords) calendar.
5. [Backlinks](seo:backlinks) › **To contact**: write to five websites, and note the answer.
6. Ask every customer who received an order this week for a Google review.

## Every month, half a day

1. [Rankings](seo:rankings): which keywords rose or fell? Open the page that fell and compare it with the one that passed us.
2. [Site check](seo:site-check): crawl again if it has not run by itself. Fix what is new and red.
3. [AI answers](seo:ai-answers): who do the assistants name when they do not name us? Get onto the sites they quote.
4. [Backlinks](seo:backlinks) › **New and lost**: thank the new ones, ask about the good ones that went.
5. [Competitors](seo:competitors): what do they rank for that we have no page for?
6. Choose next month's four pages.

Judge the work by one number: **enquiries and orders that came from search and AI**. A page with 20 visits and 3 quotes beats one with 2,000 visits and none.
`,
  },
  {
    key: "screens",
    title: "What each screen is for",
    hint: "The whole SEO app in one table, and what costs money",
    md: `
## The screens

| Screen | The question it answers | Costs |
|---|---|---|
| [Overview](seo:) | How are we doing, and what should I do first? | Free |
| [Google search](seo:google) | What does Google really show us for, and who clicks? | Free |
| [Rankings](seo:rankings) | Where are we for the keywords that matter, and who is above us? | Small, once a week |
| [Keyword research](seo:research) | Is this word worth a page? What else do people type? | About $0.08 a word; Bing free |
| [Keywords](seo:keywords) | Which words are we working on, and with which page? | Free; volumes a few cents |
| [Backlinks](seo:backlinks) | Who links to us, and who should? | About $0.15 a read; Bing and files free |
| [Look up a site](seo:lookup) | Where does that competitor get its visitors? | About $0.07, links $0.08 more |
| [Competitors](seo:competitors) | What do they rank for that we do not? | About $0.06 for each competitor |
| [Site check](seo:site-check) | What is broken on our website? | Up to $0.10 a crawl |
| [AI answers](seo:ai-answers) | Do AI assistants show and recommend us? | Google's AI and visits free; questions about $0.02 an answer |

Each website is its own project. Choose it at the top of the menu; nothing from one project shows in another.

## What happens by itself

- **Every day:** the Google search numbers and Google's AI numbers.
- **Every week:** links from Bing, once it is connected. With **automatic checks** on in the project settings, also the ranking check and the links from DataForSEO, from Monday morning.
- **Every month**, with automatic checks on: the site crawl, the speed test and the AI questions.

You only need the paid buttons when you cannot wait for the next check.

## What costs money, and how it is guarded

Google Search Console, Bing, our own visitor numbers and files you import are free. Everything else is asked from DataForSEO, which charges for each request.

- There is a **budget for the month** and a **limit for the day**. When one is reached, nothing more is sent.
- A button that may cost $0.20 or more **shows its price first**. So does one that was used a short time ago.
- The **same question is paid once**. Asked again soon, it opens the saved answer for nothing.
- At most 200 paid requests go out in an hour, so a mistake cannot run on.
- Only admins see the paid buttons. Everybody with the app can read all results.

An admin sets the limits, and sees where the money went, in SEO › Settings › DataForSEO.

## Why two screens show different numbers

- **Google search** is what really happened: how often Google showed us and our average place, over 28 days and all countries.
- **Rankings** is one look at Google from one country on one day.
- **Searches a month** and the **visits** of a competitor are estimates. Use them to compare, never as exact figures.
- **Links:** Ahrefs, DataForSEO, Bing and Google each read the web themselves, so no two lists are the same. Import an Ahrefs export to add what DataForSEO has not seen.
`,
  },
  {
    key: "research",
    title: "How to research",
    hint: "Keywords, competitors, pages and links, step by step",
    md: `
## Find the words worth a page

1. **Start with what Google already gives us.** [Google search](seo:google) › **Not in the plan** lists searches we are shown for but have not worked on. They are the easiest wins, and free.
2. **Ask the people who talk to buyers.** Write down the words customers use on WhatsApp and the phone. They are often not ours: "server rack price", not "enterprise rack solutions".
3. **Research each word** in [Keyword research](seo:research). Four numbers decide:
   - **Searches a month.** Do not throw away small ones. Ten searches for "50 laptops for school dubai" can be worth more than 5,000 for "laptop".
   - **Difficulty.** Under 30 is within reach for a young website. Over 60 needs many links.
   - **They want.** *Buying* needs a product or category page, *Comparing* a comparison, *Learning* a guide. A guide will not rank for a buying search, however good it is.
   - **Price per click.** Advertisers pay much for a click when those visitors buy.
4. **Look at page one now**, on the same screen. If it shows ten shops, Google wants a shop page. If it shows Amazon, Noon and the brand itself, choose a narrower word.
5. **Open Related and Questions.** Searches with the same results belong on the same page. Questions become the headings of that page.
6. Tick the good ones and press **Add to plan**.

## Give every word one page

In [Keywords](seo:keywords) each word has a page it aims at. Three rules:

- **One subject, one page.** "laptop supplier dubai" and "laptop suppliers in dubai" are one page.
- **Never two pages for one subject.** They compete with each other. [Google search](seo:google) › **Our pages compete** shows where this happens: keep the best page, and redirect or link the other to it.
- **Improve before you write.** A page at position 12 that gets better is faster than a new one from zero.

## Learn from a competitor

1. Open [Look up a site](seo:lookup) and type their address.
2. **Searches** › **New for us**: what brings them visitors and is not in our plan. Tick what we also sell.
3. **Pages**: open their five best. What do they answer that ours do not? Prices, stock, a table, photos, delivery times?
4. **Linking sites**: who talks about them? Directories and magazines among these can list us too.
5. Press **Add as competitor** if they are a real rival. Then [Competitors](seo:competitors) compares them with us, and [Backlinks](seo:backlinks) finds the sites to contact.

Choose competitors by page one and not by size. The small reseller above us for our words teaches more than Amazon does.

## Understand our links

1. [Backlinks](seo:backlinks): press **Read links**, **From Bing**, or **Import file** with an Ahrefs or Search Console export. A link found twice is listed once.
2. Look at **Linking sites** rather than the number of links. One website linking 400 times counts about once.
3. Filter **Broken**: links to a page that no longer exists. Redirect that address to the right page and their value comes back. This is the cheapest link work there is.
4. Filter **Likely spam**: every website has some, and Google ignores most. Leave them, unless we once bought links ourselves.
5. **To contact** › **Find link gap**: sites that link to two or more competitors and not to us. Start with the strongest, and write to a person, not to info@.

## Find out why a page fell

1. [Google search](seo:google) › **Pages**: did it lose its place, or only clicks? Fewer people searching in summer is not a fall.
2. [Rankings](seo:rankings): did one site pass us, or did everybody move? If everybody moved, Google changed something: wait two weeks.
3. Open the page that passed us. Is it newer, more complete, with real prices?
4. [Site check](seo:site-check): is our page broken, slow, or marked noindex?
5. [Google search](seo:google) › **In Google?**: is it still in the index?
6. Refresh the page with new facts. Change its date only when the content really changed.

## Research with Claude

Download a list with **Export** and give it to Claude. Good questions:

- "Group these keywords into pages, one page for each group, and say which kind of page each needs."
- "Here are our page and the three above it. What do they answer that we do not?"
- "Write a short email to this directory, asking to be listed. Our company facts are below."

Check every fact, price and specification before you publish. A wrong model number costs more trust than the page earns.
`,
  },
  {
    key: "google",
    title: "Rank on Google",
    hint: "Technical basics, good pages, trust and maps",
    md: `
## 1. Let Google in

Use [Site check](seo:site-check). Fix in this order:

1. Pages that answer with an error, and links that lead to them.
2. Pages that should be in Google but are marked *noindex*, or blocked in robots.txt.
3. Two addresses with the same content. Choose one and point the other at it (a *canonical* or a redirect).
4. Pages no other page links to. Link to them from a category or a guide.
5. Missing or double titles and headings.
6. Speed on a phone. Google's limits for "good": main content within **2.5 seconds** (LCP), an answer to a tap within **0.2 seconds** (INP), and almost no jumping (CLS **0.1** or less). [Source](https://web.dev/articles/vitals)

After publishing an important page, open Search Console › URL inspection › **Request indexing**. About ten a day is enough.

## 2. Make the page the best answer

| Part | Do | Do not |
|---|---|---|
| Title | The buyer's words first, then what is special: "HP EliteBook 840 G11 in Dubai: price, stock, warranty". About 60 letters | A list of keywords |
| Description | One honest reason to click: price from, delivery, stock. About 150 letters | The same text on every page |
| First lines | Answer the question at once, in 40 to 60 words | A long welcome |
| Headings | The questions people ask, in their words | "Introduction", "Overview" |
| Body | Real prices in AED, stock, part numbers, a comparison table, our own photos, what we learned from projects | Text copied from the manufacturer, which a hundred shops also have |
| Links | Three or more to related products and guides, with words that say what is there | "Click here" |
| Next step | One clear button: ask for a quote, WhatsApp, add to cart | Five buttons |

What helps most is **first-hand experience**: something only we can write. A specification list is the same everywhere. Which model our technicians see come back for repair, and why, is not.

**Long is not better.** Stop when the question is answered.

## 3. Pages a trading company needs

- A page for **each category and brand** we really sell, with stock and prices.
- A page for **each model** people search, with the full specification and part number.
- A page for **each kind of buyer**: schools, clinics, contractors, resellers, export.
- **Comparisons**: "EliteBook or ThinkPad for a company in the UAE".
- **Guides** for questions before buying: warranty, keyboards, licences, minimum order.
- Clear **About, Contact, Delivery, Returns and Warranty** pages with the licence, TRN, address and phone. Buyers look for them before they trust a shop.

Do not make fifty pages that only change the name of the city. Google calls that *doorway* or *scaled content* abuse, and can lower or remove the website for it. [Google's spam rules](https://developers.google.com/search/docs/essentials/spam-policies)

## 4. Structured data

This is a hidden label on the page that says "this is a product, it costs 3,499 AED, it is in stock". It does not lift the ranking by itself. It can add price, stock and stars to our result, and more people click those. Products, articles and company details on zeronixtech.com have it already.

Only label what visitors can see, and never write invented reviews or stars. Google stopped showing question-and-answer (FAQ) results in May 2026, so write questions for readers and not for that.

## 5. Google Maps and the Business Profile

For searches with "near me" or "in Dubai", the map often stands above the websites. Google decides by **relevance, distance and how well known the business is**. [Source](https://support.google.com/business/answer/7091)

1. Verify the profile. Choose the exact main category, then the others that are true.
2. Use the same name, address and phone as on the website and in every directory.
3. Add opening hours, real photos of the office and stock, products, and a post now and then.
4. Ask **every** customer for a review, also the ones who may not be happy. Never buy reviews or give something for them.
5. Answer every review within two days.

[Site check](seo:site-check) › **Google Business Profile** shows how we look there.

## 6. Free places on Google many shops forget

- **Merchant Center:** products in the Shopping tab and in picture results, free.
- **Pictures:** our own photos, with a description that says what is in them.
- **YouTube:** short "which one" and "how to" videos can stand on page one for product searches.

## 7. Do not

- Buy links, swap links in bulk, or publish on "guest post" networks.
- Publish hundreds of AI-written pages that nobody checked.
- Hide text, repeat keywords without sense, or show Google another page than people see.
- Delete or rename pages without a redirect.
- Change everything at once. You will not know what worked.

Coming back from a penalty takes months. What a trick wins lasts weeks.
`,
  },
  {
    key: "engines",
    title: "Bing and other engines",
    hint: "Less work than Google, and it feeds AI",
    md: `
## Why Bing matters

Bing is small as a search engine, but Microsoft Copilot answers from it, and several other engines take their results from it. It is also less crowded, so a page can stand higher there than in Google.

## Do this once

1. Open [Bing Webmaster Tools](https://www.bing.com/webmasters), add the website with **Import from Google Search Console**, and check that the sitemap is there.
2. Settings › API access: make a key, and let an admin save it in SEO › Settings › Bing. Our links and free keyword ideas from Bing then come into this app.
3. Claim **Bing Places** (it can import the Google profile), and **Apple Business Connect** for Apple Maps and Siri.

## What Bing likes

- **One subject on each page**, with the most important facts near the top and said directly. Bing advises this for Copilot too.
- The exact words of the search in the title and the first heading.
- **IndexNow:** our website tells Bing the moment a page is new or changed. zeronixtech.com does this already. Bing, Yandex, Naver and others use it; Google does not.
- No *noarchive* mark on pages we want quoted: it keeps them out of Copilot's answers. [Report on Bing's rules](https://www.searchenginejournal.com/bing-adds-geo-to-official-guidelines-expands-ai-abuse-definitions/568442/)

Bing Webmaster Tools has a report called **AI Performance**. It shows how often Copilot and Bing's AI answers quote us, and for which questions. Other programs cannot read it yet, so look at it there once a month.

## The others

| Engine | Where its results come from | What to do |
|---|---|---|
| DuckDuckGo, Yahoo, Ecosia | Mostly Bing | Nothing more than Bing |
| Yandex (Russia, Central Asia) | Its own | Yandex Webmaster, if we sell there |
| Baidu (China) | Its own, in Chinese | Only with a Chinese website |
| YouTube | Its own | Clear product videos with the search in the title |
| Amazon, Noon and other marketplaces | Their own | Title with brand, model and part number; stock; reviews |
| LinkedIn | Its own | Company and people pages with the words buyers use |
`,
  },
  {
    key: "ai",
    title: "AI assistants",
    hint: "ChatGPT, Google's AI, Copilot, Perplexity and Claude",
    md: `
## How an AI assistant chooses whom to name

When somebody asks "where can I buy 50 laptops in Dubai", the assistant can do two things:

1. It **remembers** names it read often when it was made. This changes slowly, and being talked about on many websites builds it.
2. It **searches the web now**, opens a few pages, and quotes them. This we can influence this month.

So: be found by the search behind it, have a page that answers plainly, and be named on the sites it trusts.

## What Google says about its own AI

Google's guide is clear: ranking in AI Overviews and AI Mode is normal SEO. [Read it](https://developers.google.com/search/docs/fundamentals/ai-optimization-guide)

- The page must be in Google and allowed to show a snippet.
- **Not needed for Google:** an llms.txt file, special labels for AI, cutting the text into small pieces, or rewriting it "for AI".
- **What helps most:** content with our own experience and view, which others cannot copy.

## Let them in

Each assistant has its own reader, and robots.txt says who may come. These bring visitors and must stay allowed:

| Reader | For |
|---|---|
| Googlebot | Google, with AI Overviews and AI Mode |
| Bingbot | Bing and Copilot |
| OAI-SearchBot | ChatGPT's search answers; blocked, we are not in them ([OpenAI](https://developers.openai.com/api/docs/bots)) |
| PerplexityBot | Perplexity ([their page](https://docs.perplexity.ai/docs/resources/perplexity-crawlers)) |
| Claude-SearchBot, Claude-User | Claude ([Anthropic](https://support.claude.com/en/articles/8896518-does-anthropic-crawl-data-from-the-web-and-how-can-site-owners-block-the-crawler)) |

GPTBot and ClaudeBot collect text to train the models. Blocking them does not take us out of the search answers, but the models then learn less about us. zeronixtech.com allows all of these. **Check that a firewall such as Cloudflare does not stop them:** it can block AI readers even when robots.txt allows them.

## Write pages they can quote

1. Say the answer in the first two sentences, with the fact in it: what, where, how much, how fast.
2. Use headings that are real questions.
3. Put numbers in **tables**: prices, specifications, delivery times, minimum order.
4. Name things in full: brand, model, part number, city, country. "It" and "our solution" cannot be quoted.
5. Show who wrote it and when it was last checked.
6. Keep the same facts everywhere: company name, address, phone, what we do.
7. The text must be in the page itself, and not only appear after a click or a script.

## Be named where they look

A study of 75,000 brands found that being **mentioned** on the web, on YouTube above all, goes together with being named by AI. That is a connection and no proof, but it is worth the work for other reasons too. [Ahrefs' study](https://ahrefs.com/blog/ai-brand-visibility-correlations)

[AI answers](seo:ai-answers) › **Sites AI relies on** is our own list: the sites they quoted for our questions. Work through it from the top. Can we be listed there, reviewed there, or interviewed there?

Do not buy fake mentions, post as a customer on Reddit, or hide orders to the AI in a page. Google says seeking fake mentions does not help as it seems, and Bing names hidden orders as abuse.

## Measure it

- **In Google's AI:** how often AI Overviews and AI Mode show our pages, from Google itself. Free. Google does not say for which searches.
- **Visits from AI** (our own shop): which assistant sent people, to which page, and who then contacted us.
- **Do they name us:** we ask ChatGPT, Perplexity, Gemini and Claude the questions our buyers ask. Use 5 to 10 questions with buying in them, and keep them the same so that months can be compared.

The same question gets another answer each time. Look at the trend over three months, and not at one day.
`,
  },
  {
    key: "internet",
    title: "Around the internet",
    hint: "Links, listings, reviews, social and press",
    md: `
## Why it counts

A link or a mention is another website vouching for us. Search engines and AI both use it. Ten links from real businesses and magazines of our trade beat a thousand from link lists.

## Links we can get, easiest first

1. **Our own websites and profiles.** zeronix.ae and zeronixtech.com should link to each other where it helps the reader. Then LinkedIn, Facebook, Instagram, YouTube and the Google profile.
2. **Broken links.** [Backlinks](seo:backlinks) › **Broken**: redirect the address and they count again.
3. **Mentions without a link.** Search Google for "Zeronix" with -site:zeronixtech.com -site:zeronix.ae behind it. Where somebody names us without a link, ask for it.
4. **Partners.** Every brand and distributor with a "where to buy" page where we are registered. These are the strongest links in our trade.
5. **Customers.** Offer a short quote or a case story for their website, with a link.
6. **Business directories** that people really use: Yellow Pages UAE, Connect.ae, Dubai Chamber, trade portals. The same name, address and phone each time.
7. **The link gap.** [Backlinks](seo:backlinks) › **To contact**.
8. **Something worth quoting.** Numbers only we have, such as what business laptops cost in the UAE each month. Journalists and AI assistants quote numbers.
9. **Press and podcasts** of the region. One good story is better than a paid press release on 200 websites.

## An email that gets answers

> Subject: One more supplier for your Dubai IT list
>
> Hello [name], I read your list of IT suppliers in Dubai: [address of their page]. Zeronix is not on it yet. We are licensed in Dubai and supply HP, Lenovo and Dell to companies: [our page]. Would you add us? I can send a short text, photos or prices today.

Short, to a person, about their page, with something for them. Write again once after a week, then stop. Keep the status and the answer in **To contact**.

## Reviews

- Google first. Then the places our buyers look, such as marketplaces and Facebook.
- Ask on the day of delivery, with the link in the message.
- Answer all of them, the bad ones first, politely and with a solution.
- Never write or buy a review. Every platform forbids it, and one found out costs more than ten real ones bring.

## Social media and video

Posts do not lift a ranking directly. They make people search our name, and they bring the first links.

- **LinkedIn:** projects, stock that arrived, lessons from installations. Best for company buyers.
- **YouTube:** one question, one video, three minutes. Put the question in the title, and the page's address in the first line below.
- **Instagram and TikTok:** gaming PCs and unboxing.
- **WhatsApp channel:** stock lists for resellers.

## Do not

- Pay for "1,000 backlinks for $50". Google's rules forbid buying or selling links for ranking. An advertisement is fine when its link is marked *sponsored*.
- Swap links again and again, or comment on blogs for a link.
- Use different names for the company in different places.

## What gets us to the top in each place

| Place | What counts most |
|---|---|
| Google results | The best page for the search, plus links |
| Google Maps | A complete profile, reviews, the right category |
| Google Shopping | Merchant Center with right prices and stock |
| Bing, DuckDuckGo, Copilot | Clear pages with one subject, IndexNow |
| ChatGPT, Perplexity, Claude | Their search readers allowed, quotable facts, mentions on sites they trust |
| YouTube | Videos that answer one question |
| Marketplaces | Exact titles, stock, price, reviews |
`,
  },
] as const;
