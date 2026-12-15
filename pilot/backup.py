"""State backup, verification and restore.

The archive is a gzip tar holding a consistent SQLite snapshot, every other state
file and a manifest of hashes. Creating a backup only reads the state directory.
Top-level imports are stdlib only, so `create` can also run as a piped script
inside an older container image.
"""

from __future__ import annotations

import argparse
import hashlib
import io
import json
import os
import re
import sqlite3
import sys
import tarfile
from datetime import datetime, timezone
from pathlib import Path, PurePosixPath

FORMAT = 'khmp-state-backup'
VERSION = 1
DB_NAME = 'pilot.sqlite3'
DB_SIDECARS = {DB_NAME, DB_NAME + '-wal', DB_NAME + '-shm', DB_NAME + '-journal'}
PREFIX = 'state/'
MANIFEST = 'manifest.json'
ARTIFACT = re.compile(r'v2/artifacts/(art-[0-9a-f]{32})\.json')


class BackupError(Exception):
    def __init__(self, message, code='backup_invalid'):
        super().__init__(message)
        self.code = code


def _sha(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def _canonical_sha(value) -> str:
    # Must match pilot.v2.storage.sha.
    text = json.dumps(value, ensure_ascii=False, sort_keys=True, separators=(',', ':'), allow_nan=False)
    return hashlib.sha256(text.encode()).hexdigest()


def _now() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat()


def _db_facts(conn) -> dict:
    integrity = conn.execute('PRAGMA integrity_check').fetchone()[0]
    names = [r[0] for r in conn.execute("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name")]
    tables = {n: conn.execute(f'SELECT count(*) FROM "{n}"').fetchone()[0] for n in names}
    objects = []
    if 'v2_objects' in tables:
        objects = [(r[0], r[1]) for r in conn.execute('SELECT id, sha256 FROM v2_objects ORDER BY id')]
    return {'integrity': integrity, 'tables': tables, 'objects': objects}


def _artifact_problems(objects, artifacts: dict) -> list[str]:
    """objects: [(id, sha)] from the DB; artifacts: {id: file bytes}."""
    problems = []
    for ident, expected in objects:
        data = artifacts.get(ident)
        if data is None:
            problems.append(f'v2 산출물 파일 없음: {ident}')
            continue
        try:
            obj = json.loads(data)
            claimed = obj.pop('content_sha256')
            ok = claimed == expected and _canonical_sha(obj) == expected and obj.get('artifact_id') == ident
        except (ValueError, KeyError, TypeError, AttributeError):
            ok = False
        if not ok:
            problems.append(f'v2 산출물 해시 불일치: {ident}')
    return problems


def _state_files(state: Path) -> tuple[list, list]:
    files, skipped = [], []
    for path in sorted(state.rglob('*')):
        rel = path.relative_to(state).as_posix()
        if path.is_symlink():
            skipped.append(rel)
        elif path.is_file() and rel not in DB_SIDECARS:
            files.append((rel, path))
    return files, skipped


def _add(tar, name, data: bytes, mtime=None):
    info = tarfile.TarInfo(name)
    info.size = len(data)
    info.mode = 0o644
    info.mtime = int(mtime if mtime is not None else datetime.now().timestamp())
    tar.addfile(info, io.BytesIO(data))


def create(state: Path, out) -> dict:
    """Write a backup archive of `state` to the binary file object `out`."""
    state = Path(state).resolve()
    db = state / DB_NAME
    if not db.is_file():
        raise BackupError(f'상태 DB가 없습니다: {db}', 'backup_no_state')
    source = sqlite3.connect(db, timeout=30)
    snapshot = sqlite3.connect(':memory:')
    try:
        source.backup(snapshot)  # consistent online copy, includes committed WAL content
        facts = _db_facts(snapshot)
        # Header bytes 18/19 keep the source's WAL flag (2). Store the copy in rollback-journal
        # mode (1) so it opens standalone; Store.connect switches it back to WAL.
        db_bytes = bytearray(snapshot.serialize())
        db_bytes[18:20] = b'\x01\x01'
        db_bytes = bytes(db_bytes)
    finally:
        snapshot.close()
        source.close()
    if facts['integrity'] != 'ok':
        raise BackupError(f'상태 DB 무결성 검사 실패: {facts["integrity"]}', 'backup_db_corrupt')
    files, artifacts = {}, {}
    entries, skipped = _state_files(state)
    # Files are read after the DB snapshot: anything the snapshot references already exists.
    with tarfile.open(fileobj=out, mode='w|gz') as tar:
        _add(tar, PREFIX + DB_NAME, db_bytes)
        for rel, path in entries:
            data = path.read_bytes()
            files[rel] = {'sha256': _sha(data), 'bytes': len(data)}
            match = ARTIFACT.fullmatch(rel)
            if match:
                artifacts[match.group(1)] = data
            _add(tar, PREFIX + rel, data, path.stat().st_mtime)
        problems = _artifact_problems(facts['objects'], artifacts)
        manifest = {
            'format': FORMAT,
            'version': VERSION,
            'created_at': _now(),
            'source_state': str(state),
            'database': {
                'file': DB_NAME,
                'sha256': _sha(db_bytes),
                'bytes': len(db_bytes),
                'integrity': facts['integrity'],
                'tables': facts['tables'],
            },
            'files': files,
            'v2_objects': len(facts['objects']),
            'skipped_symlinks': skipped,
            'problems': problems,
            'note': 'DB는 온라인 백업 API로 한 시점에 복사하고, 나머지 파일은 그 뒤에 읽는다. '
            '백업 중 새로 생긴 파일이 함께 들어갈 수 있으나 DB가 참조하는 파일은 빠지지 않는다.',
        }
        _add(tar, MANIFEST, json.dumps(manifest, ensure_ascii=False, indent=2, sort_keys=True).encode())
    return _summary(manifest)


def _summary(manifest) -> dict:
    total = manifest['database']['bytes'] + sum(f['bytes'] for f in manifest['files'].values())
    return {
        'created_at': manifest['created_at'],
        'source_state': manifest['source_state'],
        'files': len(manifest['files']) + 1,
        'bytes': total,
        'v2_objects': manifest['v2_objects'],
        'tables': manifest['database']['tables'],
        'problems': manifest['problems'],
    }


def _member_rel(name: str) -> str:
    if name == MANIFEST:
        return name
    path = PurePosixPath(name)
    if not name.startswith(PREFIX) or path.is_absolute() or '..' in path.parts or name.endswith('/'):
        raise BackupError(f'허용되지 않은 백업 항목 경로: {name}')
    rel = name[len(PREFIX) :]
    if not rel or rel in DB_SIDECARS - {DB_NAME}:
        raise BackupError(f'허용되지 않은 백업 항목 경로: {name}')
    return rel


def _read(src, sink=None):
    """Stream the archive, check every member, and call sink(rel, data) for state files."""
    seen, artifacts, manifest, db_bytes = {}, {}, None, None
    try:
        with tarfile.open(fileobj=src, mode='r|gz') as tar:
            for member in tar:
                if member.isdir():
                    continue
                if not member.isfile():
                    raise BackupError(f'일반 파일이 아닌 백업 항목: {member.name}')
                rel = _member_rel(member.name)
                if rel in seen or (rel == MANIFEST and manifest is not None):
                    raise BackupError(f'중복된 백업 항목: {member.name}')
                data = tar.extractfile(member).read()
                if rel == MANIFEST:
                    manifest = json.loads(data)
                    continue
                seen[rel] = _sha(data)
                if rel == DB_NAME:
                    db_bytes = data
                match = ARTIFACT.fullmatch(rel)
                if match:
                    artifacts[match.group(1)] = data
                if sink:
                    sink(rel, data)
    except (tarfile.TarError, OSError, EOFError, ValueError) as exc:
        raise BackupError(f'백업 파일을 읽을 수 없습니다: {exc}') from exc
    if not isinstance(manifest, dict) or manifest.get('format') != FORMAT or manifest.get('version') != VERSION:
        raise BackupError('백업 manifest가 없거나 형식이 다릅니다.')
    if db_bytes is None:
        raise BackupError('백업에 상태 DB가 없습니다.')
    return manifest, seen, db_bytes, artifacts


def _check(manifest, seen, db_bytes, artifacts) -> dict:
    problems = []
    expected = {rel: f['sha256'] for rel, f in manifest['files'].items()}
    expected[DB_NAME] = manifest['database']['sha256']
    for rel in sorted(set(expected) | set(seen)):
        if rel not in seen:
            problems.append(f'파일 누락: {rel}')
        elif rel not in expected:
            problems.append(f'manifest에 없는 파일: {rel}')
        elif seen[rel] != expected[rel]:
            problems.append(f'파일 해시 불일치: {rel}')
    conn = sqlite3.connect(':memory:')
    try:
        conn.deserialize(db_bytes)
        facts = _db_facts(conn)
    except sqlite3.DatabaseError as exc:
        facts = None
        problems.append(f'상태 DB를 열 수 없습니다: {exc}')
    finally:
        conn.close()
    if facts:
        if facts['integrity'] != 'ok':
            problems.append(f'상태 DB 무결성 검사 실패: {facts["integrity"]}')
        if facts['tables'] != manifest['database']['tables']:
            problems.append('테이블 행 수가 manifest와 다릅니다.')
        problems += _artifact_problems(facts['objects'], artifacts)
    problems += [f'백업 시점 문제: {p}' for p in manifest.get('problems', [])]
    return {**_summary(manifest), 'ok': not problems, 'problems': problems}


def verify(src) -> dict:
    return _check(*_read(src))


def restore(src, target: Path) -> dict:
    """Restore into a target directory that is missing or empty. Removes what it wrote on failure."""
    target = Path(target)
    if target.exists() and (not target.is_dir() or any(target.iterdir())):
        raise BackupError(f'복원 대상이 비어 있지 않습니다: {target}', 'restore_target_not_empty')
    target.mkdir(parents=True, exist_ok=True)
    root = target.resolve()
    written = []

    def sink(rel, data):
        path = (root / rel).resolve()
        if not path.is_relative_to(root):
            raise BackupError(f'허용되지 않은 백업 항목 경로: {rel}')
        path.parent.mkdir(parents=True, exist_ok=True)
        with path.open('xb') as f:
            f.write(data)
            f.flush()
            os.fsync(f.fileno())
        written.append(path)

    try:
        result = _check(*_read(src, sink))
        if not result['ok']:
            raise BackupError('백업 검증 실패: ' + '; '.join(result['problems'][:5]))
    except BaseException:
        for path in written:
            path.unlink(missing_ok=True)
        for directory in sorted({p.parent for p in written}, key=lambda p: len(p.parts), reverse=True):
            while directory != root and directory.is_relative_to(root):
                try:
                    directory.rmdir()
                except OSError:
                    break
                directory = directory.parent
        raise
    return {**result, 'restored_to': str(root)}


def _file_sha(path: Path) -> str:
    h = hashlib.sha256()
    with path.open('rb') as f:
        for chunk in iter(lambda: f.read(1 << 20), b''):
            h.update(chunk)
    return h.hexdigest()


def copy_out(source: Path, dest_dir: Path, allow_same_disk: bool = False) -> dict:
    """Copy one verified backup file into a folder on another disk and verify the copy.

    Backups under backups/ share a disk with the state they protect, so a disk failure loses both.
    The copy is written under a temporary name, compared by SHA-256, verified again as a backup, and
    only then renamed into place. A file already present with the same content is left alone; one
    with different content is never overwritten.
    """
    source, dest_dir = Path(source).resolve(), Path(dest_dir).resolve()
    with source.open('rb') as f:
        checked = verify(f)
    if not checked['ok']:
        raise BackupError(
            f'원본 백업 검증 실패: {source.name}: ' + '; '.join(checked['problems'][:3]), 'copy_source_invalid'
        )
    dest_dir.mkdir(parents=True, exist_ok=True)
    try:
        os.chmod(dest_dir, 0o700)
    except OSError:
        pass  # e.g. an exFAT drive without permissions
    if not allow_same_disk and os.stat(dest_dir).st_dev == os.stat(source).st_dev:
        raise BackupError(
            f'복사 대상이 원본과 같은 디스크입니다: {dest_dir}. 외장 디스크 등 다른 저장 장치를 지정하세요.',
            'copy_same_disk',
        )
    digest = _file_sha(source)
    final = dest_dir / source.name
    if final.exists():
        if _file_sha(final) == digest:
            return {'source': str(source), 'copy': str(final), 'sha256': digest, 'status': 'already_present'}
        raise BackupError(f'같은 이름의 다른 파일이 이미 있습니다: {final}', 'copy_conflict')
    partial = dest_dir / (source.name + '.partial')
    try:
        with source.open('rb') as src, partial.open('xb') as out:
            for chunk in iter(lambda: src.read(1 << 20), b''):
                out.write(chunk)
            out.flush()
            os.fsync(out.fileno())
        if _file_sha(partial) != digest:
            raise BackupError(f'복사본 해시가 원본과 다릅니다: {partial}', 'copy_hash_mismatch')
        with partial.open('rb') as f:
            again = verify(f)
        if not again['ok']:
            raise BackupError('복사본 검증 실패: ' + '; '.join(again['problems'][:3]), 'copy_verify_failed')
        try:
            os.chmod(partial, 0o600)
        except OSError:
            pass
        os.replace(partial, final)
    except BaseException:
        partial.unlink(missing_ok=True)
        raise
    return {
        'source': str(source),
        'copy': str(final),
        'sha256': digest,
        'bytes': final.stat().st_size,
        'status': 'copied',
    }


def _open_out(out: str, state: Path):
    if out == '-':
        return sys.stdout.buffer, None
    path = Path(out).resolve()
    if path.is_relative_to(Path(state).resolve()):
        raise BackupError('백업 파일을 상태 폴더 안에 만들 수 없습니다.', 'backup_inside_state')
    path.parent.mkdir(parents=True, exist_ok=True)
    return path.open('xb'), path


def _open_in(src: str):
    return sys.stdin.buffer if src == '-' else open(src, 'rb')


def run(command: str, state: Path, path: str, target: Path | None = None) -> tuple[dict, int]:
    """Shared by `python -m pilot` and the standalone entry point. Returns (result, exit code)."""
    if command == 'backup':
        f, created = _open_out(path, state)
        try:
            result = create(state, f)
        except BaseException:
            if created:
                f.close()
                created.unlink(missing_ok=True)
            raise
        if created:
            f.close()
            result['backup_file'] = str(created)
        return result, 2 if result['problems'] else 0
    with _open_in(path) as f:
        if command == 'verify-backup':
            result = verify(f)
            return result, 0 if result['ok'] else 2
        return restore(f, target), 0


def main(argv=None):
    parser = argparse.ArgumentParser(description='KHMP 상태 백업·검증·복원')
    parser.add_argument('command', choices=['backup', 'verify-backup', 'restore'])
    parser.add_argument('path', help="백업 파일 경로. '-'는 표준 입출력")
    parser.add_argument('--state', type=Path, help='backup 대상 상태 폴더')
    parser.add_argument('--target', type=Path, help='restore 대상(없거나 빈 폴더)')
    args = parser.parse_args(argv)
    state = args.state or Path(os.environ.get('KHMP_STATE_DIR', Path(__file__).resolve().parent.parent / '.pilot'))
    if args.command == 'restore' and not args.target:
        parser.error('restore에는 --target이 필요합니다.')
    try:
        result, code = run(args.command, state, args.path, args.target)
    except BackupError as exc:
        print(json.dumps({'error': exc.code, 'message': str(exc)}, ensure_ascii=False), file=sys.stderr)
        sys.exit(1)
    print(
        json.dumps(result, ensure_ascii=False, indent=2),
        file=sys.stderr if args.path == '-' and args.command == 'backup' else sys.stdout,
    )
    sys.exit(code)


if __name__ == '__main__':
    main()
