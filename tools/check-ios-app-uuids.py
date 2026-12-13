"""Check the main executable UUIDs of iOS apps that will share a device."""
import argparse
import plistlib
import re
import subprocess
from pathlib import Path


def check(apps):
    owners = {}
    for app in apps:
        with (app / "Info.plist").open("rb") as info:
            metadata = plistlib.load(info)
        bundle_id = metadata["CFBundleIdentifier"]
        executable = app / metadata["CFBundleExecutable"]
        output = subprocess.check_output(["xcrun", "dwarfdump", "--uuid", executable], text=True)
        slices = re.findall(r"^UUID: ([0-9A-Fa-f-]{36}) \(([^)]+)\)", output, re.MULTILINE)
        if not slices:
            raise SystemExit(f"No build UUID found in {executable}")
        for uuid, arch in slices:
            previous = owners.setdefault(uuid.upper(), bundle_id)
            if previous != bundle_id:
                raise SystemExit(f"Build UUID collision ({arch}): {previous} and {bundle_id} share {uuid}")
            print(f"{bundle_id} {arch} {uuid}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("apps", nargs="+", type=Path)
    args = parser.parse_args()
    if len(args.apps) < 2:
        parser.error("Supply the development app and each co-installed QA variant.")
    check(args.apps)
