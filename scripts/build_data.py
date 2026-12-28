#!/usr/bin/env python3
"""
Build data.json and deduplicated release-assets/ hardlinks from:
  - data/Semp-Toshiba-Softwares-Fabrica.csv
  - data/onedrive-link-audit.json
  - download-manifest.json (created by the downloader)

Usage:
  python3 scripts/build_data.py \
    --repo cardtunic/semp-toshiba-firmwares \
    --tag firmware-v1 \
    --stage-release
"""
import argparse
import csv
import datetime as dt
import hashlib
import json
import os
import re
import shutil
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CSV_PATH = ROOT / 'data' / 'Semp-Toshiba-Softwares-Fabrica.csv'
AUDIT_PATH = ROOT / 'data' / 'onedrive-link-audit.json'
MANIFEST_PATH = ROOT / 'download-manifest.json'
OUT_JSON = ROOT / 'data.json'
RELEASE_DIR = ROOT / 'release-assets'


def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open('rb') as f:
        for chunk in iter(lambda: f.read(1024 * 1024), b''):
            h.update(chunk)
    return h.hexdigest()


def safe_asset_name(idx: int, orig_name: str, nes: list[str]) -> str:
    # GitHub Releases replaces spaces & special chars in asset URLs; keep ASCII-safe names.
    stem, ext = os.path.splitext(orig_name)
    # Normalize Portuguese accents to ASCII
    import unicodedata
    stem_ascii = unicodedata.normalize('NFKD', stem).encode('ascii', 'ignore').decode('ascii')
    ext_ascii = unicodedata.normalize('NFKD', ext).encode('ascii', 'ignore').decode('ascii')
    slug = re.sub(r'[^A-Za-z0-9._-]+', '_', stem_ascii).strip('_')
    prefix = f'{idx:02d}_{nes[0]}' if nes else f'{idx:02d}'
    if len(slug) > 80:
        slug = slug[:80].rstrip('_')
    return f'{prefix}_{slug}{ext_ascii}'


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--repo', default='cardtunic/semp-toshiba-firmwares', help='GitHub owner/repo')
    ap.add_argument('--tag', default='firmware-v1', help='GitHub Release tag')
    ap.add_argument('--base-url', default='', help='Override download base URL (optional, e.g. R2 bucket)')
    ap.add_argument('--stage-release', action='store_true', help='Hardlink/copy deduplicated assets into release-assets/')
    ap.add_argument('--use-release-urls', action='store_true', help='Populate download_url pointing to GitHub Release')
    args = ap.parse_args()

    rows = list(csv.DictReader(CSV_PATH.open(encoding='utf-8-sig')))
    audit = json.loads(AUDIT_PATH.read_text(encoding='utf-8'))
    manifest = json.loads(MANIFEST_PATH.read_text(encoding='utf-8')) if MANIFEST_PATH.exists() else {}

    audit_by_url = {e['url']: (i + 1, e) for i, e in enumerate(audit)}

    if args.stage_release:
        if RELEASE_DIR.exists():
            shutil.rmtree(RELEASE_DIR)
        RELEASE_DIR.mkdir(parents=True, exist_ok=True)

    # Hash each downloaded file once (and deduplicate identical binaries by SHA-256!)
    file_meta_by_idx = {}
    sha_to_asset = {}
    total_unique_bytes = 0

    for url, (idx, entry) in audit_by_url.items():
        m = manifest.get(str(idx))
        if not m or m.get('status') != 'downloaded':
            continue
        src = ROOT / m['rel_path']
        if not src.exists():
            continue
        digest = sha256_file(src)
        size = src.stat().st_size

        if digest in sha_to_asset:
            asset_name = sha_to_asset[digest]['asset_name']
        else:
            asset_name = safe_asset_name(idx, m['filename'], entry.get('nes', []))
            sha_to_asset[digest] = {
                'asset_name': asset_name,
                'src': src,
                'size_bytes': size,
                'sha256': digest,
                'original_filename': m['filename'],
            }
            total_unique_bytes += size
            if args.stage_release:
                dst = RELEASE_DIR / asset_name
                try:
                    os.link(src, dst)
                except OSError:
                    shutil.copy2(src, dst)

        file_meta_by_idx[idx] = {
            'asset_name': asset_name,
            'original_filename': m['filename'],
            'size_bytes': size,
            'sha256': digest,
        }

    base_url = args.base_url.rstrip('/') or f'https://github.com/{args.repo}/releases/download/{args.tag}'

    items = []
    for r in rows:
        url = r['LINK ATUAL']
        idx, audit_entry = audit_by_url[url]
        fm = file_meta_by_idx.get(idx)
        od_ok = audit_entry['status'] in ('ok_file', 'ok_folder')
        download_url = f'{base_url}/{fm["asset_name"]}' if (fm and args.use_release_urls) else ''

        items.append({
            'ne': r['NE'],
            'model': r['MODELO'],
            'description': r['DESCRIÇÃO'],
            'usb_filename': r['Forma que arquivo deve estar dentro do pendrive'],
            'instructions': r['Como Atualizar'],
            'onedrive_url': url,
            'onedrive_available': od_ok,
            'asset_name': fm['asset_name'] if fm else '',
            'original_filename': fm['original_filename'] if fm else '',
            'size_bytes': fm['size_bytes'] if fm else 0,
            'sha256': fm['sha256'] if fm else '',
            'download_url': download_url,
        })

    payload = {
        'meta': {
            'generated_at': dt.date.today().isoformat(),
            'repo': args.repo,
            'release_tag': args.tag,
            'row_count': len(items),
            'unique_links': len(audit),
            'downloaded_links': len(file_meta_by_idx),
            'hosted_count': len(sha_to_asset),
            'total_size_bytes': total_unique_bytes,
            'release_urls_enabled': bool(args.use_release_urls),
        },
        'items': items,
    }
    OUT_JSON.write_text(json.dumps(payload, indent=2, ensure_ascii=False), encoding='utf-8')
    print(
        f'Wrote {OUT_JSON} ({len(items)} rows, {len(file_meta_by_idx)}/{len(audit)} links downloaded, '
        f'{len(sha_to_asset)} unique SHA-256 assets, {total_unique_bytes / (1024**3):.2f} GB)'
    )
    if args.stage_release:
        print(f'Staged {len(sha_to_asset)} assets in {RELEASE_DIR}')


if __name__ == '__main__':
    main()
