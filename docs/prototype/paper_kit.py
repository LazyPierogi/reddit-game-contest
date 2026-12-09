"""Paper prototype kit for the Diorama Puzzle.

One source for the paper rules, the three test puzzles, and their solutions.
Run `python3 docs/prototype/paper_kit.py` to verify every listed solution
and regenerate `paper-kit.html` (print on A4).
"""

from collections import deque
from pathlib import Path

ROWS = "ABCDEF"

# ---------------------------------------------------------------- rules

FLOW_THROUGH = {None, "bridge"}          # on water, these let water flow
CARVABLE = {"wall", "block"}             # masonry: the pickaxe can open it
ANCHORS = {"spring", "jetty", "home", "bakery", "oak", "millA"}


def coords(n):
    return [(r, c) for r in range(n) for c in range(n)]


def nbrs(n, rc):
    r, c = rc
    for dr, dc in ((1, 0), (-1, 0), (0, 1), (0, -1)):
        if 0 <= r + dr < n and 0 <= c + dc < n:
            yield (r + dr, c + dc)


def parse(cell):
    """'C3' -> (2, 2)."""
    return (ROWS.index(cell[0]), int(cell[1:]) - 1)


def build(puzzle, solution):
    """Return board dict: rc -> {base, struct, carved, who}. Raises on illegal placement."""
    n = puzzle["size"]
    board = {rc: {"base": "meadow", "struct": None, "carved": False, "who": None} for rc in coords(n)}
    for kind, cell, *who in puzzle["anchors"]:
        board[parse(cell)].update(struct=kind, who=who[0] if who else None)
    for kind, cell in puzzle.get("start", []):
        board[parse(cell)]["struct"] = kind
    used = {}
    for kind, cells in solution["place"].items():
        for cell in cells:
            b = board[parse(cell)]
            used[kind] = used.get(kind, 0) + 1
            if kind == "water":
                assert b["struct"] in (None, *CARVABLE) and b["base"] == "meadow", f"water on {cell}"
                b["base"] = "water"
            elif kind == "bridge":
                assert b["base"] == "water" and b["struct"] is None, f"bridge on {cell}"
                b["struct"] = "bridge"
            elif kind in ("wall", "block"):
                assert b["struct"] is None, f"{kind} on {cell}"
                b["struct"] = kind
            else:  # house, tree, mill
                assert b["struct"] is None and b["base"] == "meadow", f"{kind} on {cell}"
                b["struct"] = kind
    for cell in solution.get("pickaxe", []):
        b = board[parse(cell)]
        assert b["struct"] in CARVABLE and not b["carved"], f"pickaxe on {cell}"
        b["carved"] = True
        used["pickaxe"] = used.get("pickaxe", 0) + 1
    for kind, count in used.items():
        assert count <= puzzle["set"].get(kind, 0), f"{kind}: used {count} > set {puzzle['set'].get(kind, 0)}"
    return board


def flows(b):
    if b["base"] != "water":
        return False
    return b["struct"] in FLOW_THROUGH or (b["struct"] in CARVABLE and b["carved"])


def walkable(b):
    s = b["struct"]
    if s == "bridge" or s == "block":           # bridge deck or masonry top
        return True
    if s == "wall":                              # carved wall on meadow is a gate
        return b["carved"] and b["base"] == "meadow"
    return s is None and b["base"] == "meadow"


def find(board, kind, who=None):
    return [rc for rc, b in board.items() if b["struct"] == kind and (who is None or b["who"] == who)]


def flowing_cells(board, n):
    spring = find(board, "spring")[0]
    seen, q = set(), deque(x for x in nbrs(n, spring) if flows(board[x]))
    seen.update(q)
    while q:
        for x in nbrs(n, q.popleft()):
            if x not in seen and flows(board[x]):
                seen.add(x)
                q.append(x)
    return seen


def walk(board, n, start, goal):
    q = deque(x for x in nbrs(n, start) if walkable(board[x]))
    seen = set(q)
    while q:
        cur = q.popleft()
        if goal in nbrs(n, cur):
            return True
        for x in nbrs(n, cur):
            if x not in seen and walkable(board[x]):
                seen.add(x)
                q.append(x)
    return False


def cluster(board, n, kinds, seed=None):
    """Largest orthogonal component of cells whose struct is in kinds (or the one containing seed)."""
    best, seen = 0, set()
    for rc in board:
        if rc in seen or board[rc]["struct"] not in kinds:
            continue
        comp, q = {rc}, deque([rc])
        while q:
            for x in nbrs(n, q.popleft()):
                if x not in comp and board[x]["struct"] in kinds:
                    comp.add(x)
                    q.append(x)
        seen |= comp
        if seed is not None and seed in comp:
            return len(comp)
        best = max(best, len(comp))
    return 0 if seed is not None else best


