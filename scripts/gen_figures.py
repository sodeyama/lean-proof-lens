#!/usr/bin/env python3
"""
公開の教材の図を lesson.json と lesson.en.json に書き込む（図の本体は共通、説明だけ日英）。

  python3 scripts/gen_figures.py

図の中の文字は記号と英字だけ（日本語版と英語版で同じ図）。色は {blue} などの名前で書く（src/core/figures.ts の contentFigure が色に置き換える）。
図はどれも直観の例で、証明ではない。
"""
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent / "content" / "lessons"


# ---- 小さな描画の道具（SVG の本体の文字列を返す） -------------------------------------------------
def t(x, y, s, c="fg", size=13, extra=""):
    return f'<text x="{x}" y="{y}" fill="{{{c}}}" font-size="{size}" {extra}>{s}</text>'


def b(s):
    return f'font-weight="bold"'


def circ(cx, cy, r, c="blue", op=0.18, dash=False, sw=1.6, fill=True):
    d = ' stroke-dasharray="6 4"' if dash else ""
    f = f'fill="{{{c}}}" fill-opacity="{op}"' if fill else 'fill="none"'
    return f'<circle cx="{cx}" cy="{cy}" r="{r}" {f} stroke="{{{c}}}" stroke-width="{sw}"{d}/>'


def ell(cx, cy, rx, ry, c="blue", op=0.18, dash=False):
    d = ' stroke-dasharray="6 4"' if dash else ""
    return f'<ellipse cx="{cx}" cy="{cy}" rx="{rx}" ry="{ry}" fill="{{{c}}}" fill-opacity="{op}" stroke="{{{c}}}" stroke-width="1.5"{d}/>'


def dot(x, y, c="fg", r=3.5):
    return f'<circle cx="{x}" cy="{y}" r="{r}" fill="{{{c}}}"/>'


def line(x1, y1, x2, y2, c="line", sw=1.4, arrow=False, dash=False):
    m = ' marker-end="url(#ar)"' if arrow else ""
    d = ' stroke-dasharray="4 3"' if dash else ""
    return f'<line x1="{x1}" y1="{y1}" x2="{x2}" y2="{y2}" stroke="{{{c}}}" stroke-width="{sw}"{m}{d}/>'


ARROW = '<defs><marker id="ar" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto"><path d="M0,0 L8,4 L0,8 z" fill="{dim}"/></marker></defs>'


def box(x, y, w, h, label, c="blue", size=13):
    return f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="6" fill="{{{c}}}" fill-opacity="0.15" stroke="{{{c}}}" stroke-width="1.4"/>' + t(x + 10, y + h / 2 + 5, label, c, size)


SUPC = '<tspan dy="-5" font-size="70%">c</tspan><tspan dy="5"></tspan>'
SUBI = '<tspan dy="3" font-size="70%">i</tspan><tspan dy="-3"></tspan>'


def svgfig(id, w, h, body, ja, en):
    return {"id": id, "kind": "svg", "w": w, "h": h, "svg": body, "caption": {"ja": ja, "en": en}}


def kind(id, spec, ja, en):
    """種類と数値で書く図（src/core/figureKinds.ts が描く）"""
    return {"id": id, **spec, "caption": {"ja": ja, "en": en}}


def venn(id, sets, universe, regions, ja, en, point=None):
    f = {"id": id, "kind": "venn", "sets": sets, "universe": universe, "regions": regions, "caption": {"ja": ja, "en": en}}
    if point:
        f["point"] = point
    return f


# ---- 教材ごとの図 ---------------------------------------------------------------------------------
F = {}  # lesson id -> {"figures": [...], "parts": {partId: [figId]}, "steps": {stepId: [figId]}}

F["logic-imp"] = {
    "figures": [
        svgfig("f.self", 320, 110, ARROW + box(20, 35, 100, 40, "hp : P") + line(124, 55, 196, 55, "dim", arrow=True) + t(140, 46, "exact", "dim", 11) + box(200, 35, 100, 40, "⊢ P", "green"),
               "仮定 hp が、そのままゴール P の証明になる", "The hypothesis hp is itself a proof of the goal P"),
        svgfig("f.k", 320, 130, ARROW + box(20, 20, 100, 36, "hp : P") + box(20, 74, 100, 36, "hq : Q", "dim") + line(124, 38, 196, 62, "dim", arrow=True) + box(200, 44, 100, 36, "⊢ P", "green") + t(130, 108, "unused", "dim", 11),
               "Q の仮定は受け取るだけで、使わなくてよい", "The hypothesis for Q is received but never used"),
        svgfig("f.mp", 320, 130, ARROW + box(14, 20, 120, 36, "hpq : P → Q", "yellow") + box(14, 74, 120, 36, "hp : P") + line(138, 38, 196, 60, "dim", arrow=True) + line(138, 92, 196, 66, "dim", arrow=True) + box(200, 44, 100, 36, "⊢ Q", "green") + t(150, 120, "hpq hp", "dim", 11),
               "P → Q に P の証明を渡すと Q の証明になる（三段論法）", "Feeding a proof of P to P → Q gives a proof of Q (modus ponens)"),
    ],
    "parts": {"self": ["f.self"], "k": ["f.k"], "mp": ["f.mp"]},
    "steps": {},
}

