from __future__ import annotations

import re
from pathlib import Path
from typing import Literal

import pymupdf as fitz

FONTS_DIR = Path(__file__).resolve().parent.parent.parent / "fonts"
CUSTOM_FONTS_DIR = FONTS_DIR / "custom"
WINDOWS_FONT_DIR = Path(r"C:\Windows\Fonts")

FONTS_DIR.mkdir(parents=True, exist_ok=True)
CUSTOM_FONTS_DIR.mkdir(parents=True, exist_ok=True)

WeightBucket = Literal["regular", "medium", "semibold", "bold"]

# Normalized aliases for families + Windows TTF mappings
WINDOWS_TTF_MAP: dict[tuple[str, WeightBucket, bool], list[str]] = {
    ("arial", "regular", False): ["arial.ttf"],
    ("arial", "medium", False): ["arial.ttf"],
    ("arial", "semibold", False): ["arialbd.ttf"],
    ("arial", "bold", False): ["arialbd.ttf"],
    ("arial", "regular", True): ["ariali.ttf"],
    ("arial", "bold", True): ["arialbi.ttf"],
    ("helvetica", "regular", False): ["arial.ttf"],
    ("helvetica", "medium", False): ["arial.ttf"],
    ("helvetica", "semibold", False): ["arialbd.ttf"],
    ("helvetica", "bold", False): ["arialbd.ttf"],
    ("helvetica", "regular", True): ["ariali.ttf"],
    ("helvetica", "bold", True): ["arialbi.ttf"],
    ("calibri", "regular", False): ["calibri.ttf"],
    ("calibri", "medium", False): ["calibri.ttf"],
    ("calibri", "semibold", False): ["calibrib.ttf"],
    ("calibri", "bold", False): ["calibrib.ttf"],
    ("calibri", "regular", True): ["calibrii.ttf"],
    ("calibri", "bold", True): ["calibriz.ttf"],
    ("times", "regular", False): ["times.ttf"],
    ("times", "bold", False): ["timesbd.ttf"],
    ("times", "regular", True): ["timesi.ttf"],
    ("times", "bold", True): ["timesbi.ttf"],
    ("courier", "regular", False): ["cour.ttf"],
    ("courier", "bold", False): ["courbd.ttf"],
    ("courier", "regular", True): ["couri.ttf"],
    ("courier", "bold", True): ["courbi.ttf"],
    ("segoe", "regular", False): ["segoeui.ttf"],
    ("segoe", "medium", False): ["seguisb.ttf"],
    ("segoe", "semibold", False): ["seguisb.ttf"],
    ("segoe", "bold", False): ["segoeuib.ttf"],
    ("segoe", "regular", True): ["segoeuii.ttf"],
    ("segoe", "bold", True): ["segoeuiz.ttf"],
    ("verdana", "regular", False): ["verdana.ttf"],
    ("verdana", "bold", False): ["verdanab.ttf"],
    ("verdana", "regular", True): ["verdanai.ttf"],
    ("verdana", "bold", True): ["verdanaz.ttf"],
    ("georgia", "regular", False): ["georgia.ttf"],
    ("georgia", "bold", False): ["georgiab.ttf"],
    ("georgia", "regular", True): ["georgiai.ttf"],
    ("georgia", "bold", True): ["georgiaz.ttf"],
    ("tahoma", "regular", False): ["tahoma.ttf"],
    ("tahoma", "bold", False): ["tahomabd.ttf"],
}

# E-commerce & commercial document family -> closest metric/geometric open-source family
BRAND_METRIC_ALIASES: dict[str, list[str]] = {
    "amazonember": ["OpenSans", "Lato", "IBMPlexSans", "Inter"],
    "ember": ["OpenSans", "Lato", "IBMPlexSans", "Inter"],
    "ubermove": ["PlusJakartaSans", "Inter", "DMSans", "NotoSans"],
    "okra": ["Nunito", "PlusJakartaSans", "Inter", "NotoSans"],
    "zomato": ["Nunito", "PlusJakartaSans", "Inter", "NotoSans"],
    "zepto": ["DMSans", "PlusJakartaSans", "WorkSans", "Inter"],
    "blinkit": ["DMSans", "PlusJakartaSans", "Inter", "NotoSans"],
    "swiggy": ["Lato", "PlusJakartaSans", "Inter", "NotoSans"],
    "instamart": ["Lato", "DMSans", "PlusJakartaSans", "Inter"],
    "flipkart": ["Roboto", "Inter", "OpenSans", "NotoSans"],
    "rapido": ["Poppins", "WorkSans", "Inter", "NotoSans"],
    "olacabs": ["WorkSans", "Inter", "Poppins", "NotoSans"],
    "nammayatri": ["Poppins", "PlusJakartaSans", "Inter", "NotoSans"],
    "speedee": ["Montserrat", "Barlow", "Roboto", "NotoSans"],
    "mcd": ["Montserrat", "Barlow", "Roboto", "NotoSans"],
    "dominos": ["Barlow", "Roboto", "OpenSans", "NotoSans"],
    "calibri": ["Carlito", "Inter", "OpenSans", "NotoSans"],
    "cambria": ["Caladea", "NotoSerif", "Lora"],
}