def check_goal(board, n, goal):
    fl = flowing_cells(board, n)
    kind = goal["type"]
    if kind == "boat":
        return any(x in fl for x in nbrs(n, find(board, "jetty")[0]))
    if kind == "mill":
        mills = find(board, "millA") + find(board, "mill")
        return any(any(x in fl for x in nbrs(n, m)) for m in mills)
    if kind == "walk":
        return walk(board, n, parse(goal["from"]), parse(goal["to"]))
    if kind == "houses":
        return cluster(board, n, {"house", "home"}, seed=parse(goal["home"])) >= goal["n"]
    if kind == "forest":
        return cluster(board, n, {"tree"}) >= goal["n"]
    if kind == "riverside":
        return sum(1 for h in find(board, "house") if any(x in fl for x in nbrs(n, h))) >= goal["n"]
    raise ValueError(kind)


def score(puzzle, solution):
    board = build(puzzle, solution)
    n = puzzle["size"]
    main = check_goal(board, n, puzzle["main"])
    stars = [check_goal(board, n, s) for s in puzzle["stars"]]
    return main, stars


# ---------------------------------------------------------------- puzzles
# Anchors: (kind, cell, label). Start: carvable masonry placed before play.

PUZZLES = [
    {
        "id": 1,
        "title": "Mario and the storm",
        "difficulty": "Easy",
        "scene": "Mario the fisherman must sail home before the storm, then fetch bread from the bakery.",
        "size": 5,
        "anchors": [("spring", "B1"), ("jetty", "D5"), ("home", "A3", "Mario"), ("bakery", "E3")],
        "start": [],
        "set": {"water": 6, "bridge": 1, "block": 1, "house": 2, "mill": 1, "pickaxe": 1},
        "main": {"type": "boat", "text": "The boat reaches the jetty"},
        "stars": [
            {"type": "walk", "from": "A3", "to": "E3", "text": "Mario walks from his house to the bakery"},
            {"type": "houses", "home": "A3", "n": 3, "text": "Three houses stand together, Mario's included"},
            {"type": "mill", "text": "A mill turns"},
        ],
        "solutions": [
            {"name": "Intended: bridge",
             "place": {"water": ["B2", "C2", "C3", "C4", "D4"], "bridge": ["C3"], "house": ["A2", "A4"], "mill": ["D2"]}},
            {"name": "Alternative: masonry block + pickaxe underpass",
             "place": {"water": ["B2", "C2", "C3", "C4", "D4"], "block": ["C3"], "house": ["A2", "A4"], "mill": ["D2"]},
             "pickaxe": ["C3"]},
            {"name": "Alternative: river along row B, bridge at Mario's door",
             "place": {"water": ["B2", "B3", "B4", "C4", "D4"], "bridge": ["B3"], "house": ["A2", "A4"], "mill": ["C2"]}},
            {"name": "Trap: mill at Mario's door walls him in",
             "place": {"water": ["B2", "C2", "C3", "C4", "D4"], "bridge": ["C3"], "house": ["A2", "A4"], "mill": ["B3"]},
             "expect_fail": True},
        ],
        "watch": [
            "Does the tester read the flowing water as 'the river stops here'?",
            "Does anyone try 'Bring to life' before the river is finished? (Encourage it.)",
            "Do they find the masonry-plus-pickaxe crossing without a hint?",
            "Trap: with houses at A2 and A4, Mario's only exit is B3. Anything placed there (mill, house) walls him in.",
        ],
    },
    {
        "id": 2,
        "title": "Barb's mill runs dry",
        "difficulty": "Medium",
        "scene": "The old town wall cut off Barb's mill from the spring. Bring the water back.",
        "size": 5,
        "anchors": [("spring", "A3"), ("millA", "E2", "Barb's mill"), ("home", "A5", "Barb")],
        "start": [("wall", "C1"), ("wall", "C2"), ("wall", "C3"), ("wall", "C4"), ("wall", "C5")],
        "set": {"water": 4, "block": 1, "house": 2, "tree": 3, "pickaxe": 2},
        "main": {"type": "mill", "text": "Barb's mill turns"},
        "stars": [
            {"type": "walk", "from": "A5", "to": "E2", "text": "Barb walks from her house to her mill"},
            {"type": "forest", "n": 3, "text": "3 trees grow side by side"},
            {"type": "riverside", "n": 2, "text": "Two houses stand on the riverbank"},
        ],
        "solutions": [
            {"name": "Intended: river bends left, Barb keeps her side",
             "place": {"water": ["A2", "B2", "C2", "D2"], "house": ["B1", "D1"], "tree": ["A4", "B4", "B3"]},
             "pickaxe": ["C2", "C5"]},
            {"name": "Trap: straight river cuts Barb off (needs a third strike)",
             "place": {"water": ["B3", "C3", "D3", "E3"], "house": ["B2", "D2"], "tree": ["D4", "E4", "E5"]},
             "pickaxe": ["C3", "C5"], "expect_fail": True},
        ],
        "watch": [
            "Do they understand that the wall is carvable without being told? (Crack texture on the wall cards.)",
            "Do they spend the first strike on the water arch, then discover they need a gate for Barb?",
            "The shortest river (straight down) puts Barb on the wrong side. Do they discover the bend, and how?",
            "Does the forest compete with Barb's walking route on the right side?",
        ],
    },
    {
        "id": 3,
        "title": "Lantern night",
        "difficulty": "Hard",
        "scene": "Tonight is the lantern festival. Barb must reach the bakery, and the river boat brings the lanterns.",
        "size": 6,
        "anchors": [("spring", "A1"), ("jetty", "F6"), ("home", "A6", "Barb"), ("bakery", "F1")],
        "start": [("wall", "D1"), ("wall", "D2"), ("wall", "D3")],
        "set": {"water": 9, "block": 1, "house": 3, "mill": 1, "pickaxe": 2},
        "main": {"type": "boat", "text": "The lantern boat reaches the jetty"},
        "stars": [
            {"type": "walk", "from": "A6", "to": "F1", "text": "Barb walks from her house to the bakery"},
            {"type": "houses", "home": "A6", "n": 4, "text": "Four houses stand together, Barb's included"},
            {"type": "mill", "text": "A mill turns"},
        ],
        "solutions": [
            {"name": "Intended: underpass at D4 plus gate at D3",
             "place": {"water": ["A2", "B2", "B3", "C3", "C4", "D4", "E4", "E5", "F5"], "block": ["D4"],
                       "house": ["A5", "A4", "A3"], "mill": ["B4"]},
             "pickaxe": ["D4", "D3"]},
            {"name": "Trap: houses around Barb's door",
             "place": {"water": ["A2", "B2", "B3", "C3", "C4", "D4", "E4", "E5", "F5"], "block": ["D4"],
                       "house": ["A5", "B6", "B5"], "mill": ["C2"]},
             "pickaxe": ["D4", "D3"], "expect_fail": True},
        ],
        "watch": [
            "How long until they notice that a single crossing cell must touch land on both sides?",
            "Do they try the water arch through the old wall and then run out of strikes?",
            "Do the four houses box Barb in? Does the tester see why on 'Bring to life'?",
            "Is this too hard for a 2 to 4 minute daily? Note the time to the first star and to three stars.",
        ],
    },
]


