# UAE (Dubai) re-exports of IT hardware: destination countries, Africa in depth, sanctions risk, trade agreements

Method note (read first). The core numbers come from the UN Comtrade public API, pulled 2026-11-29. The reporter is the UAE (code 784), the flow is re-exports (RX), and the codes are HS 8471, 8473, 8517, 8528 and 8525, plus 6-digit lines. Values are USD (FOB), shown in millions (M).
- **Latest UAE-reported year is 2023.** Comtrade returned no UAE-reported rows for 2024 or 2025.
- **The UAE rows are flagged `isReported=false`.** That means UNSD standardised or estimated them, and the UAE did not submit them directly. Treat them as the best available official figure, not exact customs counts.
- **2024 and 2025 come from "mirror" data only.** That is what importing countries say they bought from the UAE. Mirror data is incomplete: Iraq, Iran (2024-25), Saudi Arabia (partly), Russia, Kazakhstan, Ethiopia, Somalia, Sudan and others did not report. Mirror values are also much lower than UAE figures, because importers usually record country of origin (China and so on), not the UAE as the consigning country.

Query pattern used (UAE as reporter): `https://comtradeapi.un.org/public/v1/preview/C/A/HS?reporterCode=784&period=2023&cmdCode=8471&flowCode=RX&partner2Code=0&motCode=0&customsCode=C00`. The mirror pattern swaps in `partnerCode=784&flowCode=M`. These are cited below as "Comtrade UAE-RX" and "Comtrade mirror".

## Q1. Largest destinations for UAE re-exports of HS 8471 / 8473 / 8517 / 8528 / 8525

### Takeaway
On 2022-2023 Comtrade data, the biggest buyers of UAE-re-exported IT hardware are Gulf neighbours, Iraq and Iran:
- **Saudi Arabia** is No. 1 for computers, networking gear, monitors and cameras.
- **Iraq** is No. 1 for 8517 as a whole, because of phones.
- **Iran** is No. 1 for computer parts.
- **Russia and Central Asia** (Kazakhstan, Uzbekistan, Kyrgyzstan) grew fastest in 2022-23.
- **Egypt** is by far the largest African buyer. Africa takes roughly 10-18% of each HS heading.

### Cited Findings

