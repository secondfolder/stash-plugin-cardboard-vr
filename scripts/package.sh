#!/bin/bash
# Makes dist-release/cardboard-vr-<version>.zip from what's in dist/. Usage: package.sh <version>
set -euo pipefail
cd "$(dirname "$0")/.."

version=$1
manifest=dist-release/plugin/cardboard-vr.yml

rm -rf dist-release
mkdir dist-release
cp -R dist dist-release/plugin
sed "s/^version: .*/version: $version/" dist/cardboard-vr.yml > "$manifest"
grep -qx "version: $version" "$manifest"

# Stash needs the files at the zip's root, and secondfolder/stash-plugins needs exactly one zip in each release
(cd dist-release/plugin && zip -qr "../cardboard-vr-$version.zip" . -x "*.DS_Store")
rm -r dist-release/plugin
echo "Made dist-release/cardboard-vr-$version.zip"