def verify():
    ok = True
    for p in PUZZLES:
        for s in p["solutions"]:
            main, stars = score(p, s)
            full = main and all(stars)
            expected = not s.get("expect_fail")
            status = "OK " if full == expected else "BAD"
            ok &= full == expected
            print(f"{status} #{p['id']} {s['name']}: main={main} stars={stars}")
    return ok


# ---------------------------------------------------------------- printable kit

GLYPH = {
    "spring": ("Spring", "#5b8fb0", "#fff"), "jetty": ("Jetty", "#7a5a3a", "#fff"),
    "home": ("Home", "#c46a4a", "#fff"), "bakery": ("Bakery", "#d9a441", "#2b2420"),
    "millA": ("Mill", "#8a6e4b", "#fff"), "oak": ("Oak", "#4f7a4a", "#fff"),
    "wall": ("Wall", "#b9ada0", "#2b2420"),
}
TILES = {  # label, fill, ink, how many to print
    "water": ("Water", "#8fc1d9", "#1d3b4a", 10), "bridge": ("Bridge", "#b88a5a", "#fff", 2),
    "block": ("Masonry block", "#cfc3b4", "#2b2420", 2), "house": ("House", "#e08a6a", "#fff", 4),
    "tree": ("Tree", "#7fa86f", "#fff", 4), "mill": ("Mill", "#a78761", "#fff", 2),
    "pickaxe": ("Pickaxe use", "#f2ead9", "#2b2420", 3), "arch": ("Carved opening", "#2b2420", "#fff", 4),
}


