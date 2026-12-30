"""화면만 보고 아이템을 검증합니다.

게임 안에 연결하지 않습니다. 사람처럼 화면을 캡처하고 마우스와 키보드로만 조작하므로,
테스트용 연결을 붙일 수 없는 자체 엔진 게임에도 쓸 수 있는 구조입니다.

한 항목의 흐름: 화면 캡처 -> OCR 2개로 각각 판독 -> 두 판독이 같은지 -> 기준 데이터와 같은지
Fail이 나오면 게임을 초기화하고 처음부터 다시 테스트합니다. 같은 곳에서 같은 값으로 반복될 때만
결함으로 확정하고, 어느 데이터를 고쳐야 하는지 보고합니다.
"""
import argparse, json, sys, time
from pathlib import Path

import mss
import numpy as np
import pyautogui
import pyperclip
from PIL import Image

import readers

HERE = Path(__file__).parent
SPEC = json.loads((HERE / "data/items.json").read_text(encoding="utf-8"))
CONFIG = json.loads((HERE / "config.json").read_text(encoding="utf-8"))
PASTE_KEY = "command" if sys.platform == "darwin" else "ctrl"
MAX_TRY = 3   # 두 OCR의 판독이 다를 때 다시 캡처하는 횟수
MAX_RUN = 3   # Fail이 나온 아이템을 테스트하는 총 횟수
HITS = 2
pyautogui.PAUSE = 0.03
pyautogui.FAILSAFE = True  # 마우스를 화면 왼쪽 위 구석으로 옮기면 즉시 멈춥니다.


# ---------- 판정 ----------
def judge(a, b, expected):
    """OCR 두 개가 일치하는 것은 '제대로 읽었다'는 근거일 뿐이고, '값이 맞다'는 근거는 기준 데이터입니다."""
    letters = lambda t: t.replace(" ", "")
    if not letters(a) or letters(a) != letters(b):
        return "HOLD"  # 판독을 믿을 수 없음. Pass로 넘기지 않고 사람이 확인합니다.
    if letters(a) != letters(expected):
        return "FAIL"
    # 글자는 같고 띄어쓰기만 다른 경우: EasyOCR은 '은빛 창'을 '은빛창'으로 붙여 읽을 때가 있습니다.
    # 하나라도 기준과 똑같이 읽었으면 Pass, 둘 다 기준과 다르면 띄어쓰기 오류일 수 있어 사람이 확인합니다.
    return "PASS" if expected in (a, b) else "HOLD"


def expected_of(item):
    """기대값은 화면이 아니라 기준 데이터에서 계산합니다."""
    base, defense = SPEC["baseAttack"], SPEC["monsterDefense"]
    opt = item["option"] or {}
    bonus = opt.get("value", 0) if opt.get("kind") == "attack" else 0
    fire = opt.get("value", 0) if opt.get("kind") == "fire" else 0
    attack = base + item["attack"] + bonus
    plus = lambda label, v: f" + {label} {v}" if v else ""
    return {
        "option": f"화염 피해 +{fire}" if fire else f"추가 공격력 +{bonus}" if bonus else None,
        "attack": attack,
        "attack_how": f"기본 {base} + 무기 {item['attack']}{plus('추가', bonus)} = {attack}",
        "damage": attack - defense + fire,
        "damage_how": f"공격력 {attack} - 방어 {defense}{plus('화염', fire)} = {attack - defense + fire}",
    }


# ---------- 화면 ----------
class Screen:
    def __init__(self):
        self.sct = mss.mss()
        self.ox, self.oy = CONFIG["window"]

    def grab(self, region):
        x, y, w, h = CONFIG["regions"][region]
        shot = self.sct.grab({"left": self.ox + x, "top": self.oy + y, "width": w, "height": h})
        return Image.frombytes("RGB", shot.size, shot.rgb)

    def move(self, point, seconds=0.25):
        x, y = CONFIG["points"][point]
        pyautogui.moveTo(self.ox + x, self.oy + y, seconds, pyautogui.easeInOutQuad)

    def click(self, point, times=1):
        self.move(point)
        pyautogui.click(clicks=times, interval=0.09)

    def command(self, text):
        self.click("command")
        pyperclip.copy(text)
        pyautogui.hotkey(PASTE_KEY, "v")
        time.sleep(0.1)
        pyautogui.press("enter")
        time.sleep(0.15)