F["logic-and-or"] = {
    "figures": [
        svgfig("f.and", 320, 140, ARROW + box(14, 50, 90, 40, "P ∧ Q") + box(130, 14, 56, 34, "P") + box(130, 92, 56, 34, "Q", "green") + line(106, 62, 128, 34, "dim", arrow=True) + line(106, 78, 128, 106, "dim", arrow=True) + line(188, 108, 220, 78, "dim", arrow=True) + line(188, 32, 220, 62, "dim", arrow=True) + box(224, 50, 86, 40, "Q ∧ P", "yellow"),
               "「かつ」は二つを両方持っている。取り出して、順を入れ替えて組み直す", "\"And\" holds both parts. Take them out and put them back in the other order"),
        svgfig("f.or", 320, 140, ARROW + box(14, 50, 90, 40, "P ∨ Q") + line(106, 62, 140, 34, "dim", arrow=True) + line(106, 78, 140, 106, "dim", arrow=True) + box(144, 14, 50, 34, "P") + box(144, 92, 50, 34, "Q", "green") + line(196, 31, 226, 60, "dim", arrow=True) + line(196, 109, 226, 80, "dim", arrow=True) + box(230, 50, 80, 40, "Q ∨ P", "yellow") + t(200, 24, "inr", "dim", 11) + t(200, 134, "inl", "dim", 11),
               "「または」は場合分け。どちらの場合も Q ∨ P を作る", "\"Or\" means cases. Build Q ∨ P in each case"),
    ],
    "parts": {"and": ["f.and"], "or": ["f.or"]},
    "steps": {"ao.and.obtain": ["f.and"], "ao.or.cases": ["f.or"]},
}

F["intro-inter-subset"] = {
    "figures": [venn("f.inter", ["A", "B"], "U", ["ab"], "A ∩ B（色）は、A の円の中にある", "A ∩ B (shaded) lies inside the circle A")],
    "parts": {"main": ["f.inter"]},
    "steps": {},
}

F["de-morgan"] = {
    "figures": [
        venn("f.union", ["A", "B"], "U", ["outside"], "(A ∪ B)ᶜ は両方の円の外。それは Aᶜ と Bᶜ の共通部分", "(A ∪ B)ᶜ is outside both circles: the intersection of Aᶜ and Bᶜ"),
        venn("f.inter", ["A", "B"], "U", ["a", "b", "outside"], "(A ∩ B)ᶜ は重なり以外の全部。それは Aᶜ と Bᶜ の和", "(A ∩ B)ᶜ is everything except the overlap: the union of Aᶜ and Bᶜ"),
    ],
    "parts": {"union": ["f.union"], "inter": ["f.inter"]},
    "steps": {},
}

dots6 = [40 + i * 48 for i in range(6)]
F["quantifiers"] = {
    "figures": [
        svgfig("f.all", 320, 110, "".join(dot(x, 50, "blue", 6) + t(x - 8, 30, "P", "blue", 11) + t(x + 1, 30, "Q", "green", 11) for x in dots6) + t(14, 96, "∀x, P(x) ∧ Q(x)  ⟹  ∀x, P(x)", "dim", 12),
               "すべての x で P も Q も成り立つなら、すべての x で P が成り立つ", "If P and Q hold for every x, then P holds for every x"),
        svgfig("f.ex", 320, 110, "".join(dot(x, 50, "yellow" if i == 0 else "blue", 8 if i == 0 else 5) for i, x in enumerate(dots6)) + t(32, 80, "n = 0", "yellow", 12) + t(14, 102, "∀n, P(n)  ⟹  ∃n, P(n)", "dim", 12),
               "全部で成り立つなら、どれか一つ（0）を証拠に出せば「ある」が言える", "If it holds for all, one witness (0) shows that some n exists"),
        svgfig("f.ob", 320, 120, ARROW + "".join(dot(x, 40, "blue", 5) for x in dots6) + dot(dots6[3], 40, "yellow", 8) + line(dots6[3], 50, dots6[3], 80, "dim", arrow=True) + dot(dots6[3], 92, "green", 8) + t(dots6[3] + 12, 44, "P(n)", "yellow", 12) + t(dots6[3] + 12, 96, "Q(n)", "green", 12) + t(14, 114, "hpq n hn", "dim", 11),
               "「ある」の証拠 n を取り出し、P(n) → Q(n) で Q の証拠に変える", "Take out the witness n, and turn it into a witness for Q with P(n) → Q(n)"),
    ],
    "parts": {"all": ["f.all"], "ex": ["f.ex"], "ob": ["f.ob"]},
    "steps": {"q.ob.obtain": ["f.ob"]},
}

