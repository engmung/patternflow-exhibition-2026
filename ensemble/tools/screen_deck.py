#!/usr/bin/env python3
"""A deck for the screen, from what a panel holds.

  python ensemble/tools/screen_deck.py --panel 10
  python ensemble/tools/screen_deck.py --deck https://community.patternflow.work/community/d/<id>

The screen (ensemble/screen/) shows a pattern by running its JavaScript. A
panel runs the same pattern as a compiled module, so the screen has to be
given the JavaScript of every pattern the panel holds, in the panel's order.
This writes that as one file, which the screen's control page loads
("Load a deck").

--panel asks a panel itself, through the hub's console port (this computer to
the hub over USB, the hub to the panel over its Wi-Fi): the list of patterns
and, for each module, the note beside it that says which pattern of the
Patternflow community it came from. Close the console in the browser first,
since one program has the port at a time. --deck reads a community deck
instead, with the pattern built into the panels' firmware in front, as the
panels number them.

The JavaScript comes from the community's public list of patterns. A module
that did not come from the community, or whose pattern is not public there,
has no JavaScript to fetch: its slot is left empty, for a file to be dropped
on.

Each pattern keeps its author's name and licence at the top of its code. The
file this writes holds other people's patterns, so it is not for the
repository (.gitignore names *.deck.json).

Needs pyserial for --panel:  pip install pyserial
"""
import argparse
import base64
import json
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request

COMMUNITY = "https://community.patternflow.work"
FEED_PAGE = 44                      # the most the community gives at once
HUB_USB = (0x303A, 0x8E50)          # the hub's console port (hub/platformio.ini)
PRESETS = ["Origin"]                # built into the panels' firmware, in front of the modules
AGENT = "patternflow-ensemble-screen-deck"

for stream in (sys.stdout, sys.stderr):
    try:
        stream.reconfigure(encoding="utf-8", errors="replace")
    except AttributeError:
        pass


# ── The community ────────────────────────────────────────────────────────
def fetch(url, timeout=20):
    request = urllib.request.Request(url, headers={"User-Agent": AGENT, "Accept": "application/json, */*"})
    with urllib.request.urlopen(request, timeout=timeout) as response:
        return response.status, response.read()


def fetch_json(url):
    try:
        status, body = fetch(url)
    except urllib.error.HTTPError as e:
        status, body = e.code, e.read()
    try:
        return status, json.loads(body.decode("utf-8"))
    except ValueError:
        return status, {}


def pattern_id(url):
    """The id at the end of https://patternflow.work/community/p/<id>."""
    m = re.search(r"/p/([0-9a-fA-F]{8,})", url or "")
    return m.group(1) if m else None


def sources(wanted):
    """The JavaScript of the patterns with these ids: {id: {title, code, author}}."""
    found, offset, total = {}, 0, None
    wanted = set(wanted)
    while wanted - set(found) and (total is None or offset < total):
        status, data = fetch_json(f"{COMMUNITY}/api/community/patterns?size={FEED_PAGE}&offset={offset}")
        if status != 200 or not isinstance(data.get("items"), list):
            raise SystemExit(f"The community answered {status} to the list of patterns.")
        total = data.get("total", 0)
        if not data["items"]:
            break
        for item in data["items"]:
            if item.get("id") in wanted and item.get("code"):
                found[item["id"]] = {
                    "title": item.get("title") or "",
                    "code": item["code"],
                    "author": item.get("displayUsername") or item.get("username") or "",
                }
        offset += len(data["items"])
        print(f"  the community's list: {min(offset, total)} of {total} read, {len(found)} of {len(wanted)} found", end="\r")
        time.sleep(0.15)
    print(" " * 78, end="\r")
    return found


# ── A panel, through the hub's console port ──────────────────────────────
class Hub:
    """One request at a time to a panel's own web server, relayed by the hub."""

    def __init__(self, port):
        try:
            import serial
            from serial.tools import list_ports
        except ImportError:
            raise SystemExit("--panel needs pyserial:  pip install pyserial")
        if not port:
            ports = [p.device for p in list_ports.comports() if (p.vid, p.pid) == HUB_USB]
            if not ports:
                raise SystemExit("The hub's console port is not among this computer's ports. Plug the hub in by its USB jack, or name the port with --port.")
            port = ports[0]
        try:
            self.serial = serial.Serial(port, 115200, timeout=0.1)
        except serial.SerialException as e:
            raise SystemExit(f"{port} cannot be opened: {e}\nIf the console is open in a browser, disconnect it there first.")
        self.port, self.buffer, self.next_id = port, b"", 100
        self.send({"c": "hello"})
        time.sleep(0.4)

    def send(self, obj):
        # The hub tells a relay line by its first bytes, so no spaces.
        self.serial.write((json.dumps(obj, separators=(",", ":")) + "\n").encode())

    def get(self, panel, path, timeout=10.0):
        self.next_id += 1
        rid = self.next_id
        self.send({"c": "http", "id": rid, "to": f"#{panel}", "m": "GET", "path": path, "h": {}, "len": 0, "tmo": int(timeout * 1000)})
        status, body, end = None, b"", time.time() + timeout + 2
        while time.time() < end:
            self.buffer += self.serial.read(4096)
            while b"\n" in self.buffer:
                raw, self.buffer = self.buffer.split(b"\n", 1)
                raw = raw.strip()
                if not raw.startswith(b"{"):
                    continue
                try:
                    line = json.loads(raw)
                except ValueError:
                    continue
                if line.get("id") != rid:
                    continue
                if line.get("t") == "http":
                    status = line.get("s")
                elif line.get("t") == "hb":
                    body += base64.b64decode(line.get("d", ""))
                elif line.get("t") == "he":
                    if line.get("err"):
                        return None, line["err"]
                    return status, body
        return None, "the hub did not answer"

    def get_json(self, panel, path):
        for attempt in (1, 2):
            status, body = self.get(panel, path)
            if status == 200:
                try:
                    return json.loads(body.decode("utf-8"))
                except ValueError:
                    pass
            if status == 404:
                return None
            if attempt == 1:
                time.sleep(0.5)
        if status is None:
            raise SystemExit(f"Panel {panel} did not answer {path}: {body}")
        return None

    def close(self):
        self.serial.close()