# Geometric neo-grotesque families (UberMove, Circular, SF Pro, Product Sans, etc.)
NEO_GROTESQUE_HINTS = (
    "uber",
    "circular",
    "sfpro",
    "sfui",
    "product",
    "gotham",
    "avenir",
    "proxima",
    "gilroy",
    "euclid",
    "graphik",
    "aeonik",
    "geist",
    "satoshi",
)


def _norm(name: str) -> str:
    return re.sub(r"[^a-z0-9]", "", name.lower())


def detect_font_traits(font_name: str, flags: int) -> tuple[WeightBucket, bool, bool, bool]:
    """Return (weight_bucket, is_italic, is_mono, is_serif)."""
    lower = font_name.lower()
    is_italic = bool(flags & 2) or any(k in lower for k in ("italic", "oblique", "slant"))
    is_mono = bool(flags & 1) or any(k in lower for k in ("courier", "consolas", "mono", "menlo", "fira", "jetbrains", "lmmono", "cmtt"))
    explicit_sans = any(
        k in lower
        for k in (
            "sans",
            "cmss",
            "lmsans",
            "arial",
            "helvetica",
            "inter",
            "roboto",
            "calibri",
            "segoe",
            "verdana",
            "tahoma",
            "uber",
            "ember",
            "okra",
            "zomato",
            "zepto",
            "swiggy",
        )
    ) or any(h in _norm(font_name) for h in NEO_GROTESQUE_HINTS)
    serif_keywords = (
        "times",
        "georgia",
        "cambria",
        "garamond",
        "palatino",
        "baskerville",
        "caslon",
        "serif",
        "minion",
        "charter",
        "lora",
        "playfair",
        "merriweather",
        "caladea",
        "roman",
        "cmr",
        "cmbx",
        "cmti",
        "tinos",
        "nimbusrom",
        "century",
        "bookman",
        "crimson",
        "spectral",
    )
    is_serif = (not explicit_sans) and (any(k in lower for k in serif_keywords) or bool(flags & 4))

    explicit_non_bold = any(k in lower for k in ("regular", "light", "thin", "book", "normal", "roman"))
    if any(k in lower for k in ("bold", "black", "heavy", "-bd", "bdmt")):
        weight: WeightBucket = "bold"
    elif any(k in lower for k in ("semibold", "demibold", "demi", "600")):
        weight = "semibold"
    elif any(k in lower for k in ("medium", "-med", "500")):
        weight = "medium"
    elif bool(flags & 16) and not explicit_non_bold:
        weight = "bold"
    else:
        weight = "regular"

    return weight, is_italic, is_mono, is_serif


def scan_local_fonts() -> list[dict[str, str]]:
    """Index all .ttf / .otf fonts in backend/fonts/custom/ and backend/fonts/."""
    entries: list[dict[str, str]] = []
    for folder, source in ((CUSTOM_FONTS_DIR, "custom"), (FONTS_DIR, "library")):
        if not folder.exists():
            continue
        for p in sorted(folder.iterdir()):
            if p.is_file() and p.suffix.lower() in (".ttf", ".otf"):
                entries.append(
                    {
                        "name": p.stem,
                        "norm": _norm(p.stem),
                        "path": str(p),
                        "source": source,
                    }
                )
    return entries


def _weight_suffix_candidates(weight: WeightBucket, is_italic: bool) -> list[str]:
    if is_italic:
        return ["BoldItalic", "Italic", "Regular"] if weight in ("bold", "semibold") else ["Italic", "Regular"]
    if weight == "bold":
        return ["Bold", "SemiBold", "Medium", "Regular"]
    if weight == "semibold":
        return ["SemiBold", "Bold", "Medium", "Regular"]
    if weight == "medium":
        return ["Medium", "Regular", "SemiBold"]
    return ["Regular", "Medium"]