sq = 60
F["rewrite-calc"] = {
    "figures": [
        svgfig("f.rw", 320, 100, ARROW + t(30, 40, "a + 1", "fg", 18) + line(110, 34, 190, 34, "dim", arrow=True) + t(124, 26, "h : a = b", "yellow", 11) + t(200, 40, "b + 1", "green", 18) + t(30, 82, "a = b  ⟹  a + 1 = b + 1", "dim", 12),
               "等式 h で、a のところを b に書き換える", "Use the equation h to rewrite a as b"),
        svgfig("f.calc", 320, 100, dot(50, 50, "blue", 7) + dot(160, 50, "blue", 7) + dot(270, 50, "blue", 7) + t(44, 80, "a", "fg", 15) + t(154, 80, "b", "fg", 15) + t(264, 80, "c", "fg", 15) + line(58, 50, 152, 50, "yellow", 2) + line(168, 50, 262, 50, "yellow", 2) + t(98, 40, "=", "yellow", 16) + t(208, 40, "=", "yellow", 16) + '<path d="M50,30 C110,0 210,0 270,30" fill="none" stroke="{green}" stroke-dasharray="4 3"/>' + t(152, 16, "=", "green", 15),
               "等式は鎖のようにつなげられる（a = b と b = c から a = c）", "Equations chain together (a = b and b = c give a = c)"),
        svgfig("f.ring", 320, 170, f'<rect x="60" y="20" width="{sq}" height="{sq}" fill="{{blue}}" fill-opacity="0.35" stroke="{{blue}}"/><rect x="{60+sq}" y="20" width="80" height="{sq}" fill="{{yellow}}" fill-opacity="0.3" stroke="{{yellow}}"/><rect x="60" y="{20+sq}" width="{sq}" height="80" fill="{{yellow}}" fill-opacity="0.3" stroke="{{yellow}}"/><rect x="{60+sq}" y="{20+sq}" width="80" height="80" fill="{{green}}" fill-opacity="0.3" stroke="{{green}}"/>' + t(80, 56, "a²", "blue", 15) + t(148, 56, "ab", "yellow", 15) + t(80, 126, "ab", "yellow", 15) + t(148, 126, "b²", "green", 15) + t(84, 14, "a", "dim", 11) + t(154, 14, "b", "dim", 11) + t(214, 100, "(a + b)²", "fg", 14),
               "一辺 a + b の正方形は、a²・ab・ab・b² の四つに分かれる", "A square of side a + b splits into a², ab, ab, and b²"),
    ],
    "parts": {"rw": ["f.rw"], "calc": ["f.calc"], "ring": ["f.ring"]},
    "steps": {"rw.ring": ["f.ring"]},
}


def pairs_row(x0, y, k, c):
    return "".join(dot(x0 + i * 18, y, c, 5) + dot(x0 + i * 18, y + 18, c, 5) for i in range(k))


F["even-add"] = {
    "figures": [
        svgfig("f.even", 320, 120, pairs_row(30, 30, 3, "blue") + pairs_row(110, 30, 2, "green") + t(30, 18, "m = k + k", "blue", 11) + t(110, 18, "n = l + l", "green", 11) + t(190, 46, "→", "dim", 18) + pairs_row(220, 30, 3, "blue") + pairs_row(274, 30, 2, "green") + t(14, 100, "m + n = (k + l) + (k + l)", "dim", 12),
               "偶数は同じ数の 2 列。並べると m + n も同じ数の 2 列になる", "An even number is two equal rows. Put side by side, m + n is still two equal rows"),
    ],
    "parts": {"main": ["f.even"]},
    "steps": {"ev.ring": ["f.even"]},
}

n = 4
cell = 22
stairs = ""
for i in range(n + 1):
    for j in range(n):
        filled = j < i
        c = "blue" if filled else "pink"
        stairs += f'<rect x="{40 + i*cell}" y="{20 + (n-1-j)*cell}" width="{cell-2}" height="{cell-2}" rx="3" fill="{{{c}}}" fill-opacity="{0.55 if filled else 0.3}"/>'
F["induction-sum"] = {
    "figures": [
        svgfig("f.sum", 320, 140, stairs + t(40 + (n + 1) * cell + 14, 50, "0 + 1 + … + n", "blue", 12) + t(40 + (n + 1) * cell + 14, 72, "(the same, turned)", "pink", 11) + t(40 + (n + 1) * cell + 14, 100, "= n × (n + 1)", "fg", 13) + t(40, 130, "n = 4", "dim", 11),
               "0 + 1 + … + n を二つ組み合わせると、n × (n + 1) の長方形になる", "Two copies of 0 + 1 + … + n fill an n × (n + 1) rectangle"),
    ],
    "parts": {"main": ["f.sum"]},
    "steps": {"ind.succ.ring": ["f.sum"]},
}

F["injective-comp"] = {
    "figures": [
        svgfig("f.comp", 320, 150, ARROW + ell(50, 70, 32, 55, "blue") + ell(160, 70, 32, 55, "green") + ell(270, 70, 32, 55, "pink") + "".join(dot(50, 35 + i * 35) + dot(160, 25 + i * 30) + dot(270, 20 + i * 26) for i in range(3)) + dot(160, 115) + dot(270, 98) + dot(270, 124)
               + "".join(line(56, 35 + i * 35, 152, 25 + i * 30 + (i == 2) * 30, "dim", arrow=True) for i in range(3)) + line(166, 25, 262, 20, "dim", arrow=True) + line(166, 55, 262, 46, "dim", arrow=True) + line(166, 115, 262, 98, "dim", arrow=True) + line(166, 85, 262, 72, "dim", arrow=True)
               + t(42, 12, "X", "blue") + t(152, 12, "Y", "green") + t(262, 12, "Z", "pink") + t(100, 146, "f", "dim") + t(212, 146, "g", "dim"),
               "f も g も行き先が重ならないので、続けた g ∘ f も重ならない", "Neither f nor g sends two points to one, so g ∘ f does not either"),
    ],
    "parts": {"main": ["f.comp"]},
    "steps": {},
}

three = ('<defs><clipPath id="s"><circle cx="130" cy="70" r="48"/></clipPath><clipPath id="t"><circle cx="190" cy="70" r="48"/></clipPath></defs>'
         '<g clip-path="url(#s)"><g clip-path="url(#t)"><circle cx="160" cy="118" r="48" fill="{yellow}" fill-opacity="0.5"/></g></g>'
         + circ(130, 70, 48, "blue", fill=False) + circ(190, 70, 48, "green", fill=False) + circ(160, 118, 48, "pink", fill=False)
         + t(80, 34, "s", "blue", 14) + t(232, 34, "t", "green", 14) + t(214, 164, "u", "pink", 14))
