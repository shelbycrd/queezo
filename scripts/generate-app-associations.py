#!/usr/bin/env python3
"""Generate Android and optional Apple association files for the shipping app."""

import argparse
import json
from pathlib import Path
import re

PACKAGE = "app.queezo.mobile"
PATHS = ("/shared/*", "/u/*", "/rooms/*")


def fingerprint(value):
    if not re.fullmatch(r"(?:[0-9a-fA-F]{2}:){31}[0-9a-fA-F]{2}", value):
        raise argparse.ArgumentTypeError("Expected 32 colon-separated hexadecimal bytes.")
    return value.upper()


def team_id(value):
    if not re.fullmatch(r"[A-Z0-9]{10}", value):
        raise argparse.ArgumentTypeError("Expected a 10-character Apple Team ID.")
    return value


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("directory", type=Path)
    parser.add_argument("--android-sha256", type=fingerprint, action="append", required=True,
                        help="SHA-256 fingerprint of the Android app signing certificate. Repeat if needed.")
    parser.add_argument("--apple-team-id", type=team_id)
    args = parser.parse_args()
    entries = {"assetlinks.json": [{
        "relation": ["delegate_permission/common.handle_all_urls"],
        "target": {
            "namespace": "android_app",
            "package_name": PACKAGE,
            "sha256_cert_fingerprints": list(dict.fromkeys(args.android_sha256)),
        },
    }]}
    if args.apple_team_id:
        entries["apple-app-site-association"] = {"applinks": {"details": [{
            "appIDs": [f"{args.apple_team_id}.{PACKAGE}"],
            "components": [{"/": path} for path in PATHS],
        }]}}
    args.directory.mkdir(parents=True, exist_ok=True)
    if any((args.directory / name).exists() for name in entries):
        parser.error("Use a staging directory without existing association files.")
    for name, value in entries.items():
        with (args.directory / name).open("x", encoding="utf-8") as stream:
            json.dump(value, stream, indent=2)
            stream.write("\n")


if __name__ == "__main__":
    main()
