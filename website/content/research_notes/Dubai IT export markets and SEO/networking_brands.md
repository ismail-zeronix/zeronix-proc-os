# Networking brand demand in Africa, Iraq/Afghanistan/Pakistan and Central Asia, and how Dubai serves it

Research date: 2026-11-29. About 16 searches and fetches. Caveats up front:
- Several important pages could not be read by the fetch tool. MikroTik's distributor finder (mikrotik.com/buy, /buy/africa) renders by script and came back as "No results found". The Dynamic Spectrum Alliance WISP report PDF (Kenya, Nigeria) came back as binary. These are the best primary sources for distributor names and WISP regulation, and someone should open them in a browser.
- I found no keyword-volume or Google Trends data by country. Anything below about demand comes from availability signals (marketplace listings, distributor announcements, regulator rules), not from search volumes.
- Several distributor facts come from press releases dated 2017–2020. They are labelled with their year.

## 1. Who buys networking gear in these markets, and where are the big WISP scenes?

### Takeaway
Small fixed-wireless ISPs (WISPs), "neighbourhood" providers and integrators are a real and long-standing MikroTik and Ubiquiti audience in Nigeria, Kenya, Uganda, Cameroon and Iraq. The evidence is MikroTik User Meetings in those countries and ISP case studies. Larger Nigerian WISPs have moved to carrier-grade vendors (Cambium, Tarana), so the core Dubai B2B buyer is likely the smaller ISP, hotspot operator or integrator, not the national operator.

