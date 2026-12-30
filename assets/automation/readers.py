"""같은 캡처를 서로 다른 OCR 두 개로 읽습니다. 구조가 다른 엔진이라 같은 실수를 할 가능성이 낮습니다."""
import re

import numpy as np
import pytesseract
from PIL import Image, ImageOps

_easy = None


def warm_up():
    global _easy
    if _easy is None:
        import easyocr
        _easy = easyocr.Reader(["ko", "en"], gpu=False, verbose=False)


def prepare(img, kind):
    """OCR이 읽기 쉽게 흰 바탕에 검은 글자로 바꿉니다."""
    if kind == "damage":
        # 순백색 숫자만 남기고, 숫자가 있는 부분만 잘라냅니다.
        mask = np.asarray(img).min(axis=2) > 215
        ys, xs = np.where(mask)
        if len(xs) == 0:
            return Image.new("L", (200, 100), 255)
        gray = Image.fromarray(np.where(mask, 0, 255).astype("uint8"))
        gray = gray.crop((xs.min(), ys.min(), xs.max() + 1, ys.max() + 1))
        scale = 3
    else:
        gray = ImageOps.autocontrast(ImageOps.invert(img.convert("L")), cutoff=1)
        scale = 4
    gray = gray.resize((gray.width * scale, gray.height * scale), Image.LANCZOS)
    return ImageOps.expand(gray, 30, 255)


def tidy(text, kind):
    if kind in ("damage", "number"):
        return "".join(re.findall(r"\d", text))
    return re.sub(r"\s+", " ", text).strip()


def tesseract(img, kind):
    digits = kind != "text"
    config = "--psm 7" + (" -c tessedit_char_whitelist=0123456789" if digits else "")
    return tidy(pytesseract.image_to_string(img, lang="eng" if digits else "kor", config=config), kind)


def easy(img, kind):
    warm_up()
    allow = "0123456789" if kind != "text" else None
    found = _easy.readtext(np.asarray(img), detail=1, allowlist=allow)
    found.sort(key=lambda r: r[0][0][0])
    return tidy(" ".join(r[1] for r in found), kind)