def board_html(p):
    n = p["size"]
    starts = {parse(c): k for k, c in p["start"]}
    anchors = {parse(c): (k, w[0] if w else None) for k, c, *w in p["anchors"]}
    head = "<tr><th></th>" + "".join(f"<th>{i + 1}</th>" for i in range(n)) + "</tr>"
    rows = []
    for r in range(n):
        tds = []
        for c in range(n):
            if (r, c) in anchors:
                k, who = anchors[(r, c)]
                label, fill, ink = GLYPH[k]
                text = f"{label}<small>{who}</small>" if who and k == "home" else label
                tds.append(f'<td class="anchor" style="background:{fill};color:{ink}">{text}<i>anchor</i></td>')
            elif (r, c) in starts:
                label, fill, ink = GLYPH[starts[(r, c)]]
                tds.append(f'<td class="start crack" style="background:{fill};color:{ink}">{label}<i>carvable</i></td>')
            else:
                tds.append("<td></td>")
        rows.append(f"<tr><th>{ROWS[r]}</th>{''.join(tds)}</tr>")
    return f'<table class="board">{head}{"".join(rows)}</table>'


def puzzle_html(p):
    tray = " · ".join(f"{TILES[k][0]} ×{v}" for k, v in p["set"].items())
    stars = "".join(f"<li>★ {s['text']}</li>" for s in p["stars"])
    return f"""
<section class="page">
  <p class="kicker">Puzzle {p['id']} · {p['difficulty']}</p>
  <h2>{p['title']}</h2>
  <p class="scene">“{p['scene']}”</p>
  <div class="goals"><p class="main">Main goal: {p['main']['text']}</p><ul>{stars}</ul></div>
  <p class="tray"><b>Today's set:</b> {tray}</p>
  {board_html(p)}
  <p class="note">Empty squares are meadow. Coloured squares are printed on the board: anchors never change; grey walls can be carved.</p>
</section>"""


def solution_html(p):
    items = []
    for s in p["solutions"]:
        main, stars = score(p, s)
        result = ("⛵/⚙ " + ("yes" if main else "no") + " · " + "".join("★" if x else "☆" for x in stars))
        place = "; ".join(f"{TILES[k][0]}: {', '.join(v)}" for k, v in s["place"].items())
        pick = f"; Pickaxe on: {', '.join(s['pickaxe'])}" if s.get("pickaxe") else ""
        items.append(f"<li><b>{s['name']}</b> ({result})<br>{place}{pick}</li>")
    watch = "".join(f"<li>{w}</li>" for w in p["watch"])
    return f"""
<div class="facil">
  <h3>Puzzle {p['id']}: {p['title']}</h3>
  <ul>{''.join(items)}</ul>
  <p><b>Watch for:</b></p><ul>{watch}</ul>
</div>"""


def tiles_html():
    cards = []
    for kind, (label, fill, ink, count) in TILES.items():
        crack = " crack" if kind == "block" else ""
        cards += [f'<div class="tile{crack}" style="background:{fill};color:{ink}">{label}</div>'] * count
    tokens = ["Boat", "Mario", "Barb"]
    cards += [f'<div class="tile token">{t}</div>' for t in tokens]
    return f"""
<section class="page">
  <h2>Cut-out tiles</h2>
  <p class="note">Cut along the lines. Enough for every puzzle. Place a black “Carved opening” chip on a wall or masonry block when the pickaxe strikes it, and put one pickaxe card back in the box.</p>
  <div class="tiles">{''.join(cards)}</div>
</section>"""