F["open-inter"] = {
    "figures": [
        venn("f.inter", ["s", "t"], "X", ["ab"], "開集合二つの共通部分（色）。位相の公理で、これも開集合", "The intersection of two open sets (shaded) is open by the axioms of a topology"),
        kind("f.three", {"kind": "venn3", "sets": ["s", "t", "u"], "universe": "X", "regions": ["abc"]}, "三つの共通部分は、二つずつ二回で作れる", "Three can be intersected two at a time, twice"),
    ],
    "parts": {"lib": ["f.inter"], "axiom": ["f.inter"], "three": ["f.three"]},
    "steps": {},
}


def zone(x1, x2, c, closed_l, closed_r, label):
    s = line(x1, 60, x2, 60, c, 6)
    for x, cl in ((x1, closed_l), (x2, closed_r)):
        s += f'<circle cx="{x}" cy="60" r="6" fill="{{{c if cl else "bg"}}}" stroke="{{{c}}}" stroke-width="2"/>'
    return s + t((x1 + x2) / 2 - 18, 40, label, c, 13)


F["speed-zones"] = {
    "figures": [
        kind("f.zones", {"kind": "numberline", "range": [0, 20], "segments": [{"from": 5, "to": 10, "closed": [True, False], "label": "[a, b)"}, {"from": 10, "to": 15, "closed": [True, False], "label": "[b, c)", "color": "green"}], "points": [{"x": 10, "label": "b"}]},
             "境界の b は下のゾーンに入らず、上のゾーンに入る。二つのゾーンは重ならない", "The boundary b is not in the lower zone but is in the upper one, so the zones do not overlap"),
    ],
    "parts": {"lower": ["f.zones"], "upper": ["f.zones"], "disjoint": ["f.zones"]},
    "steps": {},
}

F["subset-trans"] = {
    "figures": [
        svgfig("f.nest", 320, 160, ell(160, 80, 140, 70, "pink") + ell(140, 82, 95, 50, "green") + ell(120, 84, 52, 30, "blue") + dot(115, 88, "yellow", 5) + t(124, 92, "x", "yellow") + t(80, 70, "A", "blue", 14) + t(205, 64, "B", "green", 14) + t(270, 40, "C", "pink", 14),
               "x ∈ A なら x ∈ B、x ∈ B なら x ∈ C。だから A の元はどれも C に入る", "x ∈ A gives x ∈ B, and x ∈ B gives x ∈ C, so every element of A is in C"),
    ],
    "parts": {"main": ["f.nest"]},
    "steps": {},
}

dist = ('<defs><clipPath id="a"><circle cx="120" cy="80" r="54"/></clipPath></defs>'
        '<g clip-path="url(#a)"><circle cx="190" cy="55" r="54" fill="{yellow}" fill-opacity="0.45"/><circle cx="190" cy="110" r="54" fill="{yellow}" fill-opacity="0.45"/></g>'
        + circ(120, 80, 54, "blue", fill=False) + circ(190, 55, 54, "green", fill=False) + circ(190, 110, 54, "pink", fill=False)
        + t(64, 40, "A", "blue", 14) + t(240, 20, "B", "green", 14) + t(240, 160, "C", "pink", 14))
F["set-distrib"] = {
    "figures": [kind("f.dist", {"kind": "venn3", "sets": ["A", "B", "C"], "universe": "U", "regions": ["ab", "ac", "abc"]},
                     "A ∩ (B ∪ C)（色）：A の中で、B か C に入るところ。それは (A ∩ B) ∪ (A ∩ C)", "A ∩ (B ∪ C) (shaded): the part of A inside B or C, which is (A ∩ B) ∪ (A ∩ C)")],
    "parts": {"main": ["f.dist"]},
    "steps": {"dist.split": ["f.dist"]},
}

pre_inter = (ARROW + ell(80, 80, 60, 65, "blue") + ell(240, 80, 60, 65, "green")
             + ell(65, 70, 30, 24, "yellow", 0.25, True) + ell(95, 92, 30, 24, "pink", 0.25, True)
             + ell(225, 65, 30, 24, "yellow", 0.25, True) + ell(255, 95, 30, 24, "pink", 0.25, True)
             + line(140, 30, 180, 30, "dim", arrow=True) + t(156, 24, "f", "dim")
             + t(212, 50, "U", "yellow", 12) + t(262, 124, "V", "pink", 12) + t(30, 46, "f⁻¹(U)", "yellow", 11) + t(86, 130, "f⁻¹(V)", "pink", 11) + t(70, 12, "X", "blue") + t(232, 12, "Y", "green"))
pre_compl = (ARROW + ell(80, 80, 60, 65, "blue", 0.12) + ell(240, 80, 60, 65, "pink", 0.25)
             + ell(240, 80, 30, 26, "bg", 1) + ell(240, 80, 30, 26, "yellow", 0.2, True)
             + ell(80, 80, 30, 26, "bg", 1) + ell(80, 80, 30, 26, "yellow", 0.2, True)
             + line(140, 30, 180, 30, "dim", arrow=True) + t(156, 24, "f", "dim")
             + t(232, 85, "U", "yellow", 12) + t(282, 30, "U" + SUPC, "pink", 12) + t(62, 85, "f⁻¹(U)", "yellow", 11) + t(70, 12, "X", "blue") + t(232, 12, "Y", "green"))
