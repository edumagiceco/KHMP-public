import os
import sys

from pilot.environment import load_project_env
from pilot.ingest import ingest_development
from pilot.store import PilotError, Store
from pilot.cli import main


def start():
    load_project_env()
    if len(sys.argv) > 1 and sys.argv[1] == 'serve' and os.environ.get('KHMP_AUTO_SETUP', '1') == '1':
        try:
            store = Store()
            inventory = store.inventory()
            print(f"Dataset verified: {inventory['documents']} documents", flush=True)
            result = ingest_development(store, progress=lambda r: print(f"{r['source_id']}: {r['status']}", flush=True))
            if result['failed']:
                print(f"Startup stopped: {result['failed']} extraction failures", file=sys.stderr)
                return 1
            print(f"Development documents ready: {result['successful']}", flush=True)
        except (PilotError, OSError, ValueError):
            print('Startup stopped: check the read-only data mount, manifests, and state volume.', file=sys.stderr)
            return 1
    main()
    return 0


if __name__ == '__main__':
    sys.exit(start())
