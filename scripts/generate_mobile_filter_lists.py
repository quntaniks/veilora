import os

output_dir = r"c:\Users\user\Desktop\vpn addblocker\vpn-mobile\modules\veilora-vpn\android\src\main\assets\filter_lists"
os.makedirs(output_dir, exist_ok=True)

# 1. Advertisements Filter List (EasyList + AdGuard Base + Zen Ads inspired)
ads_domains = [
    # Google / DoubleClick / AdSense / AdMob
    "doubleclick.net", "googleadservices.com", "googlesyndication.com", "pagead2.googlesyndication.com",
    "adservice.google.com", "partnerad.l.google.com", "admob.com", "admob.google.com",
    "googleads.g.doubleclick.net", "pagead2.googleadservices.com", "afs.googlesyndication.com",
    "ads.google.com", "securepubads.g.doubleclick.net", "pubads.g.doubleclick.net",
    "static.doubleclick.net", "ad.doubleclick.net", "ad-delivery.net", "ad.crwdcntrl.net",
    
    # Major Mobile Ad Networks (SDK Ads)
    "applovin.com", "applvn.com", "adcolony.com", "vungle.com", "chartboost.com", "inmobi.com",
    "ironsrc.com", "supersonicads.com", "unityads.unity3d.com", "ads.unity3d.com",
    "mintegral.com", "mintegral.net", "liftoff.io", "fyber.com", "tapjoy.com",
    "smaato.com", "smaato.net", "mopub.com", "adgem.com", "startappservice.com",
    "startapp.com", "adfalcon.com", "ogury.io", "ogury.com", "leadbolt.com",
    "hyprmx.com", "vervemobile.com", "adtiming.com", "bytedance.com/ad", "pangolin-sdk-toutiao.com",
    "pangle-ads.com", "pangle.io", "adikteev.com", "youappi.com", "mobfox.com",

    # Major Web Ad Exchanges & SSPs
    "criteo.com", "criteo.net", "taboola.com", "outbrain.com", "rubiconproject.com",
    "amazon-adsystem.com", "pubmatic.com", "openx.net", "openx.com", "casalemedia.com",
    "indexexchange.com", "smartadserver.com", "sovrn.com", "sharethrough.com", "triplelift.com",
    "liveintent.com", "teads.tv", "teads.com", "media.net", "adroll.com", "adblade.com",
    "bidswitch.net", "adnxs.com", "ib.adnxs.com", "yieldmo.com", "contextweb.com",
    "popads.net", "popcash.net", "propellerads.com", "adsterra.com", "exoclick.com",
    "trafficjunky.com", "revcontent.com", "mgid.com", "zergnet.com", "content.ad",
    "adcash.com", "adsupply.com", "yadro.ru", "adriver.ru", "an.yandex.ru",

    # Affiliate & Redirect Ad Networks
    "skimresources.com", "viglink.com", "linkshare.com", "cj.com", "clickbank.net",
    "rakutenmarketing.com", "awin1.com", "tradedoubler.com", "adcell.de", "shareasale.com",
    "impact.com", "pepperjam.com", "flexoffers.com", "partnerize.com", "zanox.com",
    
    # Native Ad & Recommendation Widgets
    "engageya.com", "adpushup.com", "ezoic.net", "ezoic.com", "monetizemore.com",
    "snigelweb.com", "freestar.io", "playwire.com", "playwire.media", "setupad.com",
    "optidigital.com", "headerlift.com", "prebid.adnxs.com", "hb.w55c.net",
    
    # Video & Rich Media Ads
    "spotxchange.com", "spotx.tv", "innovid.com", "flashtalking.com", "extreme-ip-lookup.com",
    "undertone.com", "exponential.com", "adtrue.com", "tremorhub.com", "unruly.co",
    "brightroll.com", "conversantmedia.com", "adform.net", "adtechus.com",
    
    # Additional High-Traffic Ad Trackers
    "adhigh.net", "adlooxtracking.com", "admanmedia.com", "admixer.net", "adotmob.com",
    "adrecover.com", "ads-twitter.com", "adsafeprotected.com", "adserver.yahoo.com",
    "adtarget.me", "adthrive.com", "advangelists.com", "adverline.com", "adxcore.ch"
]

