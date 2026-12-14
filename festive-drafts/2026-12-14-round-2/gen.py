import json, os, base64, urllib.request, concurrent.futures as cf

OUT = os.path.dirname(os.path.abspath(__file__))
KEY = os.environ["GEMINI_API_KEY"]
URL = f"https://generativelanguage.googleapis.com/v1beta/models/gemini-3-pro-image:generateContent?key={KEY}"

COMMON = (
    " Keep the exact style of the reference: a two-colour linocut relief print, bold carved shapes, crisp edges, visible gouge marks inside the green, "
    "snow left as uncut paper. Colours only deep pine green (#24583b), dark pine (#173d28) and one deep seal red (#890405). "
    "NO gold, NO yellow, NO stars, NO baubles, NO lights, NO brown. NO snowflakes in the air. "
    "The background is one flat even near-white paper colour (#f7f5f2) filling the whole image, full-bleed, no frame, no border, no margin, no shadow. "
    "ABSOLUTELY NO TEXT, NO LETTERS, NO NUMBERS."
)

GARLAND = ("Redraw the garland from the reference with one change: there is NO line along the top. The bows are tied right at the very top edge of the image, "
           "so the garland looks as if it hangs from the edge itself. Mixed fir, spruce, pine and cedar, red ribbon bows and red berry clusters at each tie point, "
           "snow on the upper edges of the branches. ")
TREE = ("Redraw the treeline from the reference with these changes: NO ground line and NO ground strip. The base of every trunk touches the very bottom edge of the image, "
        "with only a small heap of white snow at each base. Keep the four species clearly different: narrow fir, dense spruce, tall bare-trunked pine with long-needled clumps, "
        "broad cedar with flat horizontal shelves. Keep the small red bird and the low shrub with red berries. ")

JOBS = {
  "garland-wide-a": (GARLAND + "Four even swags across the full width, touching both side edges. The garland fills only the top third of the image.", "21:9", "ref-garland.jpg"),
  "garland-wide-b": (GARLAND + "Four even swags across the full width, touching both side edges. The garland fills only the top third of the image.", "21:9", "ref-garland.jpg"),
  "garland-phone":  (GARLAND + "Only TWO even swags across the full width, touching both side edges, with three bows. The garland fills only the top third of the image.", "16:9", "ref-garland.jpg"),
  "treeline-wide-a": (TREE + "About nine trees spread evenly across the full width. The trees fill only the bottom half of the image.", "21:9", "ref-treeline.jpg"),
  "treeline-wide-b": (TREE + "About nine trees spread evenly across the full width. The trees fill only the bottom half of the image.", "21:9", "ref-treeline.jpg"),
  "treeline-phone":  (TREE + "Only FOUR trees, one of each species, spread across the full width, the red bird on the pine. The trees fill only the bottom half of the image.", "16:9", "ref-treeline.jpg"),
}

def gen(name, job):
    prompt, ratio, ref = job
    prompt += COMMON
    open(os.path.join(OUT, f"{name}.prompt.txt"), "w", encoding="utf-8").write(prompt + f"\n[model: gemini-3-pro-image] [reference: {ref}]")
    parts = [{"inline_data": {"mime_type": "image/jpeg", "data": base64.b64encode(open(os.path.join(OUT, ref), "rb").read()).decode()}}, {"text": prompt}]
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
                return f"{name}: ok {ext}"
    return f"{name}: NO IMAGE {json.dumps(j)[:300]}"

with cf.ThreadPoolExecutor(max_workers=6) as ex:
    for res in ex.map(lambda kv: gen(*kv), JOBS.items()):
        print(res)