F["preimage-ops"] = {
    "figures": [
        svgfig("f.inter", 320, 150, pre_inter, "U と V の重なりに送られる点は、f⁻¹(U) と f⁻¹(V) の重なり", "Points sent into the overlap of U and V are exactly the overlap of f⁻¹(U) and f⁻¹(V)"),
        svgfig("f.compl", 320, 150, pre_compl, "U の外に送られる点は、f⁻¹(U) の外の点", "Points sent outside U are exactly the points outside f⁻¹(U)"),
    ],
    "parts": {"inter": ["f.inter"], "compl": ["f.compl"]},
    "steps": {"pre.show": ["f.inter"], "prc.show": ["f.compl"]},
}

F["image-mono"] = {
    "figures": [
        svgfig("f.mono", 320, 150, ARROW + ell(80, 80, 60, 65, "blue", 0.1) + ell(240, 80, 60, 65, "green", 0.1) + ell(80, 82, 42, 40, "pink", 0.2) + ell(72, 88, 22, 20, "yellow", 0.3) + ell(240, 82, 40, 38, "pink", 0.2) + ell(234, 88, 20, 18, "yellow", 0.3)
               + line(140, 30, 180, 30, "dim", arrow=True) + t(156, 24, "f", "dim") + t(66, 94, "A", "yellow", 12) + t(104, 64, "B", "pink", 12) + t(220, 94, "f(A)", "yellow", 11) + t(262, 60, "f(B)", "pink", 11) + t(70, 12, "X", "blue") + t(232, 12, "Y", "green"),
               "A が B の中にあれば、送った先の f(A) も f(B) の中にある", "If A lies inside B, then f(A) lies inside f(B)"),
    ],
    "parts": {"main": ["f.mono"]},
    "steps": {},
}

F["open-union"] = {
    "figures": [
        svgfig("f.pair", 320, 140, ell(120, 70, 70, 45, "blue", 0.2, True) + ell(200, 70, 70, 45, "green", 0.2, True) + t(84, 74, "U", "blue", 14) + t(224, 74, "V", "green", 14) + t(30, 132, "x ∈ U ∪ V: x is in U or in V", "dim", 11),
               "和集合の点は、U か V のどちらかに入る。そこで余裕がある（開）", "A point of the union is in U or in V, and has room there (open)"),
        svgfig("f.any", 320, 140, "".join(ell(60 + i * 50, 70 + (i % 2) * 18 - 9, 42, 34, c, 0.18, True) for i, c in enumerate(["blue", "green", "pink", "yellow", "blue"])) + t(40, 132, "⋃ U" + SUBI + " : in some U" + SUBI, "dim", 12),
               "何個でも（無限個でも）和は開。点はどれか一つの Uᵢ に入っている", "Any union, even infinite, is open: each point lies in some Uᵢ"),
    ],
    "parts": {"pair": ["f.pair"], "any": ["f.any"]},
    "steps": {},
}

F["closed-sets"] = {
    "figures": [
        svgfig("f.compl", 300, 150, '<rect x="12" y="12" width="276" height="126" rx="6" fill="{pink}" fill-opacity="0.22" stroke="{line}"/>' + ell(140, 75, 60, 42, "bg", 1) + ell(140, 75, 60, 42, "blue", 0.2, True) + t(130, 80, "U", "blue", 14) + t(222, 40, "U" + SUPC, "pink", 14) + t(20, 132, "U open ⟹ Uᶜ closed".replace("ᶜ", "c"), "dim", 11),
               "U が開なら、その補集合 Uᶜ は閉（補集合の補集合が U に戻るから）", "If U is open, its complement Uᶜ is closed (the complement of Uᶜ is U again)"),
        svgfig("f.inter", 320, 150, '<defs><clipPath id="a"><circle cx="135" cy="75" r="55"/></clipPath></defs><g clip-path="url(#a)"><circle cx="190" cy="75" r="55" fill="{yellow}" fill-opacity="0.45"/></g>' + circ(135, 75, 55, "blue", fill=False, sw=2.4) + circ(190, 75, 55, "green", fill=False, sw=2.4) + t(84, 30, "A", "blue", 14) + t(236, 30, "B", "green", 14),
               "閉集合二つの共通部分（色）。補集合は Aᶜ ∪ Bᶜ で、開集合二つの和だから開", "The intersection of two closed sets (shaded): its complement Aᶜ ∪ Bᶜ is a union of two open sets, so it is open"),
    ],
    "parts": {"compl": ["f.compl"], "inter": ["f.inter"]},
    "steps": {"ci.dm": ["f.inter"]},
}

F["continuous-comp"] = {
    "figures": [
        svgfig("f.comp", 330, 150, ARROW + ell(55, 75, 45, 60, "blue", 0.12) + ell(165, 75, 45, 60, "green", 0.12) + ell(275, 75, 45, 60, "pink", 0.12)
               + ell(55, 80, 24, 22, "yellow", 0.3, True) + ell(165, 78, 24, 22, "yellow", 0.3, True) + ell(275, 74, 24, 22, "yellow", 0.3, True)
               + line(102, 24, 128, 24, "dim", arrow=True) + line(212, 24, 238, 24, "dim", arrow=True) + t(110, 18, "f", "dim") + t(220, 18, "g", "dim")
               + t(268, 78, "W", "yellow", 12) + t(146, 112, "g⁻¹(W)", "yellow", 11) + t(24, 116, "f⁻¹(g⁻¹(W))", "yellow", 11) + t(48, 12, "X", "blue") + t(158, 12, "Y", "green") + t(268, 12, "Z", "pink"),
               "開集合 W を g で一回、f で一回引き戻すと、g ∘ f で引き戻したものと同じ。どちらも開", "Pulling W back by g and then by f is pulling it back by g ∘ f, and each step keeps it open"),
    ],
    "parts": {"main": ["f.comp"]},
    "steps": {"cc.f": ["f.comp"]},
}

