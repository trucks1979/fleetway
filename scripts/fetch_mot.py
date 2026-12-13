#!/usr/bin/env python3
"""Fetch MOT history from the DVSA API for every vehicle in mot/fleet.txt
and write mot/data.json for the website to read.

Run by .github/workflows/mot-refresh.yml with credentials from repository
secrets. Locally it also reads a .env file in the repository root.
Standard library only.
"""
import json
import os
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
FLEET = ROOT / "mot" / "fleet.txt"
OUT = ROOT / "mot" / "data.json"
DEFAULT_SCOPE = "https://tapi.dvsa.gov.uk/.default"
DEFAULT_BASE_URL = "https://history.mot.api.gov.uk"


def load_env(path):
    if not path.exists():
        return
    for line in path.read_text().splitlines():
        line = line.strip()
        if line and not line.startswith("#") and "=" in line:
            k, v = line.split("=", 1)
            os.environ.setdefault(k.strip(), v.strip().strip("\"'"))


def env(name, default=None):
    value = os.environ.get(name) or default
    if not value:
        sys.exit(f"Missing {name}. Add it as a repository secret.")
    return value


def call(req):
    with urllib.request.urlopen(req, timeout=30) as resp:
        return json.load(resp)


def get_token():
    data = urllib.parse.urlencode({
        "grant_type": "client_credentials",
        "client_id": env("MOT_CLIENT_ID"),
        "client_secret": env("MOT_CLIENT_SECRET"),
        "scope": env("MOT_SCOPE", DEFAULT_SCOPE),
    }).encode()
    return call(urllib.request.Request(env("MOT_TOKEN_URL"), data=data, method="POST"))["access_token"]


def read_fleet():
    fleet = []
    for line in FLEET.read_text().splitlines():
        line = line.strip()
        if not line or line.startswith("#"):
            continue
        reg, _, name = line.partition(",")
        reg = reg.replace(" ", "").upper()
        if reg and reg not in [f[0] for f in fleet]:
            fleet.append((reg, name.strip()))
    return fleet


def summarise(v, name):
    tests = []
    for t in v.get("motTests", []):
        tests.append({
            "date": (t.get("completedDate") or "")[:10],
            "result": t.get("testResult"),
            "expiry": t.get("expiryDate"),
            "miles": t.get("odometerValue"),
            "unit": t.get("odometerUnit"),
            "defects": [{"type": d.get("type"), "text": d.get("text")} for d in t.get("defects", [])],
        })
    tests.sort(key=lambda t: t["date"], reverse=True)
    expiry = next((t["expiry"] for t in tests if t["expiry"]), None)
    # Vehicles too new for a first MOT carry their first due date instead.
    expiry = expiry or v.get("motTestDueDate")
    return {
        "reg": v.get("registration"),
        "name": name,
        "make": v.get("make"),
        "model": v.get("model"),
        "colour": v.get("primaryColour"),
        "fuel": v.get("fuelType"),
        "firstUsed": v.get("firstUsedDate"),
        "expiry": expiry,
        "tests": tests,
    }


def main():
    load_env(ROOT / ".env")
    base = env("MOT_BASE_URL", DEFAULT_BASE_URL).rstrip("/")
    token = get_token()
    old = {}
    if OUT.exists():
        try:
            old = {v["reg"]: v for v in json.loads(OUT.read_text()).get("vehicles", [])}
        except (ValueError, KeyError):
            old = {}

    vehicles, problems = [], []
    for reg, name in read_fleet():
        url = f"{base}/v1/trade/vehicles/registration/{urllib.parse.quote(reg)}"
        req = urllib.request.Request(url, headers={
            "Authorization": f"Bearer {token}",
            "X-API-Key": env("MOT_API_KEY"),
            "Accept": "application/json",
        })
        try:
            vehicles.append(summarise(call(req), name))
        except urllib.error.HTTPError as e:
            msg = "not found" if e.code == 404 else f"HTTP {e.code}"
            problems.append({"reg": reg, "name": name, "error": msg})
            if reg in old and e.code != 404:
                vehicles.append(old[reg])  # keep yesterday's data on a temporary error
            print(f"{reg}: {msg}", file=sys.stderr)
        time.sleep(0.2)  # stay well inside DVSA rate limits

    OUT.write_text(json.dumps({
        "updated": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "vehicles": vehicles,
        "problems": problems,
    }, indent=1) + "\n")
    print(f"Wrote {len(vehicles)} vehicle(s), {len(problems)} problem(s)")
    if not vehicles and problems:
        sys.exit(1)


if __name__ == "__main__":
    main()