def from_panel(number, port):
    hub = Hub(port)
    print(f"Asking panel {number} through the hub on {hub.port} ...")
    listing = hub.get_json(number, "/api/patterns")
    if not listing or not isinstance(listing.get("patterns"), list):
        hub.close()
        raise SystemExit(f"Panel {number} gave no list of patterns. Is it on, and on the hub?")
    slots = []
    for item in listing["patterns"]:
        name, module = item.get("name") or "", item.get("module")
        if not module:
            slots.append({"label": name, "preset": name})
            continue
        note = hub.get_json(number, f"/api/patterns/file?slug={urllib.parse.quote(module)}&ext=json") or {}
        slots.append({"label": note.get("name") or name, "module": module, "id": pattern_id(note.get("url")), "url": note.get("url"),
                      "author": note.get("author"), "license": note.get("license"), "knobs": note.get("knobs")})
        print(f"  {len(slots):3d}  {slots[-1]['label']}" + ("" if slots[-1]["id"] else "   (not from the community)"))
    hub.close()
    return f"Panel {number}", slots


# ── A deck of the community ──────────────────────────────────────────────
def from_deck(link):
    m = re.search(r"([0-9a-fA-F]{12,})", link)
    if not m:
        raise SystemExit("That is not a deck's link or id.")
    base = f"{COMMUNITY}/api/community/decks/{m.group(1)}/zip"
    print(f"Asking the community for deck {m.group(1)} ...")
    for _ in range(60):
        status, data = fetch_json(base + "?status=1")
        if status == 404:
            raise SystemExit("The community has no public deck of that id.")
        if data.get("state") == "ready":
            break
        if data.get("state") not in ("building", None) and status != 202:
            raise SystemExit(data.get("error") or f"The community answered {status}.")
        time.sleep(2)
    try:
        catalog = fetch(base + "?file=catalog.txt")[1].decode("utf-8")
    except urllib.error.HTTPError as e:
        raise SystemExit(f"The community answered {e.code} to the deck's order.")
    slots = [{"label": name, "preset": name} for name in PRESETS]
    for slug in (line.strip() for line in catalog.splitlines()):
        if not slug or slug.startswith("#"):
            continue
        status, note = fetch_json(base + "?file=" + urllib.parse.quote(slug + ".json"))
        note = note if status == 200 else {}
        slots.append({"label": note.get("name") or slug, "module": slug, "id": pattern_id(note.get("url")), "url": note.get("url"),
                      "author": note.get("author"), "license": note.get("license"), "knobs": note.get("knobs")})
        print(f"  {len(slots):3d}  {slots[-1]['label']}")
    return f"Deck {m.group(1)[:8]}", slots


def main():
    parser = argparse.ArgumentParser(description="A deck for the screen, from what a panel holds.")
    parser.add_argument("--panel", type=int, help="the panel's number on the hub")
    parser.add_argument("--port", help="the hub's console port (found by its USB id when left out)")
    parser.add_argument("--deck", help="a deck of the community: its link or its id")
    parser.add_argument("-o", "--out", help="the file to write (default: panel-<n>.deck.json or deck-<id>.deck.json here)")
    args = parser.parse_args()
    if (args.panel is None) == (args.deck is None):
        parser.error("give --panel <number> or --deck <link>")

    name, slots = from_panel(args.panel, args.port) if args.panel is not None else from_deck(args.deck)
    wanted = [s["id"] for s in slots if s.get("id")]
    print(f"{len(slots)} patterns, {len(wanted)} of them from the community. Fetching their JavaScript ...")
    found = sources(wanted) if wanted else {}

    out, missing = [], []
    for slot in slots:
        if "preset" in slot:
            out.append({"label": slot["label"], "preset": slot["preset"]})
            continue
        src = found.get(slot.get("id"))
        if not src:
            out.append({"label": slot["label"], "pic": None})
            missing.append((len(out), slot["label"], "not public on the community" if slot.get("id") else "not from the community"))
            continue
        pic = {"kind": "panel", "name": slot["label"] or src["title"], "code": src["code"]}
        for key in ("author", "url", "license"):
            if slot.get(key):
                pic[key] = slot[key]
        if isinstance(slot.get("knobs"), list) and len(slot["knobs"]) >= 4:
            pic["labels"] = [str(k) for k in slot["knobs"][:4]]
        out.append({"label": slot["label"], "pic": pic})

    path = args.out or (f"panel-{args.panel}.deck.json" if args.panel is not None else f"deck-{re.search(r'[0-9a-fA-F]{12,}', args.deck).group(0)[:8]}.deck.json")
    with open(path, "w", encoding="utf-8", newline="\n") as f:
        json.dump({"patternflowScreenDeck": 1, "name": name, "made": time.strftime("%Y-%m-%d"), "slots": out}, f, ensure_ascii=False, indent=1)
    print(f"Wrote {path}: {len(out)} slots, {len(out) - len(missing)} with a picture.")
    for n, label, why in missing:
        print(f"  slot {n}, {label}: {why}. Drop its .js on that slot on the control page.")
    print("Load it on the screen's control page with Load a deck.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
