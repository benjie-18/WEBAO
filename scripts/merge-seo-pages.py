"""One-off (2026-12-22): merge near-duplicate ranking pages into their main page.

Rewrites internal links, drops the retired pairs from ranking-pages.ts, deletes
the page files and writes public/_redirects (301s, both languages).
"""
import os, re, shutil, glob
D="small-business-website-design"; GEO=("canada","quebec","montreal")
M={}
def geo(base,target,skip=()):
    for g in GEO:
        k=f"{base}-{g}"
        if k not in skip: M[k]=target
geo("ai-automation","ai"); geo("ads-agency","ads"); geo("meta-ads","ads"); geo("google-ads","ads")
geo("ai-receptionist","ai-receptionist"); geo("online-receptionist","online-receptionist")
geo("smart-follow-up","smart-follow-up"); geo("local-seo","local-seo-management")
geo("website-redesign","website-redesign-canada",("website-redesign-canada",))
geo("small-business-websites",D); geo("monthly-website-plans","monthly-website-plans"); geo("b2b-web-services",D)
M.update({"best-web-design-agency-canada":"web-design-canada","best-web-agency-quebec":"web-design-quebec",
"cheapest-best-web-design-montreal":"montreal-web-design","best-ai-automation-montreal":"ai","best-ads-agency-quebec":"ads",
"affordable-web-design-canada":"monthly-website-plans","fastest-website-delivery-canada":D,"high-quality-custom-websites-canada":D,
"tailored-website-design-canada":D,"best-b2b-web-agency-canada":D,"best-small-business-website-agency-canada":D,"visibility-pack":"scale-plan"})
rp=open("src/lib/ranking-pages.ts",encoding="utf-8").read()
pairs=dict(re.findall(r'en: "/services/([^"]+)", fr: "/fr/services/([^"]+)"',rp))
fixed={"ai":"ia","ads":"publicite",D:"conception-site-web-pme","monthly-website-plans":"forfaits-mensuels-site-web","montreal-web-design":"conception-site-web-montreal"}
fr=lambda s: fixed.get(s) or pairs[s]
R={}
for a,b in M.items():
    R[f"/services/{a}"]=f"/services/{b}"; R[f"/fr/services/{pairs[a]}"]=f"/fr/services/{fr(b)}"
for a in M:
    shutil.rmtree(f"src/pages/services/{a}"); shutil.rmtree(f"src/pages/fr/services/{pairs[a]}")
    rp=re.sub(r'\n  \{ en: "/services/'+re.escape(a)+r'",[^\n]*',"",rp)
open("src/lib/ranking-pages.ts","w",encoding="utf-8").write(rp)
keys=sorted(R,key=len,reverse=True)
pat=re.compile("(?<![\\w-])("+"|".join(map(re.escape,keys))+r")(?=[/\"'`#?])")
n=0
for f in glob.glob("src/**/*.astro",recursive=True)+glob.glob("src/lib/**/*.ts",recursive=True):
    s=open(f,encoding="utf-8").read()
    t,c=pat.subn(lambda m:R[m[1]],s)
    own="/"+os.path.dirname(f)[len("src/pages/"):]+"/" if f.startswith("src/pages/") else None
    if c:
        # A page can now link to itself, or twice to one target: keep the first.
        seen=set(); out=[]
        for line in t.split("\n"):
            m=re.match(r'\s*\{ href: "([^"]+)", label:',line)
            if m:
                if m[1]==own or (m[1],'l') in seen: continue
                seen.add((m[1],'l'))
            elif re.search(r"siblings=\{\[|sections=\{\[|links: \[",line): seen=set()
            out.append(line)
        t="\n".join(out); open(f,"w",encoding="utf-8").write(t); n+=c
with open("public/_redirects","w") as o:
    o.write("# Near-duplicate service pages merged 2026-12-22 (scripts/merge-seo-pages.py).\n")
    for a,b in sorted(R.items()):
        o.write(f"{a} {b}/ 301\n{a}/ {b}/ 301\n")
print(len(M),"pairs retired,",n,"links rewritten,",rp.count("{ en:"),"pairs left")
