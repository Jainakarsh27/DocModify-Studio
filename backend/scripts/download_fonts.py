"""Download open-source Google Docs, Microsoft-compatible & e-commerce fonts and instantiate crisp static TTFs with accurate font name tables."""
from __future__ import annotations

from pathlib import Path
import httpx
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer

FONTS_DIR = Path(__file__).resolve().parent.parent / "fonts"
VAR_CACHE_DIR = FONTS_DIR / "_var_cache"
FONTS_DIR.mkdir(parents=True, exist_ok=True)
VAR_CACHE_DIR.mkdir(parents=True, exist_ok=True)

# Variable fonts instantiated into static weights (400/500/600/700) with accurate OS/2 + name tables
VARIABLE_FONTS: dict[str, tuple[str, str, dict[str, int]]] = {
    "Inter": (
        "Inter",
        "https://raw.githubusercontent.com/google/fonts/main/ofl/inter/Inter%5Bopsz%2Cwght%5D.ttf",
        {"Regular": 400, "Medium": 500, "SemiBold": 600, "Bold": 700},
    ),
    "PlusJakartaSans": (
        "Plus Jakarta Sans",
        "https://raw.githubusercontent.com/google/fonts/main/ofl/plusjakartasans/PlusJakartaSans%5Bwght%5D.ttf",
        {"Regular": 400, "Medium": 500, "SemiBold": 600, "Bold": 700},
    ),
    "DMSans": (
        "DM Sans",
        "https://raw.githubusercontent.com/google/fonts/main/ofl/dmsans/DMSans%5Bopsz%2Cwght%5D.ttf",
        {"Regular": 400, "Medium": 500, "SemiBold": 600, "Bold": 700},
    ),
    "Montserrat": (
        "Montserrat",
        "https://raw.githubusercontent.com/google/fonts/main/ofl/montserrat/Montserrat%5Bwght%5D.ttf",
        {"Regular": 400, "Medium": 500, "SemiBold": 600, "Bold": 700},
    ),
    "Roboto": (
        "Roboto",
        "https://raw.githubusercontent.com/google/fonts/main/ofl/roboto/Roboto%5Bwdth%2Cwght%5D.ttf",
        {"Regular": 400, "Medium": 500, "Bold": 700},
    ),
    "OpenSans": (
        "Open Sans",
        "https://raw.githubusercontent.com/google/fonts/main/ofl/opensans/OpenSans%5Bwdth%2Cwght%5D.ttf",
        {"Regular": 400, "Medium": 500, "SemiBold": 600, "Bold": 700},
    ),
    "NotoSans": (
        "Noto Sans",
        "https://raw.githubusercontent.com/google/fonts/main/ofl/notosans/NotoSans%5Bwdth%2Cwght%5D.ttf",
        {"Regular": 400, "Medium": 500, "SemiBold": 600, "Bold": 700},
    ),
    "WorkSans": (
        "Work Sans",
        "https://raw.githubusercontent.com/google/fonts/main/ofl/worksans/WorkSans%5Bwght%5D.ttf",
        {"Regular": 400, "Medium": 500, "SemiBold": 600, "Bold": 700},
    ),
    "Manrope": (
        "Manrope",
        "https://raw.githubusercontent.com/google/fonts/main/ofl/manrope/Manrope%5Bwght%5D.ttf",
        {"Regular": 400, "Medium": 500, "SemiBold": 600, "Bold": 700},
    ),
    "Nunito": (
        "Nunito",
        "https://raw.githubusercontent.com/google/fonts/main/ofl/nunito/Nunito%5Bwght%5D.ttf",
        {"Regular": 400, "SemiBold": 600, "Bold": 700},
    ),
    "IBMPlexSans": (
        "IBM Plex Sans",
        "https://raw.githubusercontent.com/google/fonts/main/ofl/ibmplexsans/IBMPlexSans%5Bwdth%2Cwght%5D.ttf",
        {"Regular": 400, "Medium": 500, "SemiBold": 600, "Bold": 700},
    ),
    "SourceSans3": (
        "Source Sans 3",
        "https://raw.githubusercontent.com/google/fonts/main/ofl/sourcesans3/SourceSans3%5Bwght%5D.ttf",
        {"Regular": 400, "SemiBold": 600, "Bold": 700},
    ),
    "Rubik": (
        "Rubik",
        "https://raw.githubusercontent.com/google/fonts/main/ofl/rubik/Rubik%5Bwght%5D.ttf",
        {"Regular": 400, "Medium": 500, "Bold": 700},
    ),
    "Mulish": (
        "Mulish",
        "https://raw.githubusercontent.com/google/fonts/main/ofl/mulish/Mulish%5Bwght%5D.ttf",
        {"Regular": 400, "Medium": 500, "SemiBold": 600, "Bold": 700},
    ),
    "Raleway": (
        "Raleway",
        "https://raw.githubusercontent.com/google/fonts/main/ofl/raleway/Raleway%5Bwght%5D.ttf",
        {"Regular": 400, "Medium": 500, "SemiBold": 600, "Bold": 700},
    ),
    "Quicksand": (
        "Quicksand",
        "https://raw.githubusercontent.com/google/fonts/main/ofl/quicksand/Quicksand%5Bwght%5D.ttf",
        {"Regular": 400, "Medium": 500, "SemiBold": 600, "Bold": 700},
    ),
    "Karla": (
        "Karla",
        "https://raw.githubusercontent.com/google/fonts/main/ofl/karla/Karla%5Bwght%5D.ttf",
        {"Regular": 400, "Medium": 500, "SemiBold": 600, "Bold": 700},
    ),
    "Oswald": (
        "Oswald",
        "https://raw.githubusercontent.com/google/fonts/main/ofl/oswald/Oswald%5Bwght%5D.ttf",
        {"Regular": 400, "Medium": 500, "Bold": 700},
    ),
    "NotoSerif": (
        "Noto Serif",
        "https://raw.githubusercontent.com/google/fonts/main/ofl/notoserif/NotoSerif%5Bwdth%2Cwght%5D.ttf",
        {"Regular": 400, "Bold": 700},
    ),
    "Merriweather": (
        "Merriweather",
        "https://raw.githubusercontent.com/google/fonts/main/ofl/merriweather/Merriweather%5Bopsz%2Cwdth%2Cwght%5D.ttf",
        {"Regular": 400, "Bold": 700},
    ),
    "PlayfairDisplay": (
        "Playfair Display",
        "https://raw.githubusercontent.com/google/fonts/main/ofl/playfairdisplay/PlayfairDisplay%5Bwght%5D.ttf",
        {"Regular": 400, "Bold": 700},
    ),
    "Lora": (
        "Lora",
        "https://raw.githubusercontent.com/google/fonts/main/ofl/lora/Lora%5Bwght%5D.ttf",
        {"Regular": 400, "Bold": 700},
    ),
    "JetBrainsMono": (
        "JetBrains Mono",
        "https://raw.githubusercontent.com/google/fonts/main/ofl/jetbrainsmono/JetBrainsMono%5Bwght%5D.ttf",
        {"Regular": 400, "Medium": 500, "Bold": 700},
    ),
    "RobotoMono": (
        "Roboto Mono",
        "https://raw.githubusercontent.com/google/fonts/main/ofl/robotomono/RobotoMono%5Bwght%5D.ttf",
        {"Regular": 400, "Medium": 500, "Bold": 700},
    ),
}