F["ball-open"] = {
    "figures": [
        kind("f.ball", {"kind": "balls", "balls": [{"center": [70, 52], "r": 45, "label": "B(x, r)"}, {"center": [92, 40], "r": 17, "color": "yellow"}], "points": [{"at": [70, 52], "label": "x"}, {"at": [92, 40], "label": "y", "color": "yellow"}], "segments": [{"from": [70, 52], "to": [92, 40], "label": "d(y, x)", "color": "dim"}, {"from": [92, 40], "to": [106, 30], "label": "ε", "color": "yellow"}]},
             "球の中の点 y のまわりに、半径 ε = r − d(y, x) の小さい球が収まる（三角不等式）", "Around any point y in the ball, a smaller ball of radius ε = r − d(y, x) fits inside (triangle inequality)"),
    ],
    "parts": {"main": ["f.ball"]},
    "steps": {"bo.eps": ["f.ball"], "bo.tri": ["f.ball"]},
}

c0 = [(70, 60), (85, 48), (95, 70), (60, 78), (110, 55), (80, 88)]
c1 = [(190, 100), (205, 85), (220, 110), (180, 120), (235, 95), (210, 125)]
F["fisher-lda"] = {
    "figures": [
        kind("f.lda", {"kind": "scatter", "points": [{"x": 1, "y": 3}, {"x": 1.5, "y": 3.6}, {"x": 2, "y": 2.8}, {"x": 0.8, "y": 2.5}, {"x": 1.3, "y": 2.2}, {"x": 4, "y": 1, "group": 1}, {"x": 4.6, "y": 1.6, "group": 1}, {"x": 5, "y": 0.8, "group": 1}, {"x": 4.2, "y": 0.3, "group": 1}, {"x": 3.7, "y": 0.6, "group": 1}], "means": True, "labels": ["μ₀", "μ₁"], "arrow": {"from": [0.5, 4], "to": [5.5, 0], "label": "w"}},
             "w = S_W⁻¹(μ₁ − μ₀) の向きに射影すると、二つのクラスがよく分かれる（点は例）", "Projecting onto w = S_W⁻¹(μ₁ − μ₀) separates the two classes well (example points)"),
    ],
    "parts": {"bound": ["f.lda"], "attain": ["f.lda"]},
    "steps": {"fd.cs": ["f.lda"]},
}

F["metropolis-hastings"] = {
    "figures": [
        kind("f.flow", {"kind": "graph", "nodes": [{"id": "x", "at": [12, 50]}, {"id": "y", "at": [88, 50]}], "edges": [{"from": "x", "to": "y", "label": "π(x) q(x→y) α(x, y)", "bend": 0.45, "color": "green"}, {"from": "y", "to": "x", "label": "π(y) q(y→x) α(y, x)", "bend": 0.45, "color": "pink"}]},
             "x→y と y→x の流れが等しい（どちらも重みの小さいほう）", "The flows x→y and y→x are equal (both are the smaller weight)"),
        svgfig("f.min", 320, 130, f'<rect x="60" y="30" width="50" height="80" fill="{{blue}}" fill-opacity="0.4" stroke="{{blue}}"/><rect x="150" y="60" width="50" height="50" fill="{{green}}" fill-opacity="0.4" stroke="{{green}}"/>'
               + line(40, 60, 230, 60, "yellow", 1.6, dash=True) + t(78, 124, "a", "blue", 13) + t(168, 124, "b", "green", 13) + t(236, 64, "min(a, b)", "yellow", 12),
               "a に受理確率 min(1, b/a) を掛けると、a と b の小さいほうになる", "Multiplying a by the acceptance probability min(1, b/a) gives the smaller of a and b"),
        kind("f.mcmc", {"kind": "mcmc", "target": "0.6*exp(-(x+1.2)^2/0.5) + 0.4*exp(-(x-1.5)^2/0.98)", "step": 1, "steps": 20000, "seed": 7, "range": [-3.5, 4], "label": "target pi"},
             "提案を α で受理して 2 万歩。訪れた点のヒストグラムが目標の π に重なる（種を固定）", "Accepting proposals with α for 20,000 steps: the histogram of visited points matches the target π (fixed seed)"),
    ],
    "parts": {"lemma": ["f.min"], "balance": ["f.flow"], "prob": ["f.min"]},
    "steps": {"mh.comm": ["f.flow"]},
}