### Cited Findings
- **Nigeria (WISPs):** Tizeti, a Nigerian WISP, builds its network on "solar powered fixed wireless and Wi-Fi" using Cambium equipment — [Cambium blog](https://cambiumnetworks.com/blog/tizeti-and-cambium-networks-bring-unlimited-access-to-lagos-and-beyond).
- **Nigeria (UBNT to Cambium):** A Cambium community post (vendor-sourced, so possibly biased) says Tizeti "reached the technical limits using UBNT", citing interference and few subscriber units per AP, and upgraded to ePMP 2000 — [Cambium community](https://community.cambiumnetworks.com/t/isp-in-nigeria-tizeti-upgrading-obsolete-ubnt-network-to-epmp-2000/51474).
- **Nigeria (other WISPs):** Cobranet, described as a Lagos WISP, uses Exalt microwave backhaul — [Microwave Journal](https://microwavejournal.com/articles/21217-exalt-builds-microwave-backhaul-system-in-nigeria). The article is undated in the snippet and probably older.
- **Nigeria (MikroTik for WISP client links):** A Lagos marketplace listing sells the MikroTik SXTsq Lite5 for "Long-distance Point-to-Point (PtP) wireless bridges or to connect clients to a central Internet Service Provider (WISP) tower" — [Jiji.ng](https://jiji.ng/ikeja/networking-products/mikrotik-router-lite5-chrg0hIYwEsoZbOBbiZbYaWK.html). The MikroTik wAP 60G kit (RBwAPG-60adkit) is sold by Nigerian retailer Chert — [chert.ng](https://chert.ng/mikrotik-rbwapg-60adkit-wireless-access-point-1000-mbit-s-white-power-over-ethernet-poe-rbwapg-60adkit.html).
- **Nigeria (marketplace depth):** Jiji.ng's wireless access point category had about 2,605 listings, with MikroTik and Ubiquiti both well represented. This shows availability, not deployment share — [Jiji.ng access points](https://jiji.ng/386-access-point/universal).
- **MikroTik User Meetings (MUM) in Africa:**
  - Nigeria: 2007 and November 2017. 2017 exhibitors included Microview Nigeria, Hertz International (Nigeria) and Datacomm Express — [MUM Nigeria 2017 exhibitors](https://mum.mikrotik.com/2017/NG/exhibitors/EN); [MUM Nigeria 2007](https://mum.mikrotik.com/2007/NG/agenda). The 2007 agenda had talks from Nigerian ISPs on wireless networking.
  - Kenya: January 2018. Talks covered RouterOS deployments across Africa, load balancing and BGP peering (Ugandan and Kenyan speakers), and "MikroTik for Universities" (Strathmore/SPU, Kenya) — [MUM Kenya 2018 agenda](https://mum.mikrotik.com/2018/KE/agenda).
  - Cameroon: January 2018 — [MUM Cameroon 2018](https://mum.mikrotik.com/2018/CM/agenda).
  - South Africa: 2017 and 2020 — [MUM ZA 2020](https://mum.mikrotik.com/2020/ZA/exhibitors).
  - Middle East (Dubai): 2016 — [MUM ME 2016 exhibitors](https://mum.mikrotik.com/2016/ME/exhibitors).
  - I found no MUM in Africa for 2025 or 2026.
- **Iraq:** "Most Iraqis access the internet wirelessly, either in cafes or through neighborhood providers" — [US trade.gov Iraq Country Commercial Guide](https://trade.gov/country-commercial-guides/iraq-telecommunications). An academic study says most Iraqi ISPs "rely on free licensed wireless services as a last mile-access" — [IJECE study, SlideShare](https://www.slideshare.net/IJECEIAES/an-insight-into-internet-sector-in-iraq).
- **Iraq via Dubai:** Earthlink is a DMCC-registered Dubai company whose project "aims to link Iraq to global connectivity". It says it trades telecom supplies and equipment from vendors including MikroTik and Ubiquiti. This is the company's own description — [earth-link.ae](https://earth-link.ae/en/?p=564).
- **Iraq (resellers):** Altostrat, a MikroTik management platform, keeps an Iraq hardware-reseller list — [Altostrat Iraq resellers](https://altostrat.io/buying/hardware/resellers/asia/iraq/).
- **WISP regulation in Kenya and Nigeria:** A 2023/2024 Dynamic Spectrum Alliance report covers "Regulatory and Market Analysis for Wireless Internet Service Providers (WISP) in Brazil, Kenya, Indonesia, Nigeria, and South Africa" — [DSA report PDF](https://dynamicspectrumalliance.org/2024/FinalreportWISPAnalysis.pdf). I could not extract its text.
- **Nigeria (FWA):** Ntel announced "NOVA", a Fixed Wireless Access initiative using Tarana — reported in the [Nigeria WISP search results](https://techeconomy.ng/tag/broadband/feed/). I did not verify the primary page.

### Inferences
- Likely buyer types for a Dubai supplier, based on the evidence above: small WISPs and neighbourhood ISPs (Iraq, Nigeria, Kenya, Uganda, Cameroon), hotspot and billing integrators (Nigerian integrators advertise "MikroTik wireless service with hotspot billing system"), universities (the Kenya MUM talk), hotels and enterprises (UniFi), and CCTV/system integrators. Larger WISPs move to Cambium or Tarana as they scale. Pages should talk to the small and mid-size ISP and the integrator.
- Francophone Africa (Cameroon MUM 2018, MikroTik distributors in Senegal and Togo; see section 3) probably has a MikroTik WISP and hotspot community too. French-language pages may help.
- I found no evidence for Afghanistan, Somalia, Sudan, Ethiopia or Central Asia WISP scenes in this pass. Do not make claims about them without more research.

### Gaps
- No source quantifies WISP counts per country.
- No first-hand evidence on hotels, NGOs or government projects as buyers in these markets. It is plausible but unsourced.
- No data on airMAX vs LTU vs Wave vs airFiber adoption by country.

## 2. Which product lines are popular (UniFi vs airMAX/LTU, MikroTik, Grandstream, Cudy, Cisco, Huawei, FTTH/GPON, 4G/5G CPE)?

### Takeaway
MikroTik (routers, outdoor 5 GHz/60 GHz client radios), Ubiquiti and Cudy 4G LTE routers are visibly sold on Nigerian and Kenyan marketplaces. Fibre-to-the-home is the fastest-moving access technology (strong in South Africa, ramping in Nigeria through MTN), which makes GPON ONTs/OLTs a credible line to feature. Grandstream is distributed in the Gulf for both networking (GWN) and PBX (UCM).

### Cited Findings
- **Cudy 4G routers in Kenya:** Jiji.co.ke has listings for the LT400 4G LTE SIM router — [Jiji.co.ke LT400](https://jiji.co.ke/nairobi-central/networking-products/cudy-wireless-router-wi-fi-300-mbps-2-4-ghz-4g-lte-sim-black-lt400-d7G1bQzFAFfCvpwNag2bNZ3K.html). One listing says the LT400 is "suitable for Europe, Middle East, Africa" — [Jiji.co.ke](https://jiji.co.ke/nairobi-central/networking-products/this-is-a-cudy-lt400-4g-lte-simcard-n300-wi-fi-router-kBXtqru3gRA5IS01TKfcEkcv.html).
- **Cudy routers in Nigeria:** Jiji.ng has many Cudy listings, including 4G models; one says the LT300 is "Compatible with All Operators" — [Jiji.ng Cudy routers](https://jiji.ng/lagos/386-routers/cudy).
- **Cudy in South Africa:** Evenflow Distribution added Cudy and pitches its 4G/5G routers as backup connectivity — [ITWeb](https://www.itweb.co.za/article/evenflow-distribution-expands-networking-portfolio-with-addition-of-cudy/lwrKxq3YPnY7mg1o). Duxbury added Cudy 4G LTE routers (older article) — [ITWeb](https://itweb.co.za/article/duxbury-extends-available-range-of-cudy-routers-to-include-4g-lte-versions/JN1gPvOYRx4MjL6m).
- **FTTH in South Africa:** About 2.47 million FTTH connections in 2024, with 26.8% growth that year — [Ken Research](https://www.kenresearch.com/industry-reports/south-africa-telecom-fiber-broadband-expansion-market.md). This is a market-research vendor. Openserve passed 1.454 million homes, up 12.7% year on year, as of 30 Sept 2025 — [TechCentral](https://techcentral.co.za/?p=266330).
- **Nigeria fibre:** MTN plans to connect up to eight million homes through its FibreX programme, and MTN Nigeria added more than 281,000 home users in Q3 2025 — [TechCabal](https://techcabal.com/?p=183922). Nigeria FTTP subscribers "more than tripled to 265,000" — [TelecomLead](https://telecomlead.com/?p=127324). I could not confirm the date or basis of that figure. The same piece names Nigeria, Ghana and Senegal as accelerating FTTP.
- **Kenya fibre:** Fibre penetration grew from 7.4% to 14.8% over three years — reported in [Dawan Africa](https://dawan.africa/news/why-operators-are-investing-in-home-fibre-across-african-cities). The figure is dated. Huawei's fibre programme in Kenya was reported in 2023 — [People's Daily](https://en.people.cn/n3/2023/1014/c90000-20083525.html).
- **Huawei in African access networks:** Huawei pitches FTTR, 10G PON and AirPON for Africa, and launched a Southern Africa FTTx planning centre in 2025 — [Huawei publication 2025-02](https://www.huawei.com/en/huaweitech/publication/202502/f5ga-intelligent-access-networks); [Daily Maverick, sponsored, 2025-11-21](https://www.dailymaverick.co.za/article/2025-11-21-huawei-sets-out-fibrefirst-roadmap-for-an-intelligent-africa.md). This is vendor marketing.
- **Grandstream lines in the Gulf:** Naizak became official distributor for the GWN networking series (December 2020, Boston/Dubai) — [Grandstream blog](https://blog.grandstream.com/press-releases/grandstream-and-naizak-announce-distribution-partnership-in-the-middle-east). ASBIS distributes the full portfolio in the Middle East (2018) and ran a GCS-UCM certification in Dubai — [TradeArabia](https://www.tradearabia.com/news/IT_337561.html); [CXO Insight ME](https://www.cxoinsightme.com/news/asbis-me-certification-programme-grandstream-networks/). A Dubai reseller lists the UCM6300 and GWN series — [sysllc.com](https://www.sysllc.com/product-category/grandstream-networks-in-dubai-uae).
- **Grandstream in Southern Africa:** MiRO stocks Grandstream, including GWN SFP+ modules — [miro.co.za](https://miro.co.za/brand/14-grandstream?cat=1115).

### Inferences
- Strong product hooks per page: MikroTik hAP/hEX/RB/CCR routers and SXT/LHG/wAP 60G client radios for ISPs; UniFi for hotels, offices and schools; Cudy LT-series 4G routers for backup and rural links (power-cut and fixed-line gaps); Huawei and other GPON ONT/OLT for fibre ISPs in Nigeria, Ghana, Kenya and Senegal; Grandstream UCM PBX and GXP phones for offices. Video conferencing is out of scope.
- A page that says "MikroTik for ISPs in Nigeria" is backed by sources (MUMs, marketplace use). "Huawei ONT for Nigeria/Ghana fibre ISPs" is backed by FTTP growth news. Specific model popularity is not sourced.

### Gaps
- No country data on TP-Link, Ruijie or Tenda share. Not researched for lack of calls.
- No sourced data on Cisco Catalyst, Meraki or CBS demand in these markets.
- No Central Asia, Iraq or Pakistan product-line data.

## 3. Dubai's role: distributors, coverage, and brand restrictions

### Takeaway
Dubai hosts official or long-standing distributors for Ubiquiti (Syscom, ASBIS ME, Mindware historically) and Grandstream (ASBIS, Naizak). Their published coverage is mostly the GCC and Levant, with ASBIS and Mindware claiming North Africa and Pakistan. Sub-Saharan Africa has its own in-country distributors for MikroTik and Cudy (South Africa, Tanzania, Uganda, Senegal, Togo). Brand rules that matter for export pages are Cisco's warranty, which is void when bought outside the authorised channel, Ubiquiti US-locked vs international SKUs, and sanctions and anti-circumvention controls on routers going to Central Asia.

### Cited Findings
- **Ubiquiti, Syscom (Dubai):** Calls itself the authorised Ubiquiti distributor for the UAE, KSA, Oman and Qatar and the "largest stockholding distributor" (agreement announced December 2020) — [sysllc.com](https://www.sysllc.com/?p=31694); [sysllc.ae](https://sysllc.ae/ubiquiti-networks-in-dubai).
- **Ubiquiti, Mindware (Dubai), 2017:** Pan-Middle East contract covering the Levant, North Africa, the Gulf and Pakistan — [Zawya, 2017](https://www.zawya.com/mena/en/story/ZAWYA20171204155721/). This may be out of date.
- **Ubiquiti, ASBIS:** Official Ubiquiti distributor since 2014. Its Middle East office reached the Elite tier (2023 post), and ASBIS lists an Africa contact — [ASBIS news](https://news.asbis.com/news/wp-json/wp/v2/posts/170).
- **Ubiquiti, ELKO Group:** Authorised distributor in all its countries of operation — [elkogroup.com](https://www.elkogroup.com/manufacturers/Ubiquiti/).
- **Ubiquiti Middle East store:** Ubiquiti runs a regional store, me.store.ui.com, with its own terms — [UI ME store](https://me.store.ui.com/me/en/tags/black-friday); [UI ME terms](https://ui.com/legal/ui-me-store/termsandconditions). The official distributor finder is at [ui.com/distributors](https://www.ui.com/distributors/?direct=true).
- **MikroTik distributor ranks:** MikroTik uses Master Distributor, Value Added Distributor and Reseller ranks. Its Africa list includes countries such as South Africa, Tanzania, Uganda, Zimbabwe, Senegal and Togo (from the search snippet; the page did not render for fetching) — [mikrotik.com/buy/africa](https://mikrotik.com/buy/africa).
- **MikroTik in South Africa:** MiRO, master distributor for 16+ years — [miro.co.za](https://miro.co.za/brand/163-mikrotik?cat=300). Duxbury also became an official distributor — [ITWeb](https://www.itweb.co.za/article/duxbury-now-distributes-mikrotik-in-sa/Pero3MZ3OGWqQb6m).
- **MikroTik in Dubai:** UAE Yellow Pages lists Bur Dubai MikroTik suppliers such as Ultra Stream Technologies. These are listings, not confirmed authorised distributors — [Yellow Pages UAE](https://www.yellowpages-uae.com/uae/mikrotik-networking-products-and-accessories).
- **MikroTik SEO competition from Dubai:** Much of the "MikroTik Dubai" content that ranks is keyword-stuffed Pearltrees and Google Sites pages — [Pearltrees example](https://www.pearltrees.com/mikrotikdubai/item756647858). This suggests thin competition that genuine pages could beat. That is an inference.
- **Grandstream partners:** Naizak (Middle East, GWN, 2020), ASBIS (Middle East, 2018), Gulf Apps (Kuwait), Cyberity (Lebanon; describes itself as Middle East and Africa) — [Grandstream press releases](https://blog.grandstream.com/press-releases/tag/europe-middle-east-africa); [Cyberity](https://blog.grandstream.com/press-releases/grandstream-and-cyberity-announce-distribution-partnership-in-lebanon).
- **Cisco grey market:** "Only new or refurbished Cisco products purchased from an authorized Cisco reseller are eligible for Cisco warranty." Coverage ends if the product is "purchased on the secondary or 'gray' market." Cisco "reserves the right to terminate or deny service coverage" for products bought outside its authorised channel — [Cisco Warranty FAQ](https://www.cisco.com/c/en/us/products/warranties/warranty-faq.html); [Cisco Brand Protection](https://www.cisco.com/c/en/us/about/legal/brand-protection.html). Grey units may also lack a valid software licence — [Cisco Buy Right](https://cisco.com/go/buyright).
- **Ubiquiti US vs international SKUs:** Third-party sources say US-SKU units are locked to FCC channels and power, and changing the country code does not unlock them. US SKUs also ship with US plugs, while international ones ship with a destination-suited plug — [Flytec Computers blog](https://flyteccomputers.com/blog/differences-between-us-version-and-international-version-of-unifi-products); [SNBForums](https://www.snbforums.com/threads/ubiquiti-uapacpro-us-vs-non-us.37390). There is no official Ubiquiti statement. Ubiquiti publishes EU-lock firmware for airOS and export control (ECCN) information — [ui.com/compliance/eulock](https://ubnt.com/compliance/eulock/); [ui.com ECCN](https://ui.com/compliance/eccn/).
- **Sanctions and anti-circumvention (Central Asia):** The EU's anti-circumvention tool was applied to Kyrgyzstan for the first time, reportedly covering communications equipment "including modems and routers" — [Atlantic Council](https://www.atlanticcouncil.org/blogs/ukrainealert/eu-targets-kyrgyzstan-as-brussels-seeks-to-prevent-russian-sanctions-evasion/). The US Treasury listed more than 120 entities in Kyrgyzstan and Russia — [IntelliNews](https://intellinews.com/us-hits-kyrgyzstan-with-war-sanctions-285220). Kyrgyzstan shut about 50 firms suspected of aiding Russia (May 2026) — [Al Jazeera](https://aljazeera.com/news/2026/5/27/kyrgyzstan-russia-tensions). Starlink kits reportedly reached Russia through UAE and Kyrgyzstan routes, declared as "routers and adapters" — [The Insider](https://theins.press/en/news/288752). Western electronics enter Kazakhstan and Kyrgyzstan as civilian goods and are re-exported to Russia — [RFE/RL](https://www.rferl.org/a/kyrgyz-kazakh-firms-investigation-western-tech-russia-war-ukraine/32467795.html).

### Inferences
- Pages should promise international or global SKUs with the right plugs for the destination, not US-locked SKUs. This is a genuine reason to buy Ubiquiti from a Dubai supplier rather than a US grey import.
- For Cisco, pages should be honest that warranty depends on an authorised channel and country. Do not imply Cisco global warranty unless the supply is authorised for the destination.
- For Kyrgyzstan, Kazakhstan and the rest of Central Asia, router and modem exports carry extra end-user and sanctions screening risk. Country pages there should mention end-user declarations and avoid language that could look like facilitating re-export to Russia. This is a compliance inference; the owner should take advice.
- Huawei: I did not research Huawei sanctions in this pass. US Entity List rules restrict US-origin items going to Huawei, not third-country resale of Huawei kit. I have not verified how that applies to UAE exporters; check before making claims.

### Gaps
- MikroTik's official UAE distributor names (the page did not render).
- Whether Dubai distributors publish African country pages or price lists. I found none.
- MikroTik licence levels (L3/L4/L5/L6) by hardware. Not checked in this pass; MikroTik documents them on its own site.
- Huawei enterprise distributors in Dubai serving Africa (for example, which VADs carry Huawei eKit). Not found.
- Cudy has no confirmed distributor in Nigeria or Kenya.

## 4. Radio and import compliance per country (type approval, bands, power)

### Takeaway
Nigeria has strict, documented type approval for all communications equipment, including wireless routers, and it is enforced at customs. Kenya's earlier exemption for 2.4/5 GHz Wi-Fi devices was reportedly reversed, so assume certification is needed. For Tanzania, Uganda, Ghana, Ethiopia and the ARCEP countries I found no specifics in this pass.

### Cited Findings
- **Nigeria (NCC):** Type approval is "mandatory for all communications equipment to be imported for sale or deployment in Nigeria", and a SONCAP certificate cannot replace it — [NCC FAQ, type approvals](https://consumer.ncc.gov.ng/information-education/faqs/9-type-approvals).
  - Current rules are the Type Approval Regulations 2024 (in force 29 July 2024) and the Type Approval Business Rules 2024 — [Eleos Compliance](https://eleoscompliance.com/en/article/nigeria-deep-dive-into-nigeria-ncc-type-approval-requirements); [Nemko](https://www.nemko.com/blog/regulatory-changes-for-telecom-equipment-in-nigeria).
  - Applicants can be NCC licensees, OEMs, vendors, test labs or registered companies. A local representative is not mandatory, and certificates do not expire — [NCC FAQ](https://consumer.ncc.gov.ng/information-education/faqs/9-type-approvals).
  - An NCC label is required on approved products, and samples are generally required — [Eleos](https://eleoscompliance.com/en/article/nigeria-deep-dive-into-nigeria-ncc-type-approval-requirements).
  - Fee example: a wireless router type approval fee of NGN 2,608,812.57, plus a 5% admin fee and 7.5% VAT. Family variants are charged 20% of the family fee — [NCC type approval fees](https://ncc.gov.ng/type-approval-fees).
  - Penalties include fines and seizure. Selling or installing equipment without approval is an offence under the 2003 Act (sections 132–133) — [ITU 2011 presentation](https://itu.int/ITU-D/tech/events/2011/CI_Accra_July2011/Presentations/Session2/SeminarCI_2011_AFR_Presentation_BGwandu_S2_4.pdf).
  - The NCC works with the Nigeria Customs Service on enforcement and an IMEI registry for SIM devices, which is relevant to 4G/5G CPE — [Blueprint.ng](https://blueprint.ng/?p=843228); [NAN News](https://nannews.ng/?p=346066).
- **Kenya (CA):**
  - 2016 guidance said short-range devices in permitted bands, including Wi-Fi devices at 2.4/5 GHz, were exempt from type approval — [5M Global](https://5mglobal.com/category/kenya/).
  - Eleos reports that CA reversed this exemption but had not yet published the change. The date is unclear — [Eleos](https://eleoscompliance.com/en/article/kenya-short-range-devices-approval?tag=Mexico).
  - CA issued a type approval certificate on 4 Dec 2025 for a Raspberry Pi product with Wi-Fi/Bluetooth, which shows Wi-Fi devices are still being certified — [Raspberry Pi Kenya certificate](https://pip-assets.raspberrypi.com/categories/1273-approvals/documents/RP-009509-CF-1-rpi-500p%20Kenya.pdf).
  - CA stopped issuing provisional certificates — [5M Global](https://5mglobal.com/category/kenya/).
  - CA allocated 5925–6425 MHz to Wi-Fi 6E — [5M Global](https://5mglobal.com/category/kenya/).
  - CA's 2026 type approval application form — [ca.go.ke form, 2026-06](https://www.ca.go.ke/sites/default/files/2026-06/Type%20Approval%20Application%20form.pdf).
  - CA public notice on radio and telecom terminal equipment (2024) — [gaa.go.ke](https://gaa.go.ke/sites/default/files/2024-10/Communications%20Authority%20of%20Kenya%20-%20Public%20Notice%20on%20Radio%20and%20Telecommunications%20Terminal%20Equipment%20.pdf).
  - Techpoint has an article titled "Kenya ICT equipment dealers approval", which suggests dealer licensing too. Not read — [Techpoint](https://techpoint.africa/news/kenya-ict-equipment-dealers-approval/).
  - CA is developing new standards for phone and ICT gadget makers (March 2026) — [The Star](https://www.the-star.co.ke/news/2026-03-24-ca-develops-new-standards-for-phone-ict-gadget-manufacturers).

### Inferences
- For Nigeria, a useful and true page line is: "radio equipment sold in Nigeria needs NCC type approval. Ask us which models carry it, or ship to a licensed importer." The supplier should not claim approval it does not hold.
- For Kenya, the safe wording is that CA type approval applies to radio equipment and the importer is responsible.
- Power: all target African markets use about 230 V. Asking for international SKUs or the correct plug (UK Type G is common in Nigeria, Ghana, Kenya, Uganda and Tanzania; Type C/E in francophone countries) is a real buying tip. These plug facts are from general knowledge, not sourced here, so verify before publishing.

### Gaps
- TCRA (Tanzania), UCC (Uganda), NCA (Ghana), ETA/ECA (Ethiopia), ARCEP (Senegal, Côte d'Ivoire, Cameroon), and Iraq (CMC), Pakistan (PTA) and Central Asia type approval. Not researched; out of tool budget.
- 60 GHz (V-band) licence-exempt status per country.
- 5 GHz outdoor power limits per country.

## 5. Search signals and who ranks

### Takeaway
I found no keyword-volume or Trends data. What the searches show is that local marketplaces (Jiji.ng, Jiji.co.ke), local retailers (Chert.ng) and South African distributors (MiRO, Nology, Evenflow, Duxbury) dominate brand-by-country results. The "MikroTik/Ubiquiti Dubai" results are full of thin Pearltrees and Google Sites spam alongside Syscom and Yellow Pages UAE, so a credible Dubai page has room to rank.

### Cited Findings
- **Nigeria:** For MikroTik, Ubiquiti and Cudy queries, Jiji.ng listings rank — [Jiji.ng routers, Cudy](https://jiji.ng/lagos/386-routers/cudy); [Jiji.ng access points](https://jiji.ng/386-access-point/universal). Chert.ng ranks for MikroTik SKUs — [chert.ng](https://chert.ng/mikrotik-rbwapg-60adkit-wireless-access-point-1000-mbit-s-white-power-over-ethernet-poe-rbwapg-60adkit.html).
- **Kenya:** Jiji.co.ke ranks for Cudy 4G router queries — [Jiji.co.ke](https://jiji.co.ke/nairobi-central/networking-products/cudy-wireless-router-wi-fi-300-mbps-2-4-ghz-4g-lte-sim-black-lt400-d7G1bQzFAFfCvpwNag2bNZ3K.html).
- **"Ubiquiti distributor Dubai":** Syscom (sysllc.com, sysllc.ae), Yellow Pages UAE, Zawya (Mindware), ASBIS, ELKO, the UI ME store and Pearltrees spam all appear — [sysllc.ae](https://sysllc.ae/ubiquiti-networks-in-dubai); [Yellow Pages UAE Ubiquiti](https://www.yellowpages-uae.com/uae/ubiquiti-access-point); [Pearltrees](https://www.pearltrees.com/uiji/item731610521).
- **"MikroTik distributor Dubai Africa":** Pearltrees and Google Sites spam pages, the official mikrotik.com/buy pages, South African distributors and Yellow Pages UAE appear — [Google Sites example](https://sites.google.com/view/sdf12sd/home); [Yellow Pages UAE MikroTik](https://www.yellowpages-uae.com/uae/mikrotik-networking-products-and-accessories).

### Inferences
- In Nigeria and Kenya, "price in [country]" queries are likely won by marketplaces with local-currency prices. A Dubai page is unlikely to beat Jiji on "MikroTik price in Nigeria". It is better positioned on bulk, wholesale or "for ISPs" intent: "MikroTik wholesale Dubai for Nigeria ISPs", "buy Ubiquiti in bulk from Dubai", "GPON ONT supplier Dubai Africa". This is an inference without volume data.
- "Distributor Dubai" queries have weak competition (spam plus a few distributor sites). Honest pages with real stock, export documents and type-approval guidance should be competitive. Do not claim "authorised distributor" status the business does not hold.

### Gaps
- No Google Trends or keyword-volume figures for "MikroTik" or "Ubiquiti" by country. Run these in DataForSEO, which the site already uses per its SEO strategy.
- No live results for queries such as "Huawei ONT price Ghana" or "Grandstream Kenya". Not run, for lack of tool budget.
