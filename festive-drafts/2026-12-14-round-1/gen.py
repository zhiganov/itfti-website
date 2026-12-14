import json, os, base64, urllib.request, concurrent.futures as cf

OUT = os.path.dirname(os.path.abspath(__file__))
KEY = os.environ["GEMINI_API_KEY"]
URL = f"https://generativelanguage.googleapis.com/v1beta/models/gemini-3-pro-image-preview:generateContent?key={KEY}"

PALETTE = (
    " Colours: deep pine green (#24583b) and dark pine (#173d28) for the evergreens, one deep seal red (#890405) for berries and ribbon, "
    "and white for snow. Nothing else: NO gold, NO yellow, NO stars, NO baubles, NO candles, NO fairy lights, NO brown pine cones, NO Santa, NO reindeer. "
    "The background is one flat even near-white paper colour (#f7f5f2) filling the whole image, full-bleed, no frame, no border, no margin, no shadow, no vignette. "
    "ABSOLUTELY NO TEXT, NO LETTERS, NO NUMBERS anywhere."
)

STYLES = {
    "linocut": "Drawn as a two-colour linocut relief print: bold carved shapes, crisp edges, visible gouge marks inside the green, snow left as uncut paper. Flat colour, no gradients.",
    "gouache": "Painted in opaque gouache like a careful botanical illustration: each species clearly recognisable, soft brush edges, flat paper behind, no photo realism.",
    "cutpaper": "Made as a flat cut-paper illustration: layered paper shapes with clean scissor-cut edges, no texture photo, no drop shadows, graphic and simple.",
}

GARLAND = (
    "A long horizontal Christmas garland seen flat from the front, for the top of a web page. A straight thin line runs along the very top edge, "
    "and the garland hangs from it in four shallow even swags across the full width, touching both side edges. It is woven from four different evergreens, "
    "each easy to tell apart: fir (flat needles in two neat rows along each twig), spruce (short stiff needles all round the twig), "
    "pine (long soft needles in bundles), and cedar (flat lacy sprays of tiny scales). Where the swags are tied up to the line there is a small red ribbon bow "
    "and a cluster of red berries. Snow rests on the top edges of the branches. The garland fills only the top third of the image; the rest is empty paper. "
)

TREELINE = (
    "A wide horizontal winter treeline for the bottom of a web page: a row of about nine conifer trees of different heights standing on a straight flat "
    "snowy ground line that runs along the very bottom edge, across the full width. Four different species, each easy to tell apart and repeated: "
    "a narrow fir with flat layered branches, a dense spruce with drooping tiers, a tall pine with a bare trunk and a loose crown of long-needled clumps, "
    "and a broad cedar with flat horizontal shelves of foliage. Snow sits thickly on the branches. One small red bird sits on a branch, and a few red berries "
    "hang on one low shrub. Gentle snowflakes fall in the empty sky above. The trees fill only the bottom half of the image. "
)

MOCK = (
    "Edit this screenshot of a web page into a Christmas version, keeping every word, heading, link and the layout exactly as they are, same fonts, same red colour. "
    "Add exactly three things: (1) a full-width evergreen garland hanging in shallow swags from the thick red line under the header, mixed fir, spruce, pine and cedar, "
    "with small red ribbon bows and red berries where the swags are tied up, snow on its branches; (2) white snowflakes of different sizes falling gently over the whole page, "
    "behind the text, each flake with a very faint grey-blue edge so it shows on the near-white paper; (3) a row of snowy conifer trees of different species standing "
    "on the thick red line above the footer, along its full width. "
)

JOBS = {}
for s, style in STYLES.items():
    JOBS[f"garland-{s}"] = (GARLAND + style + PALETTE, "21:9", None)
    JOBS[f"treeline-{s}"] = (TREELINE + style + PALETTE, "21:9", None)
    JOBS[f"mock-{s}"] = (MOCK + "The garland and trees are " + style.lower() + " NO gold, NO stars, NO baubles, NO lights.", "4:5", "reference-guild-page.png")

def gen(name, job):
    prompt, ratio, ref = job
    open(os.path.join(OUT, f"{name}.prompt.txt"), "w", encoding="utf-8").write(prompt + (f"\n[reference: {ref}]" if ref else ""))
    parts = []
    if ref:
        parts.append({"inline_data": {"mime_type": "image/png", "data": base64.b64encode(open(os.path.join(OUT, ref), "rb").read()).decode()}})
    parts.append({"text": prompt})
    body = json.dumps({"contents": [{"parts": parts}],
        "generationConfig": {"responseModalities": ["IMAGE"], "imageConfig": {"aspectRatio": ratio}}}).encode()
    req = urllib.request.Request(URL, data=body, headers={"Content-Type": "application/json", "User-Agent": "img-gen/1.0"})
    try:
        with urllib.request.urlopen(req, timeout=240) as r:
            j = json.load(r)
    except Exception as e:
        return f"{name}: ERROR {e}"
    for c in j.get("candidates", []):
        for p in c.get("content", {}).get("parts", []):
            d = p.get("inlineData") or p.get("inline_data")
            if d and d.get("data"):
                ext = ".png" if "png" in d.get("mimeType", "") else ".jpg"
                open(os.path.join(OUT, name + ext), "wb").write(base64.b64decode(d["data"]))
                return f"{name}: ok"
    return f"{name}: NO IMAGE {json.dumps(j)[:300]}"

with cf.ThreadPoolExecutor(max_workers=9) as ex:
    for res in ex.map(lambda kv: gen(*kv), JOBS.items()):
        print(res)