# 2. Trackers & Analytics Filter List (EasyPrivacy + Zen Privacy inspired)
trackers_domains = [
    # Attribution & Mobile Analytics
    "adjust.com", "adjust.net.in", "appsflyer.com", "branch.io", "kochava.com",
    "singular.net", "tenjin.com", "flurry.com", "flurry.developer.yahoo.com",
    "tune.com", "hasoffers.com", "apptentive.com", "apptentive.net",
    
    # Behavioral & Product Analytics
    "mixpanel.com", "api.mixpanel.com", "segment.io", "segment.com", "cdn.segment.com",
    "amplitude.com", "api.amplitude.com", "analytics.amplitude.com",
    "heap.io", "heapanalytics.com", "fullstory.com", "edge.fullstory.com",
    "hotjar.com", "static.hotjar.com", "script.hotjar.com", "logrocket.com",
    "smartlook.com", "crazyegg.com", "mouseflow.com", "inspectlet.com", "luckyorange.com",
    "clarity.ms", "scripts.clarity.ms",
    
    # Google Analytics & Telemetry
    "google-analytics.com", "ssl.google-analytics.com", "analytics.google.com",
    "googletagmanager.com", "tagmanager.google.com", "app-measurement.com",
    "firebaseinstallations.googleapis.com", "firebaselogging.googleapis.com",
    "crashlytics.com", "reports.crashlytics.com", "settings.crashlytics.com",
    
    # Crash & Error Reporting Telemetry (Aggressive data collection)
    "browser.sentry-cdn.com", "sentry.io", "bugsnag.com", "notify.bugsnag.com",
    "raygun.io", "rollbar.com", "api.rollbar.com", "airbrake.io", "datadoghq.com",
    "browser-intake-datadoghq.com", "newrelic.com", "bam.nr-data.net", "dynatrace.com",
    
    # Audience Measurement & Data Brokers
    "scorecardresearch.com", "b.scorecardresearch.com", "quantserve.com", "quantcount.com",
    "comscore.com", "nielsen.com", "imrworldwide.com", "demdex.net", "everesttech.net",
    "bluekai.com", "tags.bluekai.com", "crwdcntrl.net", "lotame.com", "liveramp.com",
    "rlcdn.com", "tapad.com", "eyeota.net", "neustar.biz", "agkn.com", "intentiq.com",
    "bombora.com", "advanse.com", "semasio.net", "visualdna.com", "krux.com",
    
    # Notification & Push Tracking
    "onesignal.com", "api.onesignal.com", "braze.com", "clevertap.com",
    "moengage.com", "leanplum.com", "airship.com", "urbanairship.com",
    "pusher.com", "iterable.com", "customer.io", "wonderpush.com"
]

# 3. Malware & Phishing Filter List (URLhaus + Phishing hosts inspired)
malware_domains = [
    # Known phishing / scam patterns
    "paypal-security-update.com", "apple-id-verify-alert.com", "netflix-billing-update.com",
    "microsoft-security-alert.top", "account-verification-support.net", "secure-login-attempt.info",
    "bankofamerica-login-secure.com", "chase-verification-update.org", "wells-fargo-alert.biz",
    
    # Malware drop & C2 domains
    "malware-traffic-analysis.net", "pastebin-malware.com", "duckdns.org-malware.tk",
    "coinhive.com", "coin-hive.com", "jsecoin.com", "cryptoloot.pro", "webminepool.com",
    "miner.pr0gramm.com", "cloudcoins.co", "crypto-loot.com", "minr.pw",
    
    # Suspicious Free / Stalkerware / Ransomware TLDs
    "ransomware-decryption.info", "trojan-dropper.net", "botnet-controller.ru",
    "spyware-phone-tracker.com", "track-my-phone-gps.net", "hack-facebook-now.org",
    "free-robux-generator.xyz", "free-vbucks-claim.club", "discord-nitro-gift.top",
    "steam-wallet-gift-codes.ru", "crypto-airdrop-giveaway.click", "claim-usdt-airdrop.top"
]

# 4. Social Widgets & Tracking Filter List (Fanboy's Social inspired)
social_domains = [
    # Meta / Facebook Pixels & Graph
    "connect.facebook.net", "pixel.facebook.com", "graph.facebook.com",
    "an.facebook.com", "b-graph.facebook.com", "rupload.facebook.com",
    "tr.snapchat.com", "sc-static.net",
    
    # ByteDance / TikTok
    "analytics.tiktok.com", "ads-api.tiktok.com", "business-api.tiktok.com",
    "byteoversea.com", "ibytedtos.com", "tiktokv.com",
    
    # Twitter / X Syndication & conversion
    "syndication.twitter.com", "p.twitter.com", "static.ads-twitter.com",
    "analytics.twitter.com", "t.co",
    
    # Other Social Trackers
    "platform.linkedin.com", "snap.licdn.com", "px.ads.linkedin.com",
    "ct.pinterest.com", "log.pinterest.com", "widgets.pinterest.com",
    "redditstatic.com/pixel", "alb.reddit.com", "events.redditmedia.com",
    "static.addtoany.com", "sharethis.com", "addthis.com", "po.st"
]

# 5. Adult & Explicit Content Filter List
adult_domains = [
    # Adult Ad Networks
    "syndication.exoclick.com", "ads.trafficjunky.net", "juicyads.com",
    "trafficfactory.biz", "plugrush.com", "eroadvertising.com", "cams.com",
    "livejasmin.com", "chaturbate.com", "bongacams.com", "stripchat.com",
    "adultfriendfinder.com", "fleshlight.com", "flirt4free.com",
    "pornhub.com", "xvideos.com", "xnxx.com", "xhamster.com", "redtube.com",
    "youporn.com", "spankbang.com", "eporner.com", "tnaflix.com", "tube8.com"
]

def write_rules_file(filename, category_name, domain_list):
    filepath = os.path.join(output_dir, filename)
    with open(filepath, "w", encoding="utf-8") as f:
        f.write(f"! Title: Veilora Filter List - {category_name}\n")
        f.write(f"! Category: {category_name.lower()}\n")
        f.write(f"! Total rules: {len(domain_list)}\n")
        f.write("!\n")
        for domain in sorted(set(domain_list)):
            f.write(f"||{domain}^\n")
    print(f"Wrote {len(domain_list)} rules to {filename}")

write_rules_file("ads.txt", "Advertisements", ads_domains)
write_rules_file("trackers.txt", "Trackers", trackers_domains)
write_rules_file("malware.txt", "Malware", malware_domains)
write_rules_file("social.txt", "Social", social_domains)
write_rules_file("adult.txt", "Adult", adult_domains)
print("All filter lists generated successfully.")