# ---- 線形代数・微分積分・最適化 -----------------------------------------------------------
F["linear-map"] = {
    "figures": [
        kind("f.grid", {"kind": "linmap", "matrix": [[1.4, 0.5], [0.25, 1]], "vectors": [{"v": [1.5, 0], "label": "au"}, {"v": [0, 1], "label": "bv"}]},
             "格子は格子に、平行四辺形は平行四辺形に写る。原点は動かない（a = 1.5, b = 1）", "The grid maps to a grid and the parallelogram to a parallelogram; the origin stays put (a = 1.5, b = 1)"),
        kind("f.map", {"kind": "map", "name": "f", "from": {"label": "V", "items": ["0", "v", "2v"]}, "to": {"label": "W", "items": ["0", "f(v)", "2 f(v)"]}, "arrows": [[0, 0], [1, 1], [2, 2]], "highlightFrom": [0], "highlightTo": [0]},
             "線形写像は 0 を 0 に、v の 2 倍を f(v) の 2 倍に送る", "A linear map sends 0 to 0, and twice v to twice f(v)"),
        kind("f.ker", {"kind": "map", "name": "f", "from": {"label": "V", "items": ["x", "y", "x + y", "z"]}, "to": {"label": "W", "items": ["0", "f(z)"]}, "arrows": [[0, 0], [1, 0], [2, 0], [3, 1]], "highlightFrom": [0, 1, 2], "highlightTo": [0]},
             "核（0 に送られる元）の二つを足しても、また 0 に送られる", "Adding two elements of the kernel (sent to 0) gives another element sent to 0"),
    ],
    "parts": {"zero": ["f.map"], "kernel": ["f.ker"]},
    "steps": {"lz.map": ["f.map"], "ka.hyp": ["f.ker"]},
}
F["deriv-square"] = {
    "figures": [
        kind("f.secant", {"kind": "function", "x": [0.3, 2.3], "y": [-0.5, 5], "curves": [{"expr": "x^2", "label": "y = x²"}, {"expr": "3*(x - 1) + 1", "label": "h = 1: slope 3", "color": "pink"}, {"expr": "2.5*(x - 1) + 1", "label": "h = 0.5: slope 2.5", "color": "yellow"}, {"expr": "2*(x - 1) + 1", "label": "tangent: slope 2", "color": "green"}], "points": [{"x": 1, "y": 1, "label": "x = 1"}, {"x": 2, "y": 4, "color": "pink"}, {"x": 1.5, "y": 2.25}]},
             "x = 1 からの割線（h = 1, 0.5）は、h を小さくすると接線（傾き 2）に近づく", "Secants from x = 1 (h = 1, 0.5) approach the tangent (slope 2) as h shrinks"),
        kind("f.dq", {"kind": "values", "var": "h", "at": [1, 0.5, 0.1, 0.01, 0.001], "rows": [{"label": "((1+h)^2 - 1)/h", "expr": "((1+h)^2 - 1)/h"}, {"label": "2 + h", "expr": "2 + h"}]},
             "x = 1 での差分商を計算した表。2 + h と同じ値で、h → 0 で 2 に近づく", "The difference quotient at x = 1, computed. It equals 2 + h and approaches 2 as h → 0"),
        kind("f.tangent", {"kind": "function", "x": [-0.5, 2.2], "y": [-1.5, 4.5], "curves": [{"expr": "x^2", "label": "y = x²"}, {"expr": "2*x - 1", "label": "slope 2 at x = 1", "color": "yellow"}], "points": [{"x": 1, "y": 1, "label": "(1, 1)"}]},
             "y = x² の x = 1 での接線の傾きは 2 · 1 = 2", "The tangent to y = x² at x = 1 has slope 2 · 1 = 2"),
    ],
    "parts": {"quot": ["f.dq"], "limit": ["f.secant"], "product": ["f.tangent"]},
    "steps": {"ds.prod": ["f.tangent"], "dsq.def": ["f.secant"]},
}
F["deriv-linear"] = {
    "figures": [
        kind("f.lin", {"kind": "function", "x": [-1.2, 1.2], "curves": [{"expr": "3*x^2 + x", "label": "3x² + x"}, {"expr": "6*x + 1", "label": "(3x² + x)' = 6x + 1", "color": "pink"}], "vlines": [{"x": -1/6, "label": "x = −1/6"}]},
             "導関数 6x + 1 が 0 になる x = −1/6 で、元の関数は向きを変える", "Where the derivative 6x + 1 is 0 (x = −1/6), the function turns around"),
        kind("f.dq7", {"kind": "values", "var": "h", "at": [1, 0.1, 0.01, 0.001], "rows": [{"label": "(f(1+h) - f(1))/h", "expr": "(3*(1+h)^2 + (1+h) - 4)/h"}]},
             "f(x) = 3x² + x の x = 1 での差分商を計算した表。7 に近づく", "The difference quotient of f(x) = 3x² + x at x = 1, computed. It approaches 7"),
    ],
    "parts": {"main": ["f.lin"]},
    "steps": {"dl.add": ["f.lin"]},
}
F["quad-min"] = {
    "figures": [kind("f.min", {"kind": "function", "x": [-1, 3], "curves": [{"expr": "x^2 - 2*x", "label": "y = x² − 2x"}, {"expr": "-1", "label": "y = −1", "color": "yellow"}], "points": [{"x": 1, "y": -1, "label": "min (1, −1)"}]},
                     "放物線はいつも y = −1 以上で、x = 1 でちょうど −1 に届く", "The parabola never goes below y = −1 and reaches it exactly at x = 1")],
    "parts": {"bound": ["f.min"], "attain": ["f.min"]},
    "steps": {"qm.close": ["f.min"]},
}
F["product-max"] = {
    "figures": [kind("f.prod", {"kind": "function", "x": [0, 2], "y": [0, 1.7], "curves": [{"expr": "x*(2 - x)", "label": "a b with a + b = 2"}, {"expr": "1", "label": "((a + b)/2)² = 1", "color": "yellow"}], "points": [{"x": 1, "y": 1, "label": "a = b = 1"}], "vlines": [{"x": 1}]},
                     "和 a + b = 2 を決めると、積 ab = a(2 − a) は a = b = 1 で最大の 1", "With a + b = 2 fixed, the product ab = a(2 − a) is largest, 1, at a = b = 1")],
    "parts": {"main": ["f.prod"]},
    "steps": {"pm.close": ["f.prod"]},
}