RULES = """
<section class="page">
  <p class="kicker">Diorama · paper prototype v0</p>
  <h1>Rules card</h1>
  <ol class="rules">
    <li><b>Goal.</b> Complete the main goal. Then collect up to three ★. Stars say what to achieve, never how.</li>
    <li><b>Your set.</b> Every tile for today is on the table from the start. You do not have to use all of them.</li>
    <li><b>Place.</b> Put a tile on an empty square. Water, houses, trees, and mills go on meadow. A bridge goes on water. Walls and masonry blocks go on meadow or on water.</li>
    <li><b>Water flows</b> from the spring through touching water squares (up, down, left, right). A bridge lets water flow under it. Water may also be laid under a wall or block, but an uncarved wall or block on water <b>stops</b> the flow.</li>
    <li><b>Pickaxe.</b> One use carves one opening in masonry (walls and blocks only). The object stays.
      <ul><li>Wall on meadow → gate: people can walk through.</li>
      <li>Wall on water → water arch: water and boats pass, people cannot.</li>
      <li>Masonry block → underpass: water and boats pass below, people walk on top.</li></ul>
      Anchors, wood, houses, trees, and mills cannot be carved.</li>
    <li><b>People walk</b> up, down, left, right over meadow, bridges, masonry blocks, and gates. Water, houses, trees, mills, uncarved walls, and anchors block them.</li>
    <li><b>Boat and mill.</b> The boat arrives if flowing water touches the jetty. A mill turns if flowing water touches it.</li>
    <li><b>Houses together</b> means touching up, down, left, or right.</li>
    <li><b>Bring to life.</b> At any time, say “Bring to life”. The facilitator moves the boat and the people with their fingers and shows where they stop. It is free. Use it often.</li>
    <li><b>Undo</b> is free: take any tile you placed back, or remove a carved chip and get the pickaxe use back.</li>
  </ol>
  <h3>Facilitator notes</h3>
  <ul class="rules">
    <li>Read the scene sentence aloud. Do not explain the solution. Answer rule questions only by pointing at this card.</li>
    <li>Time each puzzle: time to the main goal, time to each star, total time. Count how often the tester asks for “Bring to life”.</li>
    <li>After each puzzle ask: What was the moment you liked most? Where were you confused? Did your diorama feel like yours?</li>
    <li>Solutions are on the last page. Do not show them to the tester.</li>
  </ul>
</section>"""

CSS = """
@page { size: A4; margin: 12mm; }
:root { --ink:#2b2420; --paper:#fbf7ef; --line:#d8cfc2; }
* { box-sizing: border-box; }
body { margin:0; background:var(--paper); color:var(--ink); font: 11pt/1.45 Georgia, 'Times New Roman', serif; }
.page { max-width: 186mm; margin: 0 auto; padding: 8mm 0; page-break-after: always; break-after: page; }
h1, h2 { font-family: 'Trebuchet MS', Verdana, sans-serif; margin: 0 0 4mm; }
h1 { font-size: 22pt; } h2 { font-size: 18pt; } h3 { font-family: 'Trebuchet MS', Verdana, sans-serif; margin: 5mm 0 2mm; }
.kicker { text-transform: uppercase; letter-spacing: .12em; font: 9pt 'Trebuchet MS', Verdana, sans-serif; margin: 0 0 1mm; color:#7a6a5a; }
.scene { font-style: italic; font-size: 13pt; margin: 0 0 4mm; }
.goals .main { font-weight: bold; margin: 0; } .goals ul { margin: 1mm 0 3mm; padding-left: 5mm; list-style: none; }
.tray { margin: 0 0 4mm; } .note { font-size: 9pt; color:#6a5d50; }
.rules li { margin-bottom: 2mm; }
table.board { border-collapse: collapse; margin: 0 auto 3mm; }
.board th { font: 9pt 'Trebuchet MS', Verdana, sans-serif; color:#7a6a5a; width: 6mm; }
.board td { width: 26mm; height: 26mm; border: 1px solid var(--line); background: #eef0dc; text-align: center;
  vertical-align: middle; font: bold 9pt 'Trebuchet MS', Verdana, sans-serif; }
.board td i, .board td small { display:block; font-style: normal; font-weight: normal; font-size: 7pt; opacity: .85; }
.crack { background-image: repeating-linear-gradient(135deg, transparent 0 7px, rgba(0,0,0,.18) 7px 8px) !important; }
.tiles { display: grid; grid-template-columns: repeat(6, 26mm); gap: 0; justify-content: center; }
.tile { width: 26mm; height: 26mm; border: 1px dashed #555; display: flex; align-items: center; justify-content: center;
  text-align: center; padding: 2mm; font: bold 9pt 'Trebuchet MS', Verdana, sans-serif; }
.token { background: #fff; border-radius: 50%; }
.facil { margin-bottom: 4mm; } .facil li { margin-bottom: 1.5mm; font-size: 10pt; }
* { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
"""


def render():
    puzzles = "".join(puzzle_html(p) for p in PUZZLES)
    solutions = "".join(solution_html(p) for p in PUZZLES)
    html = f"""<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Diorama Paper Kit</title><style>{CSS}</style></head><body>
{RULES}{puzzles}{tiles_html()}
<section class="page"><p class="kicker">Facilitator only</p><h2>Solutions and what to watch</h2>
<p class="note">Every solution below was checked by <code>paper_kit.py</code>. Testers will find others; record them.</p>
{solutions}</section>
</body></html>"""
    out = Path(__file__).with_name("paper-kit.html")
    out.write_text(html, encoding="utf-8")
    print(f"wrote {out}")


if __name__ == "__main__":
    if verify():
        render()
    else:
        raise SystemExit("solution check failed; kit not written")