def resolve_best_font(
    raw_font: str,
    flags: int,
    required_text: str = "",
) -> tuple[str, str | None, fitz.Font]:
    """Resolve the closest font file from custom -> downloaded library -> Windows Fonts -> Base14."""
    clean = raw_font.split("+", 1)[1] if "+" in raw_font else raw_font
    clean_norm = _norm(clean)
    weight, is_italic, is_mono, is_serif = detect_font_traits(clean, flags)
    needed_chars = [c for c in required_text if not c.isspace()]

    def _supports_text(fobj: fitz.Font) -> bool:
        if not needed_chars:
            return True
        return all(fobj.has_glyph(ord(c)) for c in needed_chars)

    local_entries = scan_local_fonts()

    # 0. Preserve native Base14 Type1 fonts (Helvetica, Times-Roman, Courier) when input is already Base14
    # and replacement text fits cleanly in WinAnsi (avoids injecting extra TTF/Type0 fonts into Type1 PDFs).
    base14_exact = {
        "helvetica": "helv",
        "helvetica-bold": "hebo",
        "helvetica-oblique": "heit",
        "helvetica-boldoblique": "hebi",
        "times-roman": "tiro",
        "times-bold": "tibo",
        "times-italic": "tiit",
        "times-bolditalic": "tibi",
        "courier": "cour",
        "courier-bold": "cobo",
        "courier-oblique": "coit",
        "courier-boldoblique": "cobi",
    }
    if "+" not in raw_font and clean.lower() in base14_exact:
        base_code = base14_exact[clean.lower()]
        base_font = fitz.Font(base_code)
        try:
            required_text.encode("cp1252")
            winansi_ok = True
        except UnicodeEncodeError:
            winansi_ok = False
        if winansi_ok and _supports_text(base_font):
            return base_code, None, base_font

    # 1. Exact or near-exact match in custom/ then library/
    for source_pref in ("custom", "library"):
        pool = [e for e in local_entries if e["source"] == source_pref]
        # Exact stem match
        for e in pool:
            if e["norm"] == clean_norm:
                fobj = fitz.Font(fontfile=e["path"])
                if _supports_text(fobj):
                    return f"lib_{e['norm'][:24]}", e["path"], fobj

        # Family + weight match in library
        base_family = re.sub(
            r"(regular|medium|semibold|demibold|bold|italic|oblique|light|thin|black|psmt|mt|variable)$",
            "",
            clean_norm,
        )
        if base_family:
            suffixes = _weight_suffix_candidates(weight, is_italic)
            for suf in suffixes:
                target_norm = _norm(f"{base_family}{suf}")
                for e in pool:
                    if e["norm"] == target_norm or (base_family in e["norm"] and suf.lower() in e["norm"]):
                        fobj = fitz.Font(fontfile=e["path"])
                        if _supports_text(fobj):
                            return f"lib_{e['norm'][:24]}", e["path"], fobj

    # 2. Windows system fonts exact family match
    for win_fam in ("calibri", "arial", "helvetica", "times", "courier", "segoe", "verdana", "georgia", "tahoma"):
        if win_fam in clean.lower():
            for w_try in (weight, "bold" if weight in ("bold", "semibold") else "regular"):
                for fname in WINDOWS_TTF_MAP.get((win_fam, w_try, is_italic), []):
                    fpath = WINDOWS_FONT_DIR / fname
                    if fpath.exists():
                        fobj = fitz.Font(fontfile=str(fpath))
                        if _supports_text(fobj):
                            return f"win_{win_fam}_{w_try}_{int(is_italic)}", str(fpath), fobj

    # 3. Brand/e-commerce metric alias + smart category fallback from downloaded Google Fonts library
    brand_candidates: list[str] = []
    for hint, fams in BRAND_METRIC_ALIASES.items():
        if hint in clean_norm:
            brand_candidates.extend(fams)

    if brand_candidates:
        fallback_families = list(dict.fromkeys(brand_candidates + ["PlusJakartaSans", "Inter", "NotoSans"]))
    elif is_mono:
        fallback_families = ["Cousine", "JetBrainsMono", "RobotoMono"]
    elif is_serif:
        fallback_families = ["Tinos", "NotoSerif", "Caladea", "Merriweather", "Lora"]
    elif any(h in clean_norm for h in NEO_GROTESQUE_HINTS):
        # Neo-grotesque sans (UberMove, Circular, etc.): PlusJakartaSans/Inter/NotoSans preserve Medium/Bold weights & ₹
        fallback_families = ["PlusJakartaSans", "Inter", "NotoSans", "DMSans", "Poppins", "Montserrat", "Mukta"]
    else:
        fallback_families = ["Inter", "NotoSans", "Roboto", "OpenSans", "Arimo", "Mukta", "PlusJakartaSans"]

    suffixes = _weight_suffix_candidates(weight, is_italic)
    for fam in fallback_families:
        for suf in suffixes:
            cand = FONTS_DIR / f"{fam}-{suf}.ttf"
            if cand.exists():
                fobj = fitz.Font(fontfile=str(cand))
                if _supports_text(fobj):
                    return f"gf_{fam}_{suf}", str(cand), fobj

    # 4. Universal Windows Arial / Segoe fallback (supports ₹ and almost all Latin/currency glyphs)
    for fname in (["arialbd.ttf", "segoeuib.ttf"] if weight in ("bold", "semibold") else ["arial.ttf", "segoeui.ttf"]):
        fpath = WINDOWS_FONT_DIR / fname
        if fpath.exists():
            fobj = fitz.Font(fontfile=str(fpath))
            if _supports_text(fobj):
                return f"win_{fname}", str(fpath), fobj

    # 5. Base14 PDF fallback
    if is_mono:
        base = "cobi" if (weight == "bold" and is_italic) else "cobo" if weight == "bold" else "coit" if is_italic else "cour"
    elif is_serif:
        base = "tibi" if (weight == "bold" and is_italic) else "tibo" if weight == "bold" else "tiit" if is_italic else "tiro"
    else:
        base = "hebi" if (weight == "bold" and is_italic) else "hebo" if weight == "bold" else "heit" if is_italic else "helv"
    return base, None, fitz.Font(base)