# Static fonts (Google Docs core, Microsoft Office metric-compatible, Indian e-commerce Mukta/Hind/Poppins)
STATIC_FONTS: dict[str, str] = {
    "Poppins-Regular.ttf": "https://raw.githubusercontent.com/google/fonts/main/ofl/poppins/Poppins-Regular.ttf",
    "Poppins-Medium.ttf": "https://raw.githubusercontent.com/google/fonts/main/ofl/poppins/Poppins-Medium.ttf",
    "Poppins-SemiBold.ttf": "https://raw.githubusercontent.com/google/fonts/main/ofl/poppins/Poppins-SemiBold.ttf",
    "Poppins-Bold.ttf": "https://raw.githubusercontent.com/google/fonts/main/ofl/poppins/Poppins-Bold.ttf",
    "Poppins-Italic.ttf": "https://raw.githubusercontent.com/google/fonts/main/ofl/poppins/Poppins-Italic.ttf",
    "Lato-Regular.ttf": "https://raw.githubusercontent.com/google/fonts/main/ofl/lato/Lato-Regular.ttf",
    "Lato-Bold.ttf": "https://raw.githubusercontent.com/google/fonts/main/ofl/lato/Lato-Bold.ttf",
    "Lato-Italic.ttf": "https://raw.githubusercontent.com/google/fonts/main/ofl/lato/Lato-Italic.ttf",
    "Lato-BoldItalic.ttf": "https://raw.githubusercontent.com/google/fonts/main/ofl/lato/Lato-BoldItalic.ttf",
    "Mukta-Regular.ttf": "https://raw.githubusercontent.com/google/fonts/main/ofl/mukta/Mukta-Regular.ttf",
    "Mukta-Medium.ttf": "https://raw.githubusercontent.com/google/fonts/main/ofl/mukta/Mukta-Medium.ttf",
    "Mukta-SemiBold.ttf": "https://raw.githubusercontent.com/google/fonts/main/ofl/mukta/Mukta-SemiBold.ttf",
    "Mukta-Bold.ttf": "https://raw.githubusercontent.com/google/fonts/main/ofl/mukta/Mukta-Bold.ttf",
    "Hind-Regular.ttf": "https://raw.githubusercontent.com/google/fonts/main/ofl/hind/Hind-Regular.ttf",
    "Hind-Medium.ttf": "https://raw.githubusercontent.com/google/fonts/main/ofl/hind/Hind-Medium.ttf",
    "Hind-SemiBold.ttf": "https://raw.githubusercontent.com/google/fonts/main/ofl/hind/Hind-SemiBold.ttf",
    "Hind-Bold.ttf": "https://raw.githubusercontent.com/google/fonts/main/ofl/hind/Hind-Bold.ttf",
    "Barlow-Regular.ttf": "https://raw.githubusercontent.com/google/fonts/main/ofl/barlow/Barlow-Regular.ttf",
    "Barlow-Medium.ttf": "https://raw.githubusercontent.com/google/fonts/main/ofl/barlow/Barlow-Medium.ttf",
    "Barlow-SemiBold.ttf": "https://raw.githubusercontent.com/google/fonts/main/ofl/barlow/Barlow-SemiBold.ttf",
    "Barlow-Bold.ttf": "https://raw.githubusercontent.com/google/fonts/main/ofl/barlow/Barlow-Bold.ttf",
    "Ubuntu-Regular.ttf": "https://raw.githubusercontent.com/google/fonts/main/ufl/ubuntu/Ubuntu-Regular.ttf",
    "Ubuntu-Medium.ttf": "https://raw.githubusercontent.com/google/fonts/main/ufl/ubuntu/Ubuntu-Medium.ttf",
    "Ubuntu-Bold.ttf": "https://raw.githubusercontent.com/google/fonts/main/ufl/ubuntu/Ubuntu-Bold.ttf",
    "PTSans-Regular.ttf": "https://raw.githubusercontent.com/google/fonts/main/ofl/ptsans/PTSans-Regular.ttf",
    "PTSans-Bold.ttf": "https://raw.githubusercontent.com/google/fonts/main/ofl/ptsans/PTSans-Bold.ttf",
    "FiraSans-Regular.ttf": "https://raw.githubusercontent.com/google/fonts/main/ofl/firasans/FiraSans-Regular.ttf",
    "FiraSans-Medium.ttf": "https://raw.githubusercontent.com/google/fonts/main/ofl/firasans/FiraSans-Medium.ttf",
    "FiraSans-SemiBold.ttf": "https://raw.githubusercontent.com/google/fonts/main/ofl/firasans/FiraSans-SemiBold.ttf",
    "FiraSans-Bold.ttf": "https://raw.githubusercontent.com/google/fonts/main/ofl/firasans/FiraSans-Bold.ttf",
    # Microsoft Office & Google Docs metric-compatible (Arial, Times New Roman, Courier New, Calibri, Cambria)
    "Arimo-Regular.ttf": "https://raw.githubusercontent.com/google/fonts/main/apache/arimo/Arimo%5Bwght%5D.ttf",
    "Tinos-Regular.ttf": "https://raw.githubusercontent.com/google/fonts/main/apache/tinos/Tinos-Regular.ttf",
    "Tinos-Bold.ttf": "https://raw.githubusercontent.com/google/fonts/main/apache/tinos/Tinos-Bold.ttf",
    "Cousine-Regular.ttf": "https://raw.githubusercontent.com/google/fonts/main/apache/cousine/Cousine-Regular.ttf",
    "Cousine-Bold.ttf": "https://raw.githubusercontent.com/google/fonts/main/apache/cousine/Cousine-Bold.ttf",
    "Carlito-Regular.ttf": "https://raw.githubusercontent.com/google/fonts/main/ofl/carlito/Carlito-Regular.ttf",
    "Carlito-Bold.ttf": "https://raw.githubusercontent.com/google/fonts/main/ofl/carlito/Carlito-Bold.ttf",
    "Carlito-Italic.ttf": "https://raw.githubusercontent.com/google/fonts/main/ofl/carlito/Carlito-Italic.ttf",
    "Carlito-BoldItalic.ttf": "https://raw.githubusercontent.com/google/fonts/main/ofl/carlito/Carlito-BoldItalic.ttf",
    "Caladea-Regular.ttf": "https://raw.githubusercontent.com/google/fonts/main/ofl/caladea/Caladea-Regular.ttf",
    "Caladea-Bold.ttf": "https://raw.githubusercontent.com/google/fonts/main/ofl/caladea/Caladea-Bold.ttf",
}


