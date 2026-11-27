from __future__ import annotations

import json


def log(conn, actor, action, entity, entity_id, now, detail=None):
    """Append an audit row. Callers must never put full license keys in `detail`."""
    conn.execute("INSERT INTO audit_log(ts, actor, action, entity, entity_id, detail_json) VALUES(?,?,?,?,?,?)",
                 (int(now), actor, action, entity, str(entity_id), json.dumps(detail or {}, sort_keys=True)))
