from unittest.mock import patch
import io
import json
import sqlite3
import tarfile
import tempfile
from pathlib import Path

import test_pipeline as fixtures
from pilot import backup
from pilot.store import Store
import hashlib


# Earlier (removed) v2 runs left artifacts in existing state folders; backup still verifies them.
def canonical(value):
    return json.dumps(value, ensure_ascii=False, sort_keys=True, separators=(',', ':'), allow_nan=False)


def sha(value):
    return hashlib.sha256(canonical(value).encode()).hexdigest()


class BackupTests(fixtures.Fixture):
    def setUp(self):
        super().setUp()
        self.artifacts = self.store.state / 'v2' / 'artifacts'
        self.artifacts.mkdir(parents=True)
        with self.store.connect() as conn:
            conn.execute(
                'CREATE TABLE v2_objects (id TEXT PRIMARY KEY, kind TEXT NOT NULL, sha256 TEXT NOT NULL,'
                ' created_at TEXT NOT NULL)'
            )
        self.artifact_id = self.put_artifact({'note': '합성 산출물'})
        runs = self.store.state / 'runs' / 'run-synthetic'
        runs.mkdir(parents=True)
        (runs / 'report.json').write_text('{"synthetic": true}')
        self.out = Path(tempfile.mkdtemp(dir=self.root))

    def put_artifact(self, payload):
        ident = 'art-' + 'a' * 31 + str(len(list(self.artifacts.iterdir())))
        body = {
            'artifact_id': ident,
            'artifact_type': 'synthetic',
            'input_refs': [],
            'task_ref': None,
            'payload': payload,
        }
        body['content_sha256'] = digest = sha(body)
        (self.artifacts / f'{ident}.json').write_text(canonical(body))
        with self.store.connect() as conn:
            conn.execute(
                "INSERT INTO v2_objects VALUES(?,?,?,'2026-11-14T00:00:00+00:00')", (ident, 'synthetic', digest)
            )
        return ident

    def archive(self):
        buf = io.BytesIO()
        summary = backup.create(self.store.state, buf)
        buf.seek(0)
        return buf, summary

    def rewrite(self, buf, change):
        """Copy an archive, letting change(name, data) return new bytes, None to drop, or extra members."""
        out = io.BytesIO()
        with tarfile.open(fileobj=buf, mode='r|gz') as src, tarfile.open(fileobj=out, mode='w|gz') as dst:
            for member in src:
                data = src.extractfile(member).read()
                data = change(member.name, data)
                if data is not None:
                    backup._add(dst, member.name, data)
        out.seek(0)
        return out

    def test_roundtrip_restores_identical_state(self):
        buf, summary = self.archive()
        self.assertEqual(summary['problems'], [])
        self.assertEqual(summary['v2_objects'], 1)
        self.assertTrue(backup.verify(buf)['ok'])
        buf.seek(0)
        target = self.root / 'restored'
        result = backup.restore(buf, target)
        self.assertTrue(result['ok'])
        restored = Store(self.root, target)
        self.assertEqual(
            restored.rows('SELECT count(*) n FROM blocks')[0]['n'],
            self.store.rows('SELECT count(*) n FROM blocks')[0]['n'],
        )
        saved = json.loads((restored.state / 'v2' / 'artifacts' / f'{self.artifact_id}.json').read_text())
        self.assertEqual(saved['payload'], {'note': '합성 산출물'})
        self.assertEqual((target / 'runs/run-synthetic/report.json').read_text(), '{"synthetic": true}')

    def test_snapshot_includes_committed_wal_rows(self):
        held = sqlite3.connect(self.store.db_path)
        held.execute('PRAGMA journal_mode=WAL')
        held.execute("INSERT INTO audit_events(created_at,event,target,payload) VALUES('t','synthetic','x','{}')")
        held.commit()
        try:
            buf, summary = self.archive()
        finally:
            held.close()
        self.assertEqual(
            summary['tables']['audit_events'], self.store.rows('SELECT count(*) n FROM audit_events')[0]['n']
        )
        names = tarfile.open(fileobj=buf, mode='r:gz').getnames()
        self.assertFalse(any(n.endswith(('-wal', '-shm')) for n in names))

    def test_tampered_file_fails_verification_and_restore_cleans_up(self):
        buf, _ = self.archive()
        bad = self.rewrite(buf, lambda n, d: b'changed' if n == 'state/runs/run-synthetic/report.json' else d)
        result = backup.verify(bad)
        self.assertFalse(result['ok'])
        self.assertIn('파일 해시 불일치: runs/run-synthetic/report.json', result['problems'])
        bad.seek(0)
        target = self.root / 'restored'
        with self.assertRaises(backup.BackupError):
            backup.restore(bad, target)
        self.assertEqual(list(target.iterdir()), [])

    def test_tampered_artifact_and_missing_file_are_reported(self):
        buf, _ = self.archive()

        def change(name, data):
            if name.startswith('state/v2/artifacts/'):
                obj = json.loads(data)
                obj['payload'] = {'note': '변조'}
                return canonical(obj).encode()
            return None if name == 'state/runs/run-synthetic/report.json' else data

        problems = backup.verify(self.rewrite(buf, change))['problems']
        self.assertIn(f'v2 산출물 해시 불일치: {self.artifact_id}', problems)
        self.assertIn('파일 누락: runs/run-synthetic/report.json', problems)

    def test_missing_artifact_at_backup_time_is_flagged(self):
        (self.artifacts / f'{self.artifact_id}.json').unlink()
        buf, summary = self.archive()
        self.assertEqual(summary['problems'], [f'v2 산출물 파일 없음: {self.artifact_id}'])
        self.assertFalse(backup.verify(buf)['ok'])

    def test_rejects_unsafe_members_and_extra_files(self):
        for name in ['state/../escape.txt', '/etc/x', 'other/x', 'state/pilot.sqlite3-wal']:
            buf, _ = self.archive()
            out = io.BytesIO()
            with tarfile.open(fileobj=buf, mode='r|gz') as src, tarfile.open(fileobj=out, mode='w|gz') as dst:
                backup._add(dst, name, b'x')
                for m in src:
                    backup._add(dst, m.name, src.extractfile(m).read())
            out.seek(0)
            target = self.root / f'restored-{abs(hash(name))}'
            with self.assertRaises(backup.BackupError):
                backup.restore(out, target)
            self.assertFalse((self.root / 'escape.txt').exists())
        buf, _ = self.archive()
        extra = self.rewrite(buf, lambda n, d: d)
        out = io.BytesIO()
        with tarfile.open(fileobj=extra, mode='r|gz') as src, tarfile.open(fileobj=out, mode='w|gz') as dst:
            backup._add(dst, 'state/planted.txt', b'x')
            for m in src:
                backup._add(dst, m.name, src.extractfile(m).read())
        out.seek(0)
        self.assertIn('manifest에 없는 파일: planted.txt', backup.verify(out)['problems'])

    def test_restore_refuses_non_empty_target(self):
        buf, _ = self.archive()
        target = self.root / 'occupied'
        target.mkdir()
        (target / 'keep.txt').write_text('user data')
        with self.assertRaises(backup.BackupError) as cm:
            backup.restore(buf, target)
        self.assertEqual(cm.exception.code, 'restore_target_not_empty')
        self.assertEqual((target / 'keep.txt').read_text(), 'user data')

    def test_cli_refuses_output_inside_state_and_overwrite(self):
        with self.assertRaises(backup.BackupError) as cm:
            backup.run('backup', self.store.state, str(self.store.state / 'b.tar.gz'))
        self.assertEqual(cm.exception.code, 'backup_inside_state')
        path = self.out / 'b.tar.gz'
        result, code = backup.run('backup', self.store.state, str(path))
        self.assertEqual(code, 0)
        self.assertEqual(result['backup_file'], str(path.resolve()))
        with self.assertRaises(FileExistsError):
            backup.run('backup', self.store.state, str(path))
        result, code = backup.run('verify-backup', self.store.state, str(path))
        self.assertEqual((code, result['ok']), (0, True))

    def test_backup_does_not_modify_state(self):
        before = {p: p.read_bytes() for p in self.store.state.rglob('*') if p.is_file() and 'sqlite3' not in p.name}
        rows = self.store.rows('SELECT count(*) n FROM audit_events')[0]['n']
        self.archive()
        after = {p: p.read_bytes() for p in self.store.state.rglob('*') if p.is_file() and 'sqlite3' not in p.name}
        self.assertEqual(before, after)
        self.assertEqual(self.store.rows('SELECT count(*) n FROM audit_events')[0]['n'], rows)

    def test_copy_out_verifies_and_never_overwrites(self):
        buf, _ = self.archive()
        src = self.out / 'state-1.tar.gz'
        src.write_bytes(buf.getvalue())
        dest = self.root / 'offsite'
        # Same disk is refused unless explicitly allowed (temporary folders share the test disk).
        with self.assertRaises(backup.BackupError) as e:
            backup.copy_out(src, dest)
        self.assertEqual(e.exception.code, 'copy_same_disk')
        r = backup.copy_out(src, dest, allow_same_disk=True)
        self.assertEqual(r['status'], 'copied')
        copy = dest / 'state-1.tar.gz'
        self.assertEqual(copy.read_bytes(), src.read_bytes())
        self.assertEqual(oct(copy.stat().st_mode & 0o777), '0o600')
        self.assertEqual(oct(dest.stat().st_mode & 0o777), '0o700')
        with copy.open('rb') as f:
            self.assertTrue(backup.verify(f)['ok'])
        # Running again leaves the identical copy alone.
        self.assertEqual(backup.copy_out(src, dest, allow_same_disk=True)['status'], 'already_present')
        # A different file under the same name is never overwritten.
        self.put_artifact({'note': '두 번째 합성 산출물'})
        other, _ = self.archive()
        src.write_bytes(other.getvalue())
        before = copy.read_bytes()
        with self.assertRaises(backup.BackupError) as e:
            backup.copy_out(src, dest, allow_same_disk=True)
        self.assertEqual(e.exception.code, 'copy_conflict')
        self.assertEqual(copy.read_bytes(), before)
        self.assertEqual([p.name for p in dest.iterdir()], ['state-1.tar.gz'])

    def test_copy_out_refuses_an_invalid_source_and_leaves_nothing(self):
        buf, _ = self.archive()
        bad = self.rewrite(buf, lambda n, d: b'changed' if n == 'state/runs/run-synthetic/report.json' else d)
        src = self.out / 'bad.tar.gz'
        src.write_bytes(bad.getvalue())
        dest = self.root / 'offsite-bad'
        with self.assertRaises(backup.BackupError) as e:
            backup.copy_out(src, dest, allow_same_disk=True)
        self.assertEqual(e.exception.code, 'copy_source_invalid')
        self.assertFalse(dest.exists() and any(dest.iterdir()))

    def test_copy_out_removes_partial_copy_when_the_copy_differs(self):
        buf, _ = self.archive()
        src = self.out / 'state-2.tar.gz'
        src.write_bytes(buf.getvalue())
        dest = self.root / 'offsite-partial'
        real = backup._file_sha
        calls = []

        def flaky(path):
            calls.append(path)
            return 'x' * 64 if str(path).endswith('.partial') else real(path)

        with patch.object(backup, '_file_sha', flaky):
            with self.assertRaises(backup.BackupError) as e:
                backup.copy_out(src, dest, allow_same_disk=True)
        self.assertEqual(e.exception.code, 'copy_hash_mismatch')
        self.assertEqual(list(dest.iterdir()), [])
