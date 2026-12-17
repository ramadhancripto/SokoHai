#!/usr/bin/env python3
"""Build a signed debug APK for twa-project using d8/aapt2/apksigner (no Gradle).

Uses already-compiled TWA classes + Maven artifacts (cache, then download).
Does not disable D8. Debug keystore only.
"""
from __future__ import annotations

import os
import shutil
import subprocess
import sys
import tempfile
import zipfile
import xml.etree.ElementTree as ET
from pathlib import Path
from urllib.request import urlopen, Request

ROOT = Path("/home/user/SokoHai")
TWA = ROOT / "twa-project"
SDK = Path("/home/user/android-sdk")
BT = SDK / "build-tools" / "35.0.0"
ANDROID_JAR = SDK / "platforms" / "android-36" / "android.jar"
CACHE = Path.home() / ".gradle" / "caches" / "modules-2" / "files-2.1"
OUT = ROOT / "apk-build"
DOWNLOADS = ROOT / "downloads"
NS = {"m": "http://maven.apache.org/POM/4.0.0"}

D8 = BT / "d8"
ZIPALIGN = BT / "zipalign"
APKSIGNER = BT / "apksigner"
AAPT = BT / "aapt"

APP_CLASSES = TWA / "app/build/intermediates/javac/debug/compileDebugJavaWithJavac/classes"
RES_AP_ = TWA / "app/build/intermediates/linked_resources_binary_format/debug/processDebugResources/linked-resources-binary-format-debug.ap_"

ROOT_DEPS = [
    ("com.google.androidbrowserhelper", "androidbrowserhelper", "2.8.0"),
    ("com.google.android.play", "app-update", "2.1.0"),
]

SKIP_ART = {
    "kotlin-bom",
    "kotlinx-coroutines-bom",
    "annotations",  # jetbrains sometimes; keep androidx.annotation
}
SKIP_GROUP_PREFIX = ("org.jetbrains.kotlinx",)


def run(cmd, **kw):
    print("+", " ".join(map(str, cmd)))
    subprocess.check_call(cmd, **kw)


def find_cache_file(group: str, art: str, ver: str, ext: str) -> Path | None:
    base = CACHE / group / art / ver
    if not base.is_dir():
        return None
    hits = list(base.rglob(f"{art}-{ver}.{ext}"))
    return hits[0] if hits else None


def download(group: str, art: str, ver: str, ext: str, dest: Path) -> bool:
    gpath = group.replace(".", "/")
    urls = [
        f"https://dl.google.com/dl/android/maven2/{gpath}/{art}/{ver}/{art}-{ver}.{ext}",
        f"https://repo1.maven.org/maven2/{gpath}/{art}/{ver}/{art}-{ver}.{ext}",
    ]
    dest.parent.mkdir(parents=True, exist_ok=True)
    for url in urls:
        try:
            print("GET", url)
            req = Request(url, headers={"User-Agent": "SokoHai-apk-build"})
            with urlopen(req, timeout=60) as r, open(dest, "wb") as f:
                shutil.copyfileobj(r, f)
            if dest.stat().st_size > 32:
                return True
        except Exception as e:
            print("  miss", e)
            if dest.exists():
                dest.unlink()
    return False


def artifact_file(group: str, art: str, ver: str, ext: str) -> Path | None:
    hit = find_cache_file(group, art, ver, ext)
    if hit:
        return hit
    dest = OUT / "m2" / group / art / ver / f"{art}-{ver}.{ext}"
    if dest.exists() and dest.stat().st_size > 32:
        return dest
    if download(group, art, ver, ext, dest):
        return dest
    return None


def parse_pom(path: Path):
    tree = ET.parse(path)
    root = tree.getroot()
    deps = []
    for d in root.findall("m:dependencies/m:dependency", NS) or root.findall("dependencies/dependency"):
        def t(tag):
            el = d.find(f"m:{tag}", NS)
            if el is None:
                el = d.find(tag)
            return (el.text or "").strip() if el is not None and el.text else ""
        scope = t("scope") or "compile"
        if scope in ("test", "provided", "system"):
            continue
        g, a, v = t("groupId"), t("artifactId"), t("version")
        if not g or not a or not v or v.startswith("${"):
            continue
        v = v.strip()
        if v.startswith("[") and v.endswith("]") and "," not in v:
            v = v[1:-1]
        if not v or v[0] in "($":
            continue
        if a in SKIP_ART or g.startswith(SKIP_GROUP_PREFIX):
            continue
        if a.endswith("-bom"):
            continue
        deps.append((g, a, v))
    return deps


def ver_key(v: str):
    parts = []
    for p in v.replace("-", ".").split("."):
        if p.isdigit():
            parts.append((0, int(p)))
        else:
            parts.append((1, p))
    return parts