def _cov_points():
    """N(0, Σ) から 120 点（種を固定）。Σ = [[2, 1.2], [1.2, 1.5]]"""
    import math
    import random
    rnd = random.Random(7)
    a, b, c = 2.0, 1.2, 1.5
    l11 = math.sqrt(a)
    l21 = b / l11
    l22 = math.sqrt(c - l21 * l21)
    pts = []
    for _ in range(120):
        z1, z2 = rnd.gauss(0, 1), rnd.gauss(0, 1)
        pts.append({"x": round(l11 * z1, 2), "y": round(l21 * z1 + l22 * z2, 2)})
    n = len(pts)
    sxx = sum(q["x"] ** 2 for q in pts) / n
    sxy = sum(q["x"] * q["y"] for q in pts) / n
    syy = sum(q["y"] ** 2 for q in pts) / n
    return pts, [[a, b], [b, c]], [[round(sxx, 3), round(sxy, 3)], [round(sxy, 3), round(syy, 3)]]


_PTS, _SIG, _SN = _cov_points()
F["wishart"] = {
    "figures": [
        kind("f.cov", {"kind": "scatter", "points": _PTS, "ellipses": [{"center": [0, 0], "cov": _SIG, "label": "Σ", "color": "yellow"}, {"center": [0, 0], "cov": _SN, "label": "S/n (n = 120)", "color": "green", "dashed": True}]},
             "N(0, Σ) から 120 点。S/n の楕円（緑の点線）は、真の Σ の楕円（黄）に近い", "120 points from N(0, Σ). The ellipse of S/n (green, dashed) is close to that of the true Σ (yellow)"),
        kind("f.sim", {"kind": "simulation", "sample": {"family": "normal", "params": [0, 1]}, "size": 5, "stat": "sumsq", "draws": 4000, "seed": 11, "range": [0, 20], "bins": 32, "overlay": {"family": "chisq", "params": [5], "label": "χ²₅ density"}, "xlabel": "S₁₁/σ₁₁"},
             "乱数で S₁₁/σ₁₁ を 4000 回作ったヒストグラムと、自由度 5 のカイ二乗の密度（n = 5）", "A histogram of S₁₁/σ₁₁ made 4000 times with random numbers, and the chi-squared density with 5 degrees of freedom (n = 5)"),
        kind("f.chisq", {"kind": "density", "x": [0, 20], "dists": [{"family": "chisq", "params": [2], "label": "χ²₂"}, {"family": "chisq", "params": [5], "label": "χ²₅", "color": "yellow"}, {"family": "chisq", "params": [10], "label": "χ²₁₀", "color": "green"}]},
             "自由度 2・5・10 のカイ二乗の密度（p = 1 のウィシャート、σ² = 1）", "Chi-squared densities with 2, 5 and 10 degrees of freedom (the Wishart with p = 1 and σ² = 1)"),
        kind("f.bartlett", {"kind": "bartlett", "n": 5, "p": 3, "j": 2, "draws": 4000, "seed": 5},
             "5×3 の標準正規行列を 4000 回作って QR 分解した r₂₂² のヒストグラムと、自由度 4（= n − j + 1）のカイ二乗の密度",
             "A histogram of r₂₂² from the QR decomposition of 4000 random 5×3 standard normal matrices, and the chi-squared density with 4 (= n − j + 1) degrees of freedom"),
        kind("f.jacobian", {"kind": "jacobian", "samples": [[1.3, 0.4, 0.8], [0.7, -1.1, 2.0], [1.2, 0.3, -0.5, 0.9, 0.2, 1.4]]},
             "R → A = RᵀR のヤコビアン：数値微分で求めた |∂A/∂R| と、公式 2^p ∏ r_jj^(p+1−j) を並べた表",
             "Jacobian of R → A = RᵀR: |∂A/∂R| by numerical differentiation next to the formula 2^p ∏ r_jj^(p+1−j)"),
    ],
    "parts": {"one": ["f.chisq"]},
    "steps": {},
}


def apply(lang_file, lang):
    for lid, spec in F.items():
        p = ROOT / lid / lang_file
        d = json.loads(p.read_text(encoding="utf-8"))
        figs = []
        for f in spec["figures"]:
            g = {k: v for k, v in f.items() if k != "caption"}
            g["caption"] = f["caption"][lang]
            figs.append(g)
        d["figures"] = figs
        for part in d["parts"]:
            if part["id"] in spec["parts"]:
                part["figureIds"] = spec["parts"][part["id"]]
        for st in d["steps"]:
            if st["stepId"] in spec["steps"]:
                st["figureIds"] = spec["steps"][st["stepId"]]
            else:
                st.pop("figureIds", None)
        p.write_text(json.dumps(d, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


if __name__ == "__main__":
    missing = sorted(x.name for x in ROOT.iterdir() if x.is_dir() and x.name not in F)
    if missing:
        raise SystemExit(f"図の無い教材: {missing}")
    apply("lesson.json", "ja")
    apply("lesson.en.json", "en")
    print(f"{len(F)} 本の教材に図を書き込んだ")