def _fix_name_table(tt: TTFont, display_family: str, weight_name: str) -> None:
    """Update OpenType name table so instantiated static fonts report accurate Bold/Medium/SemiBold names."""
    name_tbl = tt["name"]
    ps_family = display_family.replace(" ", "")
    full_name = f"{display_family} {weight_name}"
    ps_name = f"{ps_family}-{weight_name}"
    subfamily = "Bold" if weight_name == "Bold" else "Regular"
    typographic_sub = weight_name

    # Remove old records for key nameIDs and write clean Windows + Mac Unicode names
    for nid in (1, 2, 4, 6, 16, 17):
        name_tbl.removeNames(nameID=nid)

    mappings = {
        1: display_family if weight_name in ("Regular", "Bold") else f"{display_family} {weight_name}",
        2: subfamily,
        4: full_name,
        6: ps_name,
        16: display_family,
        17: typographic_sub,
    }
    for nid, text in mappings.items():
        name_tbl.setName(text, nid, 3, 1, 0x409)  # Windows Unicode BMP English


def main() -> None:
    total_static = 0
    with httpx.Client(follow_redirects=True, timeout=25.0) as client:
        for fname, url in STATIC_FONTS.items():
            dest = FONTS_DIR / fname
            if dest.exists() and dest.stat().st_size > 10_000:
                total_static += 1
                continue
            try:
                r = client.get(url)
                if r.status_code == 200 and len(r.content) > 10_000:
                    dest.write_bytes(r.content)
                    print(f"STATIC OK  {fname}")
                    total_static += 1
                else:
                    print(f"STATIC ERR {fname} -> {r.status_code}")
            except Exception as exc:
                print(f"STATIC ERR {fname} -> {exc}")

        for family_key, (display_name, url, weights) in VARIABLE_FONTS.items():
            var_path = VAR_CACHE_DIR / f"{family_key}-Var.ttf"
            if not var_path.exists() or var_path.stat().st_size < 10_000:
                try:
                    r = client.get(url)
                    if r.status_code != 200 or len(r.content) < 10_000:
                        print(f"VAR ERR {family_key} -> {r.status_code}")
                        continue
                    var_path.write_bytes(r.content)
                except Exception as exc:
                    print(f"VAR ERR {family_key} -> {exc}")
                    continue

            for w_name, w_val in weights.items():
                out_file = FONTS_DIR / f"{family_key}-{w_name}.ttf"
                try:
                    tt = TTFont(str(var_path))
                    axes = {a.axisTag: a.defaultValue for a in tt["fvar"].axes} if "fvar" in tt else {}
                    loc: dict[str, float] = {"wght": float(w_val)}
                    if "wdth" in axes:
                        loc["wdth"] = 100.0
                    if "opsz" in axes:
                        loc["opsz"] = axes["opsz"]
                    static_tt = instancer.instantiateVariableFont(tt, loc)
                    _fix_name_table(static_tt, display_name, w_name)
                    static_tt.save(str(out_file))
                    print(f"INST OK    {out_file.name}")
                    total_static += 1
                except Exception as exc:
                    print(f"INST ERR   {out_file.name} -> {exc}")

    print(f"Total static TTF fonts ready in {FONTS_DIR}: {total_static}")


if __name__ == "__main__":
    main()