def collect_jars() -> list[Path]:
    chosen: dict[tuple[str, str], tuple[str, Path | None]] = {}
    q = list(ROOT_DEPS)
    while q:
        g, a, v = q.pop(0)
        prev = chosen.get((g, a))
        if prev is not None and ver_key(prev[0]) >= ver_key(v):
            continue
        pom = artifact_file(g, a, v, "pom")
        if pom:
            try:
                q.extend(parse_pom(pom))
            except Exception as e:
                print("pom parse", pom, e)
        aar = find_cache_file(g, a, v, "aar") or artifact_file(g, a, v, "aar")
        jar = None if aar else (find_cache_file(g, a, v, "jar") or artifact_file(g, a, v, "jar"))
        if aar:
            extract = OUT / "aar" / g / a / v
            extract.mkdir(parents=True, exist_ok=True)
            cj = extract / "classes.jar"
            if not cj.exists():
                with zipfile.ZipFile(aar) as z:
                    if "classes.jar" in z.namelist():
                        z.extract("classes.jar", extract)
            if cj.exists() and cj.stat().st_size > 0:
                chosen[(g, a)] = (v, cj)
                print("AAR", g, a, v, cj.stat().st_size)
            else:
                print("AAR no classes", g, a, v)
                chosen[(g, a)] = (v, None)
        elif jar:
            chosen[(g, a)] = (v, jar)
            print("JAR", g, a, v, jar.stat().st_size)
        else:
            print("MISSING", g, a, v)
            chosen[(g, a)] = (v, None)
    return [p for _, p in chosen.values() if p is not None]


def ensure_debug_keystore() -> Path:
    ks = Path.home() / ".android" / "debug.keystore"
    ks.parent.mkdir(parents=True, exist_ok=True)
    if ks.exists():
        return ks
    run([
        "keytool", "-genkeypair", "-keystore", str(ks), "-storepass", "android",
        "-alias", "androiddebugkey", "-keypass", "android", "-keyalg", "RSA",
        "-keysize", "2048", "-validity", "10000",
        "-dname", "CN=Android Debug,O=Android,C=US",
    ])
    return ks


def main() -> int:
    for p in (D8, ZIPALIGN, APKSIGNER, AAPT, ANDROID_JAR, APP_CLASSES, RES_AP_):
        if not Path(p).exists():
            print("missing", p)
            return 2
    OUT.mkdir(parents=True, exist_ok=True)
    DOWNLOADS.mkdir(parents=True, exist_ok=True)

    jars = collect_jars()
    print("classpath jars", len(jars))
    dexdir = OUT / "dex"
    if dexdir.exists():
        shutil.rmtree(dexdir)
    dexdir.mkdir()

    app_jar = OUT / "app-classes.jar"
    with zipfile.ZipFile(app_jar, "w") as z:
        for p in APP_CLASSES.rglob("*.class"):
            z.write(p, str(p.relative_to(APP_CLASSES)))
    print("app jar", app_jar.stat().st_size)

    # App classes first, then libs. d8 compiles + dexes.
    inputs = [str(app_jar)] + [str(j) for j in jars]
    listfile = OUT / "d8-inputs.txt"
    listfile.write_text("\n".join(inputs))
    cmd = [
        str(D8), "--min-api", "24", "--lib", str(ANDROID_JAR),
        "--output", str(dexdir),
    ] + inputs
    run(cmd)
    dexes = sorted(dexdir.glob("classes*.dex"))
    if not dexes:
        print("d8 produced no dex")
        return 1
    print("d8 ok", [d.name for d in dexes], "total", sum(d.stat().st_size for d in dexes))

    unsigned = OUT / "unsigned.apk"
    shutil.copy2(RES_AP_, unsigned)
    with zipfile.ZipFile(unsigned, "a", compression=zipfile.ZIP_DEFLATED) as z:
        existing = set(z.namelist())
        for d in dexes:
            if d.name in existing:
                # zipfile cannot replace easily; rebuild
                raise SystemExit("ap_ already contains " + d.name)
            z.write(d, d.name)

    aligned = OUT / "aligned.apk"
    run([str(ZIPALIGN), "-f", "-p", "4", str(unsigned), str(aligned)])

    ks = ensure_debug_keystore()
    signed = DOWNLOADS / "SokoHai-com.sokohai.app-debug.apk"
    if signed.exists():
        signed.unlink()
    run([
        str(APKSIGNER), "sign",
        "--ks", str(ks),
        "--ks-key-alias", "androiddebugkey",
        "--ks-pass", "pass:android",
        "--key-pass", "pass:android",
        "--out", str(signed),
        str(aligned),
    ])
    run([str(APKSIGNER), "verify", "--verbose", str(signed)])
    run([str(AAPT), "dump", "badging", str(signed)])
    print("APK_READY", signed, signed.stat().st_size)
    return 0


if __name__ == "__main__":
    sys.exit(main())