**HS 8471, computers/laptops/desktops/servers. UAE re-exports to the world: $7,365M (2022), $7,012M (2023)** — [Comtrade UAE-RX 8471 2023](https://comtradeapi.un.org/public/v1/preview/C/A/HS?reporterCode=784&period=2023&cmdCode=8471&flowCode=RX&partner2Code=0&motCode=0&customsCode=C00)
- Top 2023 destinations ($M): Saudi Arabia 1,481.6; China 642.9; Russia 490.5; Iraq 446.2; Kuwait 370.9; Iran 360.5; Egypt 343.2; Qatar 253.9; Uzbekistan 213.4; Oman 210.9; Bahrain 181.0; Kazakhstan 178.8; Turkmenistan 156.6; Jordan 135.6; Azerbaijan 100.8; USA 80.6; Maldives 78.3; Kenya 63.9; Netherlands 61.7; Nigeria 59.5; Kyrgyzstan 59.3; Pakistan 58.0; Somalia 49.5; Türkiye 47.5; Lebanon 45.7 — same source.
- Top 2022 destinations ($M): Saudi Arabia 1,801.7; China 699.6; Egypt 468.0; Iran 459.8; Iraq 430.6; Kuwait 400.1; Qatar 279.5; Russia 263.7; Pakistan 220.4; Oman 180.6 — [Comtrade UAE-RX 8471 2022](https://comtradeapi.un.org/public/v1/preview/C/A/HS?reporterCode=784&period=2022&cmdCode=8471&flowCode=RX&partner2Code=0&motCode=0&customsCode=C00)
- **847130, laptops/portable computers: $4,954M (2022), $4,336M (2023).** Top 2023 destinations ($M): Saudi Arabia 762.7; China 583.5; Russia 392.9; Iraq 318.1; Iran 247.2; Kuwait 232.7; Egypt 208.5; Qatar 156.1; Kazakhstan 131.0; Uzbekistan 129.1; Bahrain 100.4; Oman 92.5; Jordan 83.0; USA 52.0; Nigeria 50.4; Kyrgyzstan 44.4; Azerbaijan 43.0; Kenya 42.9; Somalia 39.4; Belarus 38.3 — [Comtrade UAE-RX 847130 2023](https://comtradeapi.un.org/public/v1/preview/C/A/HS?reporterCode=784&period=2023&cmdCode=847130&flowCode=RX&partner2Code=0&motCode=0&customsCode=C00)
- **847150, processing units (desktops/servers): $1,054M (2023).** Destinations: Saudi Arabia 379.1; Kuwait 63.9; Turkmenistan 57.4; Egypt 56.3; Oman 46.9; Bahrain 43.3; Iraq 39.1; Qatar 32.2; Uzbekistan 27.7; Jordan 24.5; Iran 24.4; Ethiopia 24.0 — [Comtrade UAE-RX 847150 2023](https://comtradeapi.un.org/public/v1/preview/C/A/HS?reporterCode=784&period=2023&cmdCode=847150&flowCode=RX&partner2Code=0&motCode=0&customsCode=C00)
- **847141, all-in-one/desktop systems: $281M (2023).** Saudi Arabia 101.7, then Qatar, Oman, Egypt, Kuwait, Iraq — [Comtrade UAE-RX 847141 2023](https://comtradeapi.un.org/public/v1/preview/C/A/HS?reporterCode=784&period=2023&cmdCode=847141&flowCode=RX&partner2Code=0&motCode=0&customsCode=C00)

**HS 8473, computer parts. $595M (2022), $543M (2023)** — [Comtrade UAE-RX 8473 2023](https://comtradeapi.un.org/public/v1/preview/C/A/HS?reporterCode=784&period=2023&cmdCode=8473&flowCode=RX&partner2Code=0&motCode=0&customsCode=C00)
- Top 2023 destinations ($M): Iran 81.4; Saudi Arabia 62.5; Iraq 31.9; China 25.9; Hong Kong 23.4; Kuwait 21.8; Turkmenistan 20.7; Egypt 20.1; Netherlands 18.7; Azerbaijan 16.3; Kyrgyzstan 15.7; Qatar 15.0; Oman 14.9; Bahrain 13.1; Uzbekistan 11.3; India 9.2; Russia 8.6 — same source.

**HS 8517, telephones and networking. $27,405M (2022), $29,597M (2023)** — [Comtrade UAE-RX 8517 2023](https://comtradeapi.un.org/public/v1/preview/C/A/HS?reporterCode=784&period=2023&cmdCode=8517&flowCode=RX&partner2Code=0&motCode=0&customsCode=C00)
- **Smartphones dominate this heading.** 851713 (smartphones) was $24,749M of the $29,597M in 2023 — [Comtrade UAE-RX 851713 2023](https://comtradeapi.un.org/public/v1/preview/C/A/HS?reporterCode=784&period=2023&cmdCode=851713&flowCode=RX&partner2Code=0&motCode=0&customsCode=C00)
- Top 2023 destinations for all of 8517 ($M): Iraq 4,088.4; China 2,810.8; Iran 2,809.7; Saudi Arabia 2,104.6; Russia 2,094.4; Kazakhstan 1,841.1; Kuwait 1,213.4; USA 1,090.0; Kyrgyzstan 871.0; Qatar 729.4; Libya 716.0; Oman 563.3; Egypt 527.4; Uzbekistan 504.8; Belarus 465.7 — [Comtrade UAE-RX 8517 2023](https://comtradeapi.un.org/public/v1/preview/C/A/HS?reporterCode=784&period=2023&cmdCode=8517&flowCode=RX&partner2Code=0&motCode=0&customsCode=C00)
- **851762, routers/switches/networking: $3,333M (2022), $3,503M (2023).** This is the cleanest networking proxy. Top 2023 destinations ($M): Saudi Arabia 1,076.2; Iraq 373.4; Egypt 291.5; Kuwait 136.2; China 134.0; Qatar 131.4; Russia 125.0; Jordan 107.8; Iran 100.3; Oman 95.8; Bahrain 88.4; Vietnam 85.4; Kazakhstan 85.2; USA 52.3; Nigeria 51.9; Uzbekistan 42.1; Azerbaijan 37.6 — [Comtrade UAE-RX 851762 2023](https://comtradeapi.un.org/public/v1/preview/C/A/HS?reporterCode=784&period=2023&cmdCode=851762&flowCode=RX&partner2Code=0&motCode=0&customsCode=C00)
- **851714, other mobile phones (feature phones): $437M (2023).** This line is heavily African: Kenya 39.6, Tanzania 23.5, Ghana 17.1, Somalia 15.1 and Uganda 15.1 rank 2nd to 8th behind China 122.7 — [Comtrade UAE-RX 851714 2023](https://comtradeapi.un.org/public/v1/preview/C/A/HS?reporterCode=784&period=2023&cmdCode=851714&flowCode=RX&partner2Code=0&motCode=0&customsCode=C00)

**HS 8528, monitors/TVs. $1,219M (2022), $1,071M (2023)** — [Comtrade UAE-RX 8528 2023](https://comtradeapi.un.org/public/v1/preview/C/A/HS?reporterCode=784&period=2023&cmdCode=8528&flowCode=RX&partner2Code=0&motCode=0&customsCode=C00)
- Top 2023 destinations ($M): Iraq 196.7; Saudi Arabia 174.6; Kuwait 84.8; Egypt 75.9; Oman 66.6; Iran 62.1; Qatar 49.2; Bahrain 24.1; Russia 23.9; Pakistan 19.9; Turkmenistan 19.3; China 17.8; Jordan 17.5; Tanzania 12.4; Libya 11.4; Azerbaijan 10.4; Kenya 9.9 — same source.
- **852852, computer monitors only: $295M (2023).** Saudi Arabia 84.2; Egypt 47.7; Iran 20.4; Kuwait 19.6; Iraq 15.6; Qatar 12.6; Jordan 8.6; Oman 6.6; Bahrain 6.0; Uzbekistan 5.6; Russia 5.5 — [Comtrade UAE-RX 852852 2023](https://comtradeapi.un.org/public/v1/preview/C/A/HS?reporterCode=784&period=2023&cmdCode=852852&flowCode=RX&partner2Code=0&motCode=0&customsCode=C00)

**HS 8525, cameras incl. CCTV. $809M (2022), $662M (2023)** — [Comtrade UAE-RX 8525 2023](https://comtradeapi.un.org/public/v1/preview/C/A/HS?reporterCode=784&period=2023&cmdCode=8525&flowCode=RX&partner2Code=0&motCode=0&customsCode=C00)
- Top 2023 destinations ($M): Saudi Arabia 153.8; Iraq 76.4; USA 73.1; Egypt 31.7; Kuwait 29.3; Kazakhstan 20.6; Iran 20.5; Qatar 19.1; Oman 17.6; Singapore 17.3; Turkmenistan 13.0 — same source.
- **Exports (X) differ from re-exports (RX) here.** UAE "exports" of 8525 were $896M in 2023 with Hong Kong No. 1 at $233.4M, while re-exports to Hong Kong were only $6.8M. So that Hong Kong flow is almost entirely non-re-export (domestic/other) trade — [Comtrade UAE-X 8525 2023](https://comtradeapi.un.org/public/v1/preview/C/A/HS?reporterCode=784&period=2023&cmdCode=8525&flowCode=X&partner2Code=0&motCode=0&customsCode=C00)
- **852589, other cameras (where CCTV/IP cameras fall under HS2022): $40M (2022), $102M (2023).** Saudi Arabia 29.8; Iraq 7.4; Kuwait 6.9; Hong Kong 6.7; Oman 5.8; Egypt 5.2 — [Comtrade UAE-RX 852589 2023](https://comtradeapi.un.org/public/v1/preview/C/A/HS?reporterCode=784&period=2023&cmdCode=852589&flowCode=RX&partner2Code=0&motCode=0&customsCode=C00)

**Re-exports are almost all of UAE trade in these goods.** For 8471, re-exports were $7,012M of $7,237M total exports in 2023 (about 97%). For 8473, 8517 and 8528 the share is about 97-100%. Dubai's IT trade in these codes is essentially re-export — [Comtrade UAE-X 8471 2023](https://comtradeapi.un.org/public/v1/preview/C/A/HS?reporterCode=784&period=2023&cmdCode=8471&flowCode=X&partner2Code=0&motCode=0&customsCode=C00)

**Combined five-heading totals, 2023 vs 2022 ($M, UAE-RX).**

| Country | 2023 | 2022 | Change |
|---|---|---|---|
| Iraq | 4,839 | 4,552 | +6% |
| Saudi Arabia | 3,977 | 4,728 | -16% |
| China | 3,509 | 3,367 | +4% |
| Iran | 3,334 | 3,920 | -15% |
| Russia | 2,621 | 1,808 | +45% |
| Kazakhstan | 2,052 | 373 | +450%, mostly phones |
| Kuwait | 1,720 | 1,554 | +11% |
| USA | 1,251 | 1,067 | +17% |
| Qatar | 1,067 | 961 | +11% |
| Egypt | 998 | 1,484 | -33% |
| Kyrgyzstan | 957 | 950 | +1% |
| Oman | 873 | 722 | +21% |
| Libya | 751 | 553 | +36% |
| Uzbekistan | 746 | 365 | +104% |

Source: computed from the Comtrade UAE-RX series above (2022 and 2023 queries per HS code).

**2024-2025 mirror check** (what importers recorded from the UAE, HS 8471, $M):

| Importer | 2023 | 2024 | 2025 |
|---|---|---|---|
| Oman | 186 | 185 | 216 |
| USA | 61 | 52 | 70 |
| Kuwait | not reported | 32.5 | 55.1 |
| Netherlands | 42.5 | 33.1 | 49.2 |
| Uzbekistan | 26.1 | 27.1 | 33.8 |
| Hong Kong | 10.2 | 15.6 | 27.8 |
| Pakistan | 18.0 | 22.8 | 23.4 |
| Georgia | 12.1 | 13.5 | 21.3 |
| Zimbabwe | 13.9 | 17.1 | 15.6 |
| Angola | 4.3 | 5.1 | 10.4 |
| Rwanda | 6.5 | 4.4 | 10.2 |

Iran reported $607.5M for 2023 and nothing for 2024-25 — [Comtrade mirror 8471 2025](https://comtradeapi.un.org/public/v1/preview/C/A/HS?partnerCode=784&period=2025&cmdCode=8471&flowCode=M&partner2Code=0&motCode=0&customsCode=C00); [2024](https://comtradeapi.un.org/public/v1/preview/C/A/HS?partnerCode=784&period=2024&cmdCode=8471&flowCode=M&partner2Code=0&motCode=0&customsCode=C00)

**Mirror check for networking (851762, $M):**

| Importer | 2023 | 2024 | 2025 |
|---|---|---|---|
| Oman | 100.0 | 96.1 | 117.3 |
| Kuwait | not reported | 5.0 | 24.8 |
| Hong Kong | 13.3 | 15.4 | 22.6 |
| Netherlands | 23.0 | 20.8 | 22.1 |
| Uzbekistan | 7.2 | 1.8 | 10.7 |
| Tanzania | 0.8 | 1.0 | 7.7 |
| Senegal | 2.7 | 2.6 | 5.7 |
| Egypt | 9.4 | 4.8 | 4.1 |

Source: [Comtrade mirror 851762 2025](https://comtradeapi.un.org/public/v1/preview/C/A/HS?partnerCode=784&period=2025&cmdCode=851762&flowCode=M&partner2Code=0&motCode=0&customsCode=C00)

**Older qualitative context.** Older trade-press coverage (around 2011) cited IDC: up to 60% of PC monitors shipped into the UAE were re-exported. Traditional destinations were Iran, Iraq, Jordan, Egypt, Kenya and the CIS. PC re-export destinations named were Iran, Iraq, Pakistan, the CIS and parts of Africa. This is dated but consistent with the 2023 data — [The National](https://thenationalnews.com/business/electronics-re-exports-on-their-way-down-in-dubai-1.67905)

**H1 2024.** UAE re-exports reached AED 345.1bn, up 2.7% year on year. Telephones and diamonds led growth among the top-10 partners, and Kazakhstan entered the leading re-export partners on telephone re-exports — [Middle East Briefing](https://www.middleeastbriefing.com/news/uaes-non-oil-foreign-trade-soars-to-record-us381-billion-in-h1-2024/)

**2025.** UAE non-oil foreign trade rose 26% to over $1 trillion, and non-oil exports rose 45% to AED 813bn — [The National, Feb 2026](https://www.thenationalnews.com/business/economy/2026/02/03/uae-signs-trade-deal-with-democratic-republic-of-congo/)

### Inferences
- **For a B2B IT trader, 847130 + 847150 + 851762 + 852852 + 852589 is the relevant basket.** Phones (851713) distort 8517 rankings (Iraq, Iran, Kazakhstan, Kyrgyzstan, Maldives, Libya are largely phone markets).
- **On the B2B basket, rank by target-ability:**
  - Tier 1: Saudi Arabia, Iraq, Kuwait, Egypt, Qatar, Oman, Bahrain.
  - Tier 2: Uzbekistan, Kazakhstan, Jordan, Turkmenistan, Azerbaijan.
  - Tier 3 (Africa): Nigeria, Kenya, Ethiopia, Somalia/Djibouti, Tanzania.
  - Iran and Russia rank high on volume but are not targetable (see Q4).
- **Mirror figures are far below UAE figures.** For example, the UAE says it sent $64M of 8471 to Kenya in 2023, while Kenya records $4.2M "from UAE". UAE-side data is the better gauge of the Dubai channel; mirror data is only useful for direction of change in 2024-25.

### Gaps
- No UAE-reported Comtrade data for 2024 or 2025 was available as of 2026-11-29. ITC Trade Map or OEC/BACI may have 2024 estimates, but the OEC page did not render via fetch.
- Dubai Customs/Dubai Chamber publish emirate-level totals but not HS-by-country tables publicly; none were found.
- The "isReported=false" flag means the UAE series is UNSD-standardised. I could not confirm the exact estimation method.

## Q2. Africa: ranking and growth

### Takeaway
In 2023, Africa took about $864M of UAE 8471 re-exports (12.3%), $505M of networking 851762 (14%), $142M of 847150 and $75M of monitors 852852.
- **Egypt is in a league of its own** (about $1.0bn across the five headings in 2023, though down 33% from 2022).
- **Second tier:** Libya (mostly phones), South Africa, Somalia, Kenya and Nigeria (about $250-260M each).
- **Third tier:** Tanzania, Senegal, Ghana, Ethiopia, Djibouti.
- **Growing 2022→2023:** Tanzania (+65%), Ghana (+41%), Libya (+36%), Congo-Brazzaville (+36%), Morocco (+26%), Angola (+24%), Algeria (+17%), Côte d'Ivoire (+16%), DR Congo (+13%).
- **Falling 2022→2023:** Kenya (-31%), Sudan (-59%, war), Djibouti (-22%), Rwanda (-18%).

### Cited Findings

**Africa's share of UAE re-exports by heading** (computed from Comtrade UAE-RX by summing ~50 African partners):

| Heading | 2022 | 2023 |
|---|---|---|
| 8471 | $1,061M (14.4%) | $864M (12.3%) |
| 8473 | $94M (15.8%) | $66M (12.1%) |
| 8517 | $3,177M (11.6%) | $2,996M (10.1%) |
| 8528 | $246M (20.2%) | $194M (18.2%) |
| 8525 | $105M (12.9%) | $69M (10.4%) |

Source: [Comtrade UAE-RX 8471 2023](https://comtradeapi.un.org/public/v1/preview/C/A/HS?reporterCode=784&period=2023&cmdCode=8471&flowCode=RX&partner2Code=0&motCode=0&customsCode=C00)

**Africa ranking, all five headings combined** (UAE-RX, $M). Column abbreviations: 8471 '23 = computers 2023; 8517 '23 = phones and networking 2023 (of which 851762 is networking); 8528 '23 = monitors/TVs 2023.

| Rank | Country | 8471 '23 | 8517 '23 | 851762 '23 | 8528 '23 | Total 2022 | Total 2023 | Change |
|---|---|---|---|---|---|---|---|---|
| 1 | Egypt | 343.2 | 527.4 | 291.5 | 75.9 | 1,484.0 | 998.2 | -33% |
| 2 | Libya | 18.8 | 716.0 | 11.2 | 11.4 | 553.4 | 750.7 | +36% |
| 3 | South Africa | 18.5 | 235.2 | 6.2 | 2.1 | 248.4 | 264.0 | +6% |
| 4 | Somalia | 49.5 | 204.6 | n/a | 3.3 | 286.7 | 260.9 | -9% |
| 5 | Kenya | 63.9 | 166.2 | 11.7 | 9.9 | 360.9 | 248.8 | -31% |
| 6 | Nigeria | 59.5 | 181.2 | 51.9 | 4.3 | 275.9 | 248.5 | -10% |
| 7 | Tanzania | 23.3 | 138.3 | 22.6 | 12.4 | 107.0 | 176.8 | +65% |
| 8 | Senegal | 12.4 | 87.5 | 5.8 | 5.3 | 123.3 | 106.9 | -13% |
| 9 | Ghana | 16.0 | 75.7 | n/a | 4.9 | 71.3 | 100.3 | +41% |
| 10 | Ethiopia | 40.7 | 47.4 | 13.4 | 6.1 | 89.4 | 96.6 | +8% |
| 11 | Djibouti | 36.2 | 39.6 | n/a | 4.5 | 106.7 | 82.9 | -22% |
| 12 | Togo | 4.6 | 77.6 | n/a | 0.4 | 118.6 | 82.7 | -30% |
| 13 | Morocco | 7.9 | 48.3 | 6.2 | 2.8 | 52.0 | 65.5 | +26% |
| 14 | Uganda | 17.8 | 41.9 | n/a | 1.2 | 66.7 | 62.1 | -7% |
| 15 | Sudan | 12.1 | 37.3 | n/a | 1.3 | 129.7 | 53.5 | -59% |
| 16 | Algeria | 27.1 | 15.6 | 5.2 | 6.6 | 44.3 | 52.0 | +17% |
| 17 | Zimbabwe | 3.1 | 40.3 | n/a | 2.5 | 37.5 | 48.5 | +29% |
| 18 | Zambia | 8.1 | 21.0 | n/a | 3.9 | 32.7 | 34.9 | +7% |
| 19 | DR Congo | 16.4 | 11.4 | n/a | 3.4 | 28.9 | 32.7 | +13% |
| 20 | Angola | 3.4 | 25.6 | 10.8 | 0.6 | 24.4 | 30.4 | +24% |
| 21 | Côte d'Ivoire | 13.8 | 10.4 | 6.0 | 4.0 | 25.1 | 29.2 | +16% |
| 22 | Rwanda | 9.5 | 13.5 | 6.4 | 2.0 | 31.2 | 25.7 | -18% |
| 23 | Congo (Brazzaville) | 6.0 | 11.6 | n/a | 2.6 | 17.5 | 23.7 | +36% |
| 24 | Mauritius | 10.8 | 9.3 | n/a | 1.1 | 20.7 | 22.3 | +8% |
| — | Cameroon | 2.3 | 10.8 | n/a | 3.3 | 18.3 | 17.0 | -7% |
| — | Mozambique | 4.5 | 6.5 | n/a | 1.8 | 14.0 | 14.9 | +6% |
| — | South Sudan | 0.1 | 0.1 | n/a | 0.0 | 0.1 | 0.3 | tiny |

Sources: [Comtrade UAE-RX 8471 2022](https://comtradeapi.un.org/public/v1/preview/C/A/HS?reporterCode=784&period=2022&cmdCode=8471&flowCode=RX&partner2Code=0&motCode=0&customsCode=C00), [8517 2023](https://comtradeapi.un.org/public/v1/preview/C/A/HS?reporterCode=784&period=2023&cmdCode=8517&flowCode=RX&partner2Code=0&motCode=0&customsCode=C00), [851762 2023](https://comtradeapi.un.org/public/v1/preview/C/A/HS?reporterCode=784&period=2023&cmdCode=851762&flowCode=RX&partner2Code=0&motCode=0&customsCode=C00), [8528 2023](https://comtradeapi.un.org/public/v1/preview/C/A/HS?reporterCode=784&period=2023&cmdCode=8528&flowCode=RX&partner2Code=0&motCode=0&customsCode=C00)

**Africa by product line, 2023 ($M).** These lines best match a business-IT catalogue.

Laptops (847130), Africa total $511M:

| Country | 2023 | 2022 |
|---|---|---|
| Egypt | 208.5 | 290.6 |
| Nigeria | 50.4 | 24.3 |
| Kenya | 42.9 | 61.7 |
| Somalia | 39.4 | 80.5 |
| Djibouti | 31.5 | 57.1 |
| Libya | 13.8 | — |
| Tanzania | 12.7 | — |
| Ethiopia | 9.6 | — |
| DR Congo | 9.0 | — |
| Uganda | 8.8 | — |
| Senegal | 8.4 | — |
| Mauritius | 7.9 | — |
| Côte d'Ivoire | 7.7 | — |
| South Africa | 7.4 | 32.2 |

Source: [Comtrade UAE-RX 847130 2023](https://comtradeapi.un.org/public/v1/preview/C/A/HS?reporterCode=784&period=2023&cmdCode=847130&flowCode=RX&partner2Code=0&motCode=0&customsCode=C00)

- **Processing units (847150), Africa $142M:** Egypt 56.3; Ethiopia 24.0 (a notable desktop/server market); Algeria 8.6; Kenya 8.5; Tanzania 5.6; Uganda 5.3; Ghana 3.5; Rwanda 3.0; Nigeria 2.9 — [Comtrade UAE-RX 847150 2023](https://comtradeapi.un.org/public/v1/preview/C/A/HS?reporterCode=784&period=2023&cmdCode=847150&flowCode=RX&partner2Code=0&motCode=0&customsCode=C00)
- **Networking (851762), Africa $505M, up from $358M in 2022 (+41%):** Egypt 291.5; Nigeria 51.9 (up from 28.8); Tanzania 22.6 (up from 11.0); Ethiopia 13.4; Kenya 11.7; Libya 11.2; Angola 10.8; Niger 10.3; Rwanda 6.4; Morocco 6.2; South Africa 6.2; Côte d'Ivoire 6.0; Senegal 5.8 — [Comtrade UAE-RX 851762 2023](https://comtradeapi.un.org/public/v1/preview/C/A/HS?reporterCode=784&period=2023&cmdCode=851762&flowCode=RX&partner2Code=0&motCode=0&customsCode=C00)
- **Monitors (852852), Africa $75M:** Egypt 47.7; Algeria 4.9; Ethiopia 3.9; Kenya 3.1; Ghana 2.0; Côte d'Ivoire 1.7; Tanzania 1.4 — [Comtrade UAE-RX 852852 2023](https://comtradeapi.un.org/public/v1/preview/C/A/HS?reporterCode=784&period=2023&cmdCode=852852&flowCode=RX&partner2Code=0&motCode=0&customsCode=C00)
- **Cameras/CCTV (852589), Africa about $9M:** Egypt 5.2; Nigeria 0.7; Kenya 0.5. Africa is a small market for UAE-routed CCTV, likely because CCTV ships direct from China — [Comtrade UAE-RX 852589 2023](https://comtradeapi.un.org/public/v1/preview/C/A/HS?reporterCode=784&period=2023&cmdCode=852589&flowCode=RX&partner2Code=0&motCode=0&customsCode=C00)
- **Feature phones (851714), Africa $163M of $437M:** Kenya 39.6; Tanzania 23.5; Ghana 17.1; Somalia 15.1; Uganda 15.1 — [Comtrade UAE-RX 851714 2023](https://comtradeapi.un.org/public/v1/preview/C/A/HS?reporterCode=784&period=2023&cmdCode=851714&flowCode=RX&partner2Code=0&motCode=0&customsCode=C00)

**2024-25 mirror trend, African importers' own records of imports from the UAE ($M).**

HS 8471:

| Importer | 2023 | 2024 | 2025 |
|---|---|---|---|
| Zimbabwe | 13.9 | 17.1 | 15.6 |
| Angola | 4.3 | 5.1 | 10.4 |
| Rwanda | 6.5 | 4.4 | 10.2 |
| Tanzania | 9.9 | 9.8 | 8.2 |
| Kenya | 4.2 | 4.9 | 4.6 |
| Mozambique | 1.3 | 1.9 | 2.5 |
| South Africa | 0.5 | 0.8 | 2.1 |
| Nigeria | 15.7 | 12.5 | 1.5 (may be partial-year reporting) |
| Egypt | 28.2 | 16.9 | 5.2 |

Source: [Comtrade mirror 8471 2025](https://comtradeapi.un.org/public/v1/preview/C/A/HS?partnerCode=784&period=2025&cmdCode=8471&flowCode=M&partner2Code=0&motCode=0&customsCode=C00)

HS 8517:

| Importer | 2023 | 2024 | 2025 |
|---|---|---|---|
| Senegal | 26.9 | 18.3 | 41.7 |
| Tanzania | 9.0 | 7.6 | 15.3 |
| Angola | 8.4 | 8.1 | 11.5 |
| Ghana | 2.9 | 9.3 | 7.8 |
| Zambia | 4.5 | 3.7 | 6.8 |
| South Africa | 2.4 | 4.7 | 5.6 |
| Kenya | 3.1 | 2.0 | 4.1 |

Source: [Comtrade mirror 8517 2025](https://comtradeapi.un.org/public/v1/preview/C/A/HS?partnerCode=784&period=2025&cmdCode=8517&flowCode=M&partner2Code=0&motCode=0&customsCode=C00)

- **Mirror HS 8528, DR Congo:** 1.4 (2023), 0.7 (2024), 4.2 (2025) — [Comtrade mirror 8528 2025](https://comtradeapi.un.org/public/v1/preview/C/A/HS?partnerCode=784&period=2025&cmdCode=8528&flowCode=M&partner2Code=0&motCode=0&customsCode=C00)
- **Countries with no mirror data for 2024 or 2025:** Ethiopia, Djibouti, Somalia, Sudan, Libya, Cameroon and Burundi — same mirror sources.
- **Dubai Chamber members' data:** African markets ranked third, with 10% of members' exports and re-exports, worth AED 30.9bn. The search snippet did not show the period — [Dubai Chamber](https://dubaichambercommerce.com/e/dcc_news_detailed_page/29577/2215949)
- **Total UAE exports of electrical and electronic equipment (HS 85) to South Africa: $2.47bn in 2024.** This is broader than IT hardware and includes all HS 85 — [Trading Economics](https://tradingeconomics.com/united-arab-emirates/exports/south-africa/electrical-electronic-equipment)

### Inferences
- **Recommended Africa priority for country pages, on volume x B2B fit x growth:**
  1. Egypt
  2. Nigeria (fast-growing laptops and networking)
  3. Kenya (the East Africa hub: large laptops, phones and desktops, though 2023 dipped)
  4. Ethiopia (unusually strong in desktops/servers 847150)
  5. Tanzania (fastest-growing large market: networking doubled, monitors $12.4M)
  6. Somalia + Djibouti (laptop re-export corridors; Djibouti likely re-routes to Ethiopia)
  7. Ghana (+41%)
  8. Uganda, Rwanda, DR Congo, Angola (growing), Côte d'Ivoire, Senegal
  9. South Africa: big in phones but small in laptops through the UAE (it buys direct from OEM distributors).
- **Libya, Togo, Senegal, Somalia, Kenya and Tanzania** are large partly because of phone flows. Their B2B IT size is smaller than the five-heading totals suggest.
- **Djibouti and Somalia numbers likely include onward trade** to Ethiopia, Somaliland and the Horn. This is an inference from geography and the small size of their domestic markets.

### Gaps
- No 2024-2025 UAE-reported country breakdown is available. The growth calls rest on 2022→2023 only, plus partial mirror data.
- South Sudan shows near-zero direct UAE re-exports. Its trade likely routes via Kenya or Uganda, but this is unverified.
- I found no Dubai Customs or Dubai Chamber breakdown of electronics re-exports by African country.

## Q3. Outside Africa: which markets matter most

### Takeaway
Outside Africa, the B2B IT volume is in:
1. **The GCC:** Saudi Arabia (the single largest market for laptops, desktops, networking, monitors and CCTV), Kuwait, Qatar, Oman, Bahrain.
2. **Iraq:** the largest overall, phones-heavy but also No. 2 for networking.
3. **Central Asia:** Uzbekistan, Kazakhstan, Turkmenistan, Kyrgyzstan, all fast-growing.
4. **The Caucasus:** Azerbaijan (+243%) and Georgia.
5. **Jordan and the Maldives.**

Pakistan, India, Bangladesh and Sri Lanka are small buyers of UAE-routed IT. Afghanistan more than doubled (+124%), and Yemen is tiny ($14M).

### Cited Findings

**Five-heading totals, 2023 vs 2022 ($M, UAE-RX).** Column abbreviations: 8471 '23 = computers 2023; 851762 = networking 2023.

| Country | 8471 '23 | 851762 '23 | 2022 total | 2023 total | Change |
|---|---|---|---|---|---|
| Iraq | 446.2 | 373.4 | 4,552 | 4,839 | +6% |
| Saudi Arabia | 1,481.6 | 1,076.2 | 4,728 | 3,977 | -16% |
| Iran | 360.5 | 100.3 | 3,920 | 3,334 | -15% |
| Russia | 490.5 | 125.0 | 1,808 | 2,621 | +45% |
| Kazakhstan | 178.8 | 85.2 | 373 | 2,052 | +450% |
| Kuwait | 370.9 | 136.2 | 1,554 | 1,720 | +11% |
| Qatar | 253.9 | 131.4 | 961 | 1,067 | +11% |
| Kyrgyzstan | 59.3 | 29.2 | 950 | 957 | +1% |
| Oman | 210.9 | 95.8 | 722 | 873 | +21% |
| Uzbekistan | 213.4 | 42.1 | 365 | 746 | +104% |
| Bahrain | 181.0 | 88.4 | 501 | 578 | +15% |
| Belarus | 39.9 | n/a | 63 | 510 | +714% |
| Azerbaijan | 100.8 | 37.6 | 135 | 463 | +243% |
| Jordan | 135.6 | 107.8 | 530 | 445 | -16% |
| Turkmenistan | 156.6 | n/a | 692 | 389 | -44% |
| Maldives | 78.3 | n/a | 1,063 | 345 | -68% |
| Afghanistan | 35.7 | n/a | 149 | 335 | +124% |
| India | 44.6 | n/a | 380 | 289 | -24% |
| Pakistan | 58.0 | n/a | 441 | 244 | -45% |
| Georgia | 1.7 | n/a | 174 | 204 | +17% |
| Armenia | 16.5 | n/a | 305 | 96 | -69% |
| Nepal | 29.0 | n/a | 29 | 32 | — |
| Yemen | 4.6 | n/a | 7 | 14 | — |
| Tajikistan | 2.1 | n/a | 12 | 11 | — |
| Sri Lanka | 3.2 | n/a | 9 | 9 | — |
| Bangladesh | 2.5 | n/a | 4 | 6 | — |
| Syria | 0.1 | n/a | 3 | 0.7 | — |

Notes on the table:
- Kazakhstan's 2023 jump to $1,841M of 8517 is mostly phones.
- Kyrgyzstan is phones-heavy ($839M of smartphones).
- Iran and Russia are discussed under Q4.

Sources: [Comtrade UAE-RX 8471 2023](https://comtradeapi.un.org/public/v1/preview/C/A/HS?reporterCode=784&period=2023&cmdCode=8471&flowCode=RX&partner2Code=0&motCode=0&customsCode=C00); [8517 2023](https://comtradeapi.un.org/public/v1/preview/C/A/HS?reporterCode=784&period=2023&cmdCode=8517&flowCode=RX&partner2Code=0&motCode=0&customsCode=C00); [851762 2023](https://comtradeapi.un.org/public/v1/preview/C/A/HS?reporterCode=784&period=2023&cmdCode=851762&flowCode=RX&partner2Code=0&motCode=0&customsCode=C00); [2022 series](https://comtradeapi.un.org/public/v1/preview/C/A/HS?reporterCode=784&period=2022&cmdCode=8471&flowCode=RX&partner2Code=0&motCode=0&customsCode=C00)

**Product-line notes:**
- **Saudi Arabia** was the No. 1 destination for laptops (847130, $762.7M in 2023), desktops/servers (847150, $379.1M), all-in-ones (847141, $101.7M), networking (851762, $1,076M), monitors (852852, $84.2M) and CCTV-type cameras (852589, $29.8M) — [Comtrade UAE-RX 851762 2023](https://comtradeapi.un.org/public/v1/preview/C/A/HS?reporterCode=784&period=2023&cmdCode=851762&flowCode=RX&partner2Code=0&motCode=0&customsCode=C00)
- **Turkmenistan** was No. 3 for 847150 desktops/servers ($57.4M) and No. 3 for 847180 other computer units ($28.7M) in 2023 — [Comtrade UAE-RX 847150 2023](https://comtradeapi.un.org/public/v1/preview/C/A/HS?reporterCode=784&period=2023&cmdCode=847150&flowCode=RX&partner2Code=0&motCode=0&customsCode=C00)
- **Oman** (mirror) reported imports from the UAE of 8471 at $216M and 851762 at $117M in 2025, both up on 2024 — [Comtrade mirror 8471 2025](https://comtradeapi.un.org/public/v1/preview/C/A/HS?partnerCode=784&period=2025&cmdCode=8471&flowCode=M&partner2Code=0&motCode=0&customsCode=C00)
- **Kuwait** (mirror) reported 8471 imports from the UAE of $32.5M in 2024 and $55.1M in 2025 — same source.
- **Uzbekistan** (mirror) reported 8471 imports of $26.1M (2023), $27.1M (2024) and $33.8M (2025) — same source.
- **Georgia** (mirror) reported 8471 imports of $12.1M (2023), $13.5M (2024) and $21.3M (2025) — same source.
- **Pakistan** (mirror) reported 8471 imports of $18.0M (2023), $22.8M (2024) and $23.4M (2025) — same source.
- **Kazakhstan's 2024 entry into the leading re-export partners** was driven by telephone devices — [Middle East Briefing](https://www.middleeastbriefing.com/news/uaes-non-oil-foreign-trade-soars-to-record-us381-billion-in-h1-2024/)

### Inferences
- **Highest-value non-African country pages for a B2B IT trader:** Saudi Arabia, Iraq, Kuwait, Qatar, Oman, Bahrain, Jordan, Uzbekistan, Kazakhstan, Turkmenistan, Azerbaijan, Georgia, Maldives.
- **Pakistan, India, Bangladesh and Sri Lanka** have small UAE-routed IT volumes (Pakistan's 8471 fell from $220M to $58M in 2023). They are lower priority, except maybe Pakistan as a growing mirror trend.
- **Afghanistan** is growing but carries Taliban-related sanctions and payment risk (see Q4). Treat it with caution.
- **Some Central Asia / Caucasus / Belarus growth is consistent with Russia diversion patterns.** The 2022→23 jumps (Belarus +714%, Azerbaijan +243%, Kazakhstan +450%, Uzbekistan +104%, Kyrgyzstan's large phone flows) match the diversion route Western authorities flag. Kazakhstan, Kyrgyzstan and Armenia pages may still be legitimate, but they need strong KYC/end-use controls. This is an inference, not a finding about specific traders.

### Gaps
- No 2024-25 UAE-side data exists for Iraq or Saudi Arabia, and neither reported mirror data in a usable way. So the 2024-25 trend for the two largest markets is unknown.

## Q4. Sanctioned or export-controlled destinations: which not to target publicly

### Takeaway
Do NOT publicly target Iran, Russia, Belarus, Syria, North Korea or Crimea/occupied Ukraine. Use extreme caution with Sudan, South Sudan, Yemen, Afghanistan, Somalia, Libya and DR Congo, which carry UN arms embargoes, targeted sanctions and conflict-zone dual-use rules.
- Iran (No. 4) and Russia (No. 5) are among the UAE's largest IT re-export destinations by value. US/EU enforcement against UAE intermediaries for exactly this trade continued through 2025-2026: BIS Entity List additions, OFAC SDN designations, EU listings in the 15th, 17th, "mini" and 21st packages, and DOJ cases over computer processors shipped to Iran via UAE fronts.
- US-brand laptops, servers and networking gear (HP, Dell, Lenovo with US content, Cisco, Intel/AMD/Nvidia chips) are subject to the US EAR when re-exported. Russia/Belarus need licences for most such items, and Iran is under a near-total embargo.

### Cited Findings
- **Sept 2025 BIS rule:** BIS added 32 entities to the Entity List. They included a UAE trading company that diverted non-EAR99 (controlled) items from the US to Iran and Russia through the UAE, and a Turkish firm exporting US-origin Common High Priority List (CHPL) electronics to Russia — [Federal Register 2025-17893](https://www.govinfo.gov/content/pkg/FR-2025-09-16/html/2025-17893.htm)
- **June 2024 BIS denial orders:** BIS issued denial orders against a UAE-based network. One target was the supplier on 136 imports into Russia worth about $1.6M in 2023 — [Export Compliance Daily](https://exportcompliancedaily.com/news/2024/06/18/BIS-Issues-Denial-Orders-Against-RussiaRelated-Procurement-Networks-2406170039)
- **Oct 2023 OFAC Russia package:** OFAC sanctioned many UAE companies. US officials repeatedly describe the UAE as a transshipment point for export-controlled goods to Russia — [Export Compliance Daily](https://exportcompliancedaily.com/article/2023/11/03/us-issues-hundreds-of-new-russiarelated-sanctions-adds-to-entity-list-2311020015); [US Treasury](https://home.treasury.gov/news/press-releases/jy1978)
- **Feb-July 2025 OFAC Iran designations:** Between February and July 2025, OFAC added dozens of UAE-based entities, individuals and vessels to the SDN list under Iran sanctions — [Chambers](https://chambers.com/articles/amid-shifting-geopolitical-priorities-us-sanctions-continue-to-focus-on-the-united-arab-emirates)
- **July 2025 settlement:** A multinational audio-electronics company agreed to pay $1.45M after its subsidiary let its UAE distributor divert products to Iran. This is relevant to any Dubai distributor of US-brand goods — [Chambers](https://chambers.com/articles/amid-shifting-geopolitical-priorities-us-sanctions-continue-to-focus-on-the-united-arab-emirates)
- **DOJ case:** DOJ charged an individual who allegedly used two UAE front companies (MH-SYS FZCO, Match Systech FZE) to ship computer processors and other electronics to Iran — [Iran Watch / Treasury-DOJ](https://www.iranwatch.org/library/governments/united-states/executive-branch/department-treasury/departments-treasury-justice-take-action-against-iranian-weapons-procurement)
- **Oct-Nov 2025 Treasury actions:** In October 2025 OFAC designated companies in Hong Kong, Türkiye, the UAE and the Marshall Islands. A November 12, 2025 action targeted Iran missile/UAV procurement networks following the September 27, 2025 snapback of UN sanctions on Iran — [GlobalSecurity / Treasury](https://www.globalsecurity.org/wmd/library/news/iran/2025/11/iran-251112-treasury01.htm)
- **EU Russia sanctions packages:**
  - The 15th package (Dec 2024) for the first time hit suppliers of microelectronics and drone parts to Russia, including UAE entities — [Bukvy](https://bukvy.org/en/eu-adopts-15th-sanctions-package-targeting-russia/)
  - The 17th package (2025) added UAE companies to Annex IV (enhanced dual-use restrictions) — [CMS](https://cms.law/en/deu/legal-updates/eu-adopts-17th-package-of-russia-sanctions)
  - A "mini" package (15 June 2026) listed five UAE entities — [Mayer Brown](https://www.mayerbrown.com/de/insights/publications/2026/06/eu-adopts-mini-sanctions-package-against-russia)
  - The 21st package (adopted 23 July 2026) included three UAE-based entities among third-country listings, plus five UAE entities linked to Russian oil — [Steptoe](https://www.steptoe.com/en/news-publications/international-compliance-blog/eu-council-adopts-21st-sanctions-package-against-russia.html); [Covington](https://www.cov.com/en/news-and-insights/insights/2026/07/eu-adopts-21st-package-of-russia-sanctions-extends-belarus-sanctions)
- **Russian customs data on 2022:** UAE exports of electronic parts to Russia rose more than sevenfold in 2022 to about $283M, the largest export category, and microchips rose about 15-fold. Western officials pressed the UAE on dual-use goods such as chips and electronic devices — [Middle East Eye (citing FT)](https://www.middleeasteye.net/news/western-officials-warn-uae-against-trading-russia-report)
- **OEC on Russia:** OEC puts UAE exports to Russia at $4.49bn in 2023, with computers at $437M — [OEC](https://oec.world/en/profile/bilateral-country/are/partner/rus). Comtrade UAE-RX gives 8471 to Russia as $263.7M (2022) and $490.5M (2023), and 851762 networking as $125.0M (2023) — [Comtrade UAE-RX 8471 2023](https://comtradeapi.un.org/public/v1/preview/C/A/HS?reporterCode=784&period=2023&cmdCode=8471&flowCode=RX&partner2Code=0&motCode=0&customsCode=C00)
- **UAE response to Western pressure:**
  - In 2023 the UAE weighed export licences for chips and other components sanctioned by the US/EU. The US/EU pushed for controls on about 45 "high-priority battlefield items" — [AJOT/Bloomberg](https://ajot.com/news/uae-considers-export-controls-that-may-hurt-russiaas-war-machine)
  - An EU official later said the UAE agreed to begin restricting sensitive re-exports to Russia, and the UAE said it restricts re-exports of identified dual-use products to conflict zones — [Kyiv Independent (Bloomberg)](https://kyivindependent.com/bloomberg-2)
  - I could not confirm how this was implemented.
- **UAE's own export-control law:** Federal Decree-Law No. 43 of 2021 applies UAE-wide, including free zones. Its Control List under Cabinet Resolution No. 50 of 2020 covers dual-use goods — [Morgan Lewis (Aug 2025)](https://www.morganlewis.com/pubs/2025/08/overview-of-the-uaes-export-control-regime)
- **BIS rule of July 14, 2026:** The UAE moved from Country Groups D:3/D:4 to A:5, with new licence-exception eligibility (STA and others). Licence requirements for advanced-computing items to the UAE are maintained. Counsel still stresses "significant risks related to export controls and sanctions evasion in the UAE" and end-user screening — [Greenberg Traurig](https://www.gtlaw.com/en/insights/2026/7/bis-eases-us-export-controls-for-uae-key-opportunities-and-compliance-considerations); [BIS](https://www.bis.gov/press-release/department-commerce-eases-export-controls-uae)

### Inferences
- **"Do not target" list for public country pages:** Iran, Russia, Belarus, Syria, North Korea, Crimea and occupied Ukrainian regions, Cuba.
  - Iran and Russia are the UAE's No. 4 and No. 5 IT re-export markets. That volume is exactly what US/EU enforcement focuses on.
  - A public "laptops to Russia" or "servers to Iran" page is a red flag for banks, OEM distributors (who require diversion clauses) and US/EU authorities.
  - The A:5 upgrade does not change this. Russia/Belarus/Iran controls apply to the destination, not to the UAE's own status.
- **"Caution / no AI-server or high-end GPU pages" list:**
  - Sudan, South Sudan, Libya, Somalia, DR Congo, Yemen and Afghanistan: UN arms embargoes and/or targeted sanctions, conflict zones, Taliban-related sanctions.
  - Kyrgyzstan, Kazakhstan, Armenia, Georgia, Uzbekistan, Azerbaijan, Türkiye: flagged Russia-diversion transit countries.
  - Selling standard business laptops into these markets is generally lawful, but needs end-user checks.
  - The exact sanctions regime for each "caution" country was not researched country by country here; verify current OFAC/UN/EU lists.
- **Advanced-computing items keep licence requirements** (high-end GPUs/servers under ECCN 3A090/4A090). A trader should not advertise Nvidia data-centre GPU servers for export to any D:5 or Country Group E destination, or to China/Macau.

### Gaps
- I did not find a 2025-2026 public UAE government enforcement action specific to Russia-bound electronics. The UAE-side enforcement record is unconfirmed.
- I did not verify the exact current CHPL list or each "caution" country's sanctions status (Sudan, South Sudan, Somalia, Libya, DRC, Yemen, Afghanistan) against primary OFAC/UN/EU texts.

## Q5. Trade agreements and Dubai-Africa programmes

### Takeaway
UAE CEPAs with African partners are multiplying, but only Mauritius was confirmed as in force:
- **Mauritius:** in force since 1 April 2025.
- **Kenya:** signed January 2025, implementation reportedly in Q2 2026 (unconfirmed).
- **Congo-Brazzaville:** signed April 2025.
- **DR Congo:** signed February 2026.
- **Others:** Angola, Central African Republic and Sierra Leone are also on the list.

For IT hardware, African import tariffs on HS 8471 are often already low (0% under the WTO ITA for members such as Mauritius and Kenya; ITA membership not verified here), so CEPAs matter more for logistics, investment and trust than for laptop duty. Dubai Chambers' "New Horizons" programme has run trade missions to Kenya, Rwanda, Nigeria, Côte d'Ivoire, Ethiopia, Ghana and South Africa, and has a Lagos office.

### Cited Findings
- **UAE-Mauritius CEPA:** signed 22 July 2024, in force 1 April 2025. Over 99% of Mauritius imports from the UAE get immediate tariff elimination or reduction within 5 years — [UAE Ministry of Economy & Tourism](https://www.moet.gov.ae/en/cepa_mauritius)
- **UAE-Kenya CEPA:**
  - Signed 14 January 2025 in Abu Dhabi. It is the UAE's first CEPA with a mainland African country — [Kenya Presidency](https://www.president.go.ke/kenya-and-the-uae-sign-historic-comprehensive-economic-partnership-agreement/)
  - One source says the two countries entered the implementation phase in Q2 2026. This is unconfirmed by an official source — [propertynews.ae](https://propertynews.ae/business/scaling-the-gateway-uae-and-kenya-activate-landmark-economic-corridor/amp/)
  - An August 2026 piece discusses the CEPA as operating — [AllAfrica](https://allafrica.com/stories/202608270518.html)
- **UAE-Republic of Congo (Brazzaville) CEPA:** terms finalised December 2023, signed April 2025. No in-force date found — [The National](https://www.thenationalnews.com/business/economy/2023/12/28/uae-and-republic-of-the-congo-finalise-terms-of-cepa)
- **UAE-DR Congo CEPA:** signed 2 February 2026 in Abu Dhabi. UAE-DRC non-oil trade reached $2.9bn in the first 9 months of 2025, up more than 16%. AD Ports signed heads of terms for a Matadi port terminal. The UAE's African CEPA partners listed in the article are Kenya, Mauritius, Angola, the Central African Republic, the DRC and Sierra Leone (signed the same week). The UAE has concluded 30 CEPAs, with Vietnam's the 15th in force — [The National, 3 Feb 2026](https://www.thenationalnews.com/business/economy/2026/02/03/uae-signs-trade-deal-with-democratic-republic-of-congo/)
- **Conflicting headline:** A Khaleej Times/WAM headline says a "UAE-Congo CEPA enters into force", but it refers to the DRC — [Khaleej Times](https://khaleejtimes.com/business/uae-congo-cepa-enters-into-force-removing-tariffs-on-most-products); [WAM](https://www.wam.ae/en/article/c3051gr-uae’s-comprehensive-economic-partnership-agreement). This conflicts on timing with The National's Feb 2026 "signed" report, unless it entered into force later in 2026. The date was not verified.
- **CEPA partners' share of exports:** UAE non-oil exports to the 14 CEPA partners already in effect reached AED 175.5bn in 2025 (+18.2%, 21.6% of total exports) — [The National](https://www.thenationalnews.com/business/economy/2026/02/03/uae-signs-trade-deal-with-democratic-republic-of-congo/)
- **Dubai Chambers "New Horizons":**
  - The late-2023 missions covered Kenya and Rwanda (East Africa) and Nigeria and Côte d'Ivoire (West Africa). A Lagos office opened as the chamber's 7th African office — [Business Wire](https://www.businesswire.com/news/home/20231127842550/en/Dubai-International-Chamber-Launches-Seventh-Representative-Office-in-Africa-During-New-Horizons-Trade-Mission-to-Four-Countries-on-the-Continent)
  - An MoU was signed with the Kenya National Chamber of Commerce and Industry. A later Nairobi mission held 143 business meetings — [WAM](https://www.wam.ae/en/article/c2zjlys-dubai-international-chamber-organises-143-business)
  - The programme has expanded to 27 markets across Asia and Africa — [WAM](https://www.wam.ae/en/article/c0dh4ff-new-horizons-expands-promising-global-markets)
  - A May 2026 mission to Addis Ababa organised 510 bilateral meetings, the most since 2023 — [Dubai Media Office, May 2026](https://www.mediaoffice.ae/en/news/2026/may/24-05/dubai-chamber-of-commerce)
  - Dubai Chamber also promoted Ethiopia, Ghana and South Africa expansion at an "In Focus" event — [Zawya](https://www.zawya.com/en/press-release/events-and-conferences/dubai-chamber-of-commerce-highlights-expansion-opportunities-for-local-businesses-in-ethiopia-ghana-and-south-africa-during-in-focus-event-swfrperr)

### Inferences
- **Country-page hooks:**
  - Kenya, Mauritius, DR Congo and Congo-Brazzaville pages can cite the UAE CEPA as a trust and "trade corridor" hook.
  - Ethiopia, Nigeria, Ghana, Côte d'Ivoire, Rwanda and South Africa pages can reference Dubai Chamber missions and offices.
  - Claims of specific tariff savings on IT goods should not be made without checking each schedule.
- **Low tariffs:** HS 8471 tariffs are typically zero or low in WTO ITA member states, so the CEPA duty benefit for laptops is probably small. That is an inference; ITA membership of each African state was not verified here.

### Gaps
- The official in-force dates for the Kenya, Congo-Brazzaville and DRC CEPAs were not confirmed from the UAE Ministry of Economy.
- The tariff schedules for HS 8471/8517/8528 under each CEPA were not retrieved.
- I found no UAE CEPA with Ethiopia, Nigeria, Tanzania, Ghana or Egypt in the sources checked. Status unknown.