def white_pixels(img):
    """대미지 숫자는 순백색입니다. 숫자가 화면에 떠 있는지 판단하는 데 씁니다."""
    return int((np.asarray(img).min(axis=2) > 235).sum())


def capture_hit(screen):
    """타격 순간부터 짧은 간격으로 연속 캡처하고, 숫자가 가장 뚜렷한 장면부터 돌려줍니다."""
    end = time.time() + 3
    while white_pixels(screen.grab("damage")) > 40 and time.time() < end:
        time.sleep(0.05)  # 앞 숫자가 사라질 때까지 기다립니다.
    pyautogui.click()
    shots, start = [], time.time()
    while time.time() - start < 1.0:
        shots.append(screen.grab("damage"))
        time.sleep(0.03)
    shots = [s for s in shots if white_pixels(s) > 150]
    return sorted(shots, key=white_pixels, reverse=True)[:: max(1, len(shots) // 6)]


# ---------- 검증 ----------
class Checker:
    def __init__(self, screen, out, notify=lambda kind, data: None):
        self.screen, self.out, self.notify = screen, out, notify
        self.results, self.round = [], 1

    def check(self, item, step, label, kind, expected, how, shots):
        """shots: 캡처를 돌려주는 함수(다시 찍을 수 있는 화면) 또는 이미 찍어 둔 캡처 목록(타격 순간)"""
        expected, tries = str(expected), []
        self.notify("check", {"item": item["name"], "label": label})
        for n in range(MAX_TRY):
            img = shots() if callable(shots) else shots[n] if n < len(shots) else None
            if img is None:
                break
            clean = readers.prepare(img, kind)
            a, b = readers.tesseract(clean, kind), readers.easy(clean, kind)
            tries.append((img, clean, a, b))
            if judge(a, b, expected) != "HOLD":
                break
        img, clean, a, b = tries[-1] if tries else (None, None, "", "")
        verdict = judge(a, b, expected)
        name = f"{item['id']}_{len(self.results):03d}"
        if img:
            img.save(self.out / f"{name}.png")
            clean.save(self.out / f"{name}_ocr.png")
        row = {"id": item["id"], "item": item["name"], "round": self.round, "step": step, "label": label, "tesseract": a, "easyocr": b,
               "expected": expected, "how": how, "tries": len(tries), "verdict": verdict, "capture": name if img else None}
        self.results.append(row)
        self.notify("verdict", row)
        print(f"  {verdict:<4} {label:<12} 판독 {a!r} / {b!r}  기준 {expected!r}" + (f"  ({len(tries)}회)" if len(tries) > 1 else ""))
        return verdict

    def run(self, item):
        s, want = self.screen, expected_of(item)
        grab = lambda region: lambda: s.grab(region)
        self.notify("item", {"item": item["name"], "id": item["id"], "round": self.round})
        print(item["id"], item["name"], f"({self.round}번째 테스트)" if self.round > 1 else "")

        s.command(f"@아이템추가 {item['id']}")
        s.click("inventory")
        s.move("idle")
        time.sleep(0.2)
        self.check(item, "표시", "아이템 이름", "text", item["name"], "기준 데이터의 이름", grab("name"))
        self.check(item, "표시", "표시 공격력", "text", f"공격력 {item['attack']}", "기준 데이터의 공격력", grab("item_attack"))
        if want["option"]:
            self.check(item, "표시", "옵션 문구", "text", want["option"], "기준 데이터의 옵션", grab("option"))

        s.click("slot", 2)
        time.sleep(0.25)
        self.check(item, "착용", "캐릭터 공격력", "number", want["attack"], want["attack_how"], grab("character_attack"))

        s.move("monster")
        for n in range(HITS):
            self.check(item, "전투", f"대미지 {n + 1}타", "damage", want["damage"], want["damage_how"], capture_hit(s))

        s.click("slot", 2)
        time.sleep(0.25)
        self.check(item, "해제", "해제 후 공격력", "number", SPEC["baseAttack"], f"기본 {SPEC['baseAttack']}", grab("character_attack"))


# Fail이 확정됐을 때 어느 데이터를 확인해야 하는지
FIX_HINT = {
    "아이템 이름": "이름 텍스트 데이터", "표시 공격력": "아이템 공격력 데이터", "옵션 문구": "옵션 텍스트 데이터",
    "캐릭터 공격력": "아이템 공격력 데이터", "대미지": "대미지 계산 또는 옵션 적용", "해제 후 공격력": "착용 해제 처리",
}


def conclude(runs):
    """같은 아이템을 여러 번 테스트한 결과를 하나로 정리합니다."""
    first = {r["label"]: r for r in runs[0]}
    confirmed, doubt = [], [r for r in runs[0] if r["verdict"] == "HOLD"]
    for label, r in first.items():
        if r["verdict"] != "FAIL":
            continue
        again = [next(x for x in run if x["label"] == label) for run in runs]
        same = sum(x["verdict"] == "FAIL" and x["tesseract"] == r["tesseract"] for x in again)
        # 매번 같은 값으로 틀려야 결함입니다. 한 번이라도 다르면 판독이나 타이밍 문제일 수 있어 사람이 봅니다.
        (confirmed if same == len(runs) == MAX_RUN else doubt).append({**r, "repeat": f"{same}/{len(runs)}"})
    return "FAIL" if confirmed else "HOLD" if doubt else "PASS", confirmed


def main(reset, out="result", notify=lambda kind, data: None, items=None):
    """reset: 게임을 처음 상태로 되돌리는 함수. 앞 결함이 다음 결과를 오염시키지 않게 합니다."""
    out = Path(out)
    out.mkdir(parents=True, exist_ok=True)
    readers.warm_up()
    checker, summary, defects = Checker(Screen(), out, notify), [], []
    for item in items or SPEC["items"]:
        runs = []
        for checker.round in range(1, MAX_RUN + 1):
            reset()
            before = len(checker.results)
            checker.run(item)
            runs.append(checker.results[before:])
            if not any(r["verdict"] == "FAIL" for r in runs[0]):
                break  # Fail이 없으면 다시 테스트하지 않습니다.
        verdict, confirmed = conclude(runs)
        defects += confirmed
        summary.append({"id": item["id"], "item": item["name"], "verdict": verdict, "runs": len(runs)})
        notify("item_done", {**summary[-1], "defects": confirmed})
        print(f"  => {verdict}\n")

    data = {"summary": summary, "defects": defects, "checks": checker.results}
    (out / "results.json").write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")
    lines = ["# 결함 보고", "", "| 아이템 | 항목 | 기준 | 화면 | 반복 | 확인할 곳 |", "|---|---|---|---|---|---|"]
    for d in defects:
        hint = next(v for k, v in FIX_HINT.items() if d["label"].startswith(k))
        lines.append(f"| {d['item']} | {d['label']} | {d['expected']} | {d['tesseract']} | {d['repeat']} | {hint} |")
    (out / "report.md").write_text("\n".join(lines) + "\n", encoding="utf-8")
    count = [s["verdict"] for s in summary]
    print(f"아이템 {len(count)}개: PASS {count.count('PASS')}, FAIL {count.count('FAIL')}, 재확인 {count.count('HOLD')}")
    return data


def reset_browser():
    """샘플 게임은 새로고침으로 초기화합니다."""
    pyautogui.press("f5") if sys.platform != "darwin" else pyautogui.hotkey("command", "r")
    time.sleep(1.2)


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default="result")
    ap.add_argument("--window", type=int, nargs=2, metavar=("X", "Y"), help="게임 화면 왼쪽 위의 화면 좌표")
    args = ap.parse_args()
    if args.window:
        CONFIG["window"] = args.window
    main(reset_browser, args.out)
