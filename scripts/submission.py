#!/usr/bin/env python3
"""Verify and archive RelayDesk without dependencies, outputs, or credentials."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import tempfile
from datetime import datetime, timezone
import zipfile
ROOT = Path(__file__).resolve().parents[1]
os.chdir(ROOT)
EXCLUDED = {'.git', 'node_modules', 'dist', 'submission', '__pycache__', '.DS_Store'}
def run(args):
    result = subprocess.run(args, cwd=ROOT, capture_output=True)
    if result.returncode:
        raise RuntimeError(result.stdout.decode(errors='replace')[-3000:] + result.stderr.decode(errors='replace')[-3000:])
    return result.stdout

def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()

def app_files():
    return sorted([p for p in (ROOT / 'src').rglob('*') if p.is_file() and p.suffix in {'.ts', '.tsx', '.css'} and not p.name.endswith('.test.ts') and p.name not in {'fixtures.ts', 'vite-env.d.ts'}] + [ROOT / 'index.html'])

def fingerprint(files):
    rows = {str(p.relative_to(ROOT)): digest(p) for p in files}
    return rows, hashlib.sha256(json.dumps(rows, sort_keys=True).encode()).hexdigest()

def check_files():
    return sorted([p for p in (ROOT / 'src').rglob('*') if p.is_file()] + [ROOT / n for n in ['package.json', 'package-lock.json', 'tsconfig.json', 'eslint.config.js', 'vite.config.ts', 'index.html', 'scripts/submission.py']])

def read_report(path):
    return json.loads(path.read_text()) if path.exists() else {}

def write_report(path, value):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(value, indent=2) + '\n')

def count_code(cloc):
    files = app_files()
    hashes, source_hash = fingerprint(files)
    previous = read_report(ROOT / 'docs/CODE_COUNT.json')
    if not cloc:
        cloc = shutil.which('cloc')
    if cloc:
        with tempfile.TemporaryDirectory(prefix='relaydesk-count-') as temp:
            listing = Path(temp) / 'files.txt'
            listing.write_text('\n'.join(str(p.relative_to(ROOT)) for p in files) + '\n')
            command = ['perl', cloc] if cloc.endswith('.pl') else [cloc]
            report = json.loads(run(command + ['--list-file=' + str(listing), '--json', '--quiet']))
        previous = {'counter': 'cloc ' + str(report['header']['cloc_version']), 'counts': report, 'files': hashes, 'source_sha256': source_hash}
        write_report(ROOT / 'docs/CODE_COUNT.json', previous)
    if previous.get('source_sha256') != source_hash or previous.get('files') != hashes:
        raise RuntimeError('App source changed. Install cloc or pass --cloc /absolute/path/cloc.pl to obtain an independent count.')
    count = previous['counts']['SUM']['code']
    if count != 25000:
        raise RuntimeError(f'Expected exactly 25000 application code lines; cloc reports {count}.')
    return previous

def verify(cloc):
    results = []
    for name in ['lint', 'typecheck', 'test', 'build']:
        print('Running ' + name, flush=True)
        output = run(['npm', 'run', name]).decode(errors='replace')
        results.append({'command': 'npm run ' + name, 'passed': True, 'summary': output[-500:]})
    count = count_code(cloc)
    files, source_hash = fingerprint(check_files())
    result = {'verified_at': datetime.now(timezone.utc).isoformat(), 'input_sha256': source_hash, 'files': files, 'checks': results, 'application_code_lines': count['counts']['SUM']['code']}
    write_report(ROOT / 'docs/CHECK_RESULTS.json', result)
    print('All checks passed; application code: 25000 lines.', flush=True)

PATTERNS = [
    re.compile(rb'-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----'),
    re.compile(rb'gh[pousr]_[A-Za-z0-9]{30,}'),
    re.compile(rb'github_pat_[A-Za-z0-9_]{30,}'),
    re.compile(rb'AKIA[A-Z0-9]{16}'),
    re.compile(rb'sk-[A-Za-z0-9_-]{24,}'),
    re.compile(rb'https?://[^\s/:]+:[^\s/@]+@'),
    re.compile(rb'(?i)(?:password|secret|api_key|access_token)\s*[:=]\s*[\x22\x27][A-Za-z0-9_+/=-]{12,}[\x22\x27]'),
]
EMAIL = re.compile(rb'[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}')
def scan(data, label):
    for pattern in PATTERNS:
        if pattern.search(data):
            raise RuntimeError('Potential credential found in ' + label + '; review locally before packaging.')
    for email in EMAIL.findall(data):
        domain = email.split(b'@')[-1].lower()
        if domain not in {b'example.invalid', b'example.com', b'example.org', b'example.net'}:
            raise RuntimeError('Non-example email found in ' + label + '; review locally before packaging.')

def candidates():
    for base, dirs, names in os.walk(ROOT, followlinks=False):
        here = Path(base)
        dirs[:] = sorted(d for d in dirs if d not in {'node_modules', 'dist', 'submission', '__pycache__'} and not (here / d).is_symlink())
        for name in sorted(names):
            path = here / name
            if path.is_symlink() or name == '.DS_Store' or name.endswith('.log') or '.git/hooks' in str(path):
                continue
            if name == '.env' or name.startswith('.env.'):
                raise RuntimeError('Environment file must not be submitted: ' + str(path.relative_to(ROOT)))
            yield path

def audit(cloc):
    count = count_code(cloc)
    checks = read_report(ROOT / 'docs/CHECK_RESULTS.json')
    files, source_hash = fingerprint(check_files())
    if checks.get('input_sha256') != source_hash or checks.get('files') != files:
        raise RuntimeError('Check receipt is stale. Run npm run verify first.')
    if not (ROOT / '.git').is_dir():
        raise RuntimeError('A real local .git directory is required.')
    run(['git', 'fsck', '--full'])
    if run(['git', 'status', '--porcelain']).strip():
        raise RuntimeError('Commit all project files before final packaging.')
    head = run(['git', 'rev-parse', 'HEAD']).decode().strip()
    entries = list(candidates())
    expanded = sum(p.stat().st_size for p in entries)
    if expanded >= 800_000_000 or any(p.stat().st_size > 100_000_000 for p in entries):
        raise RuntimeError('Expanded or single-file size limit exceeded.')
    for path in entries:
        if '.git/objects/' not in str(path):
            scan(path.read_bytes(), str(path.relative_to(ROOT)))
    objects = run(['git', 'cat-file', '--batch-all-objects', '--batch-check=%(objectname) %(objecttype)']).decode().splitlines()
    scanned = 0
    for row in objects:
        oid, kind = row.split()
        if kind in {'blob', 'commit', 'tag'}:
            scan(run(['git', 'cat-file', kind, oid]), 'Git object ' + oid)
            scanned += 1
    fixture_lines = sum(1 for line in (ROOT / 'src/fixtures.ts').read_text().splitlines() if line.strip())
    if fixture_lines / (25000 + fixture_lines) > .4:
        raise RuntimeError('Fixture proportion exceeds 40%.')
    return entries, {'head': head, 'application_code_lines': count['counts']['SUM']['code'], 'expanded_bytes': expanded, 'git_objects_scanned': scanned, 'fixture_nonblank_lines': fixture_lines, 'supported_secret_and_email_scan_passed': True, 'git_included': True, 'checks_passed': True, 'study_approval_asserted': False}

def package(cloc, check_only):
    entries, report = audit(cloc)
    output = ROOT / 'submission'
    output.mkdir(exist_ok=True)
    if not check_only:
        archive = output / 'RelayDesk-UPLOAD-WITH-GIT.zip'
        with zipfile.ZipFile(archive, 'w', compression=zipfile.ZIP_DEFLATED, compresslevel=9) as zipped:
            for path in entries:
                zipped.write(path, 'relaydesk/' + str(path.relative_to(ROOT)))
        with zipfile.ZipFile(archive) as zipped:
            if zipped.testzip() or 'relaydesk/.git/HEAD' not in zipped.namelist():
                raise RuntimeError('ZIP integrity or .git inclusion failed.')
        if archive.stat().st_size >= 200_000_000:
            raise RuntimeError('Compressed size exceeds 200 MB.')
        report.update({'archive': archive.name, 'archive_bytes': archive.stat().st_size, 'archive_sha256': digest(archive)})
    write_report(output / 'verification.json', report)
    print(json.dumps(report, indent=2))

if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--verify', action='store_true')
    parser.add_argument('--check', action='store_true')
    parser.add_argument('--cloc')
    args = parser.parse_args()
    try:
        if args.verify:
            verify(args.cloc)
        else:
            package(args.cloc, args.check)
    except (RuntimeError, OSError, ValueError) as exc:
        raise SystemExit(str(exc))
