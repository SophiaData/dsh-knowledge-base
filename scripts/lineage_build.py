"""Offline lineage compiler. Only reads filtered batches under a local backup directory."""
import argparse
import base64
import collections
import datetime as dt
import gzip
import hashlib
import json
import logging
from pathlib import Path
import re
from dataclasses import dataclass, field

import sqlglot as sg
from sqlglot import exp

logging.getLogger("sqlglot").setLevel(logging.ERROR)
DOMAIN = re.compile(r"^(?:vw_)?(?:tb_)?(?:ods|dim|dwd|dwf|dws|dwt|dwm|dwsum|dmr|ads|rp|stg|oss)_(ord|mar|mkt)_")
NAME = re.compile(r"^[a-z_][a-z0-9_]*\.[a-z_][a-z0-9_]*$")
TEMP = re.compile(r"^(?:tmp_|temp_|t_tmp_|@)")

def digest(value):
    return hashlib.sha256(json.dumps(value, ensure_ascii=False, sort_keys=True).encode()).hexdigest()


def scope(name):
    match = DOMAIN.match(name.split(".")[-1])
    if not match:
        return "other"
    return "ord" if match[1] == "ord" else "mkt"


def projection(expr):
    # Preserve column-level transformations only, without literal values or subqueries.
    if next(expr.find_all(exp.Query), None):
        return "子查询"
    if isinstance(expr, exp.Alias):
        expr = expr.this
    s = expr.sql(comments=False)
    s = re.sub(r"(?<![A-Za-z_])\d{6,}\b", "?", s)
    return re.sub(r"\s+", " ", s)[:240]


@dataclass
class Relation:
    # Each value is (projected name, physical column origins, final projection).
    values: list = field(default_factory=list)
    tables: set = field(default_factory=set)
    unknown_width: bool = False

    def __post_init__(self):
        self.names = {}
        for name, refs, _ in self.values:
            self.names[name] = None if name in self.names else refs

    def rename(self, names):
        if not names:
            return self
        if len(names) != len(self.values) or self.unknown_width:
            return Relation([], self.tables, True)
        return Relation([(k.lower(), v[1], v[2]) for k, v in zip(names, self.values)], self.tables)


LATERAL = re.compile(r"\blateral\s+view\s+(?:outer\s+)?(explode|json_tuple|posexplode)\s*\(", re.I)
OUTPUT = re.compile(r"\s*(`?\w+`?)\s+as\s+(`?\w+`?(?:\s*,\s*`?\w+`?)*)", re.I)


def expand_laterals(sql):
    # Hive dialect loses a JOIN after LATERAL VIEW. Model these three known table functions
    # as correlated sources. Each generated output depends on the input expression.
    offset = 0
    while match := LATERAL.search(sql, offset):
        offset, depth = match.end(), 1
        end = offset
        while depth and end < len(sql):
            depth += (sql[end] == "(") - (sql[end] == ")")
            end += 1
        alias = OUTPUT.match(sql, end)
        if depth or not alias:
            continue
        call = " CROSS JOIN __kg_" + match[1].lower() + "(" + sql[offset:end]
        replacement = call + " " + alias[1] + "(" + alias[2] + ") "
        sql = sql[:match.start()] + replacement + sql[alias.end():]
        offset = match.start() + len(replacement)
    return sql


def clean_statements(sql):
    # The collector removes quoted strings and comments before statement boundaries.
    clean = re.sub(r"\blifecycle\s+\d+\b(?=\s+as\b)", "", sql, flags=re.I)
    for s in clean.split(";"):
        s = s.strip()
        if s:
            yield expand_laterals(s) if "lateral" in s.lower() else s


class Resolver:
    def __init__(self, node, schemas, aliases=None):
        self.node, self.schemas = node, schemas
        self.aliases = aliases or {}
        self.pg = node["kind"] == "Hologres SQL"
        self.project = "cda" if self.pg else node["project"]
        self.virtual, self.physical = {}, {}
        self.issues, self.missing, self.deps = collections.Counter(), set(), set()
        self.targets, self.tables, self.fields = set(), set(), {}

    def key(self, table):
        if table.catalog:
            raw = ".".join([table.catalog, table.db, table.name]).lower()
            return self.aliases.get(raw, raw)
        return ((table.db or self.project) + "." + table.name).lower()

    def relation(self, t, env):
        if isinstance(t, exp.Subquery):
            out = self.select(t.this, env)
        elif isinstance(t, exp.Table) and isinstance(t.this, exp.Identifier):
            name = t.name.lower()
            key = self.key(t)
            if not t.db and name in env:
                out = env[name]
            elif key in self.virtual:
                out = self.virtual[key]
            elif key in self.physical:
                out = self.physical[key]
            elif key in self.schemas:
                self.deps.add(key)
                out = Relation([(c["name"], {(key, c["name"])}, c["name"])
                                for c in self.schemas[key]["columns"]], {key})
                self.physical[key] = out
            else:
                if not TEMP.match(name):
                    self.missing.add(key)
                self.issues["missing-source" if not TEMP.match(name) else "unresolved-temp"] += 1
                out = Relation(unknown_width=True)
        else:
            self.issues["unsupported-relation"] += 1
            out = Relation(unknown_width=True)
        return out.rename(t.alias_column_names)

    def ctes(self, expr, env):
        clause = expr.args.get("with_")
        if not clause:
            return env
        result = env.copy()
        if clause.args.get("recursive"):
            self.issues["recursive-cte"] += 1
            return None
        for cte in clause.expressions:
            key = cte.alias_or_name.lower()
            result[key] = self.select(cte.this, result).rename(cte.alias_column_names)
        return result

    def resolve(self, col, by_alias):
        name, qualifier = col.name.lower(), col.table.lower()
        if qualifier:
            match = by_alias.get(qualifier)
            if match and (not col.db or any(k.startswith(col.db.lower()+".") for k in match.tables)):
                return match.names.get(name)
            return None
        if any(r.unknown_width for r in by_alias.values()):
            return None
        matches = [r.names[name] for r in by_alias.values() if name in r.names]
        return matches[0] if len(matches) == 1 else None

    def select(self, expr, env):
        while isinstance(expr, (exp.Subquery, exp.Paren)):
            expr = expr.this
        env = self.ctes(expr, env)
        if env is None:
            return Relation(unknown_width=True)
        if isinstance(expr, exp.SetOperation):
            left, right = self.select(expr.this, env), self.select(expr.expression, env)
            tables = left.tables | right.tables
            if (expr.args.get("by_name") or left.unknown_width or right.unknown_width
                    or len(left.values) != len(right.values)):
                self.issues["set-arity"] += 1
                return Relation([], tables, True)
            if isinstance(expr, exp.Union):
                values = [(a[0], a[1] | b[1], a[2] if a[2] == b[2] else "多分支投影")
                          for a, b in zip(left.values, right.values)]
            else:
                values = left.values
            return Relation(values, tables)
        if not isinstance(expr, exp.Select):
            self.issues["unsupported-select"] += 1
            return Relation(unknown_width=True)
        source = expr.args.get("from_")
        items = [(source.this, False)] if source else []
        items.extend((j.this, j.kind in ("SEMI", "ANTI")) for j in expr.args.get("joins") or [])
        by_alias, tables = {}, set()
        repeated = set()
        for item, filter_only in items:
            expanded = isinstance(item, exp.Table) and isinstance(item.this, exp.Anonymous) and item.this.name in (
                "__kg_explode", "__kg_json_tuple", "__kg_posexplode")
            if expanded:
                refs = set()
                for col in item.this.find_all(exp.Column):
                    found = self.resolve(col, by_alias)
                    if found is None:
                        self.issues["unresolved-lateral"] += 1
                    else:
                        refs.update(found)
                label = item.this.name[5:].upper() + " · 展开列"
                relation = Relation([(k.lower(), refs, label) for k in item.alias_column_names],
                                    {r[0] for r in refs})
            else:
                relation = self.relation(item, env)
            tables.update(relation.tables)
            if filter_only:
                continue
            alias = item.alias_or_name.lower()
            if alias in by_alias:
                prior = by_alias[alias]
                # Only names unique within the combined scope are resolvable. A qualified
                # star on a repeated alias has no reliable column order.
                repeated.add(alias)
                unknown = prior.unknown_width or relation.unknown_width
                if not expanded:
                    self.issues["reused-alias"] += 1
                by_alias[alias] = Relation([] if unknown else prior.values + relation.values,
                                           prior.tables | relation.tables, unknown)
                continue
            by_alias[alias] = relation
        lateral = bool(expr.args.get("laterals"))
        if lateral:
            self.issues["lateral"] += 1
        joined = any(j.args.get("using") or j.args.get("method") == "NATURAL" for j in expr.args.get("joins") or [])
        values = []
        for obj in expr.expressions:
            if isinstance(obj, exp.Star) or (isinstance(obj, exp.Column) and obj.is_star):
                which = obj.table.lower() if isinstance(obj, exp.Column) else ""
                star = obj.this if which else obj
                sources = [by_alias.get(which)] if which else list(by_alias.values())
                if ((not which and (joined or lateral or repeated)) or which in repeated
                        or not sources or any(not r or r.unknown_width for r in sources)
                        or any(star.args.values())):
                    self.issues["unknown-star"] += 1
                    return Relation([], tables, True)
                for rel in sources:
                    values.extend(rel.values)
                continue
            name = obj.alias_or_name.lower()
            refs = set()
            if next(obj.find_all(exp.Query), None):
                self.issues["scalar-subquery"] += 1
            else:
                for col in obj.find_all(exp.Column):
                    found = None if lateral and not col.table else self.resolve(col, by_alias)
                    if found is None:
                        self.issues["unresolved-column"] += 1
                    else:
                        refs.update(found)
            values.append((name, refs, projection(obj) if refs else ""))
        return Relation(values, tables)

    def store(self, target, relation, names, part):
        self.targets.add(target)
        if target not in self.schemas:
            self.missing.add(target)
            self.issues["missing-target"] += 1
            return
        self.deps.add(target)
        self.tables.update((source, target) for source in relation.tables)
        cols = self.schemas[target]["columns"]
        allowed = {c["name"] for c in cols}
        parts = {c["name"] for c in cols if c["partition"]}
        static, dynamic = set(), []
        for spec in (part.expressions if part else []):
            if isinstance(spec, exp.EQ):
                static.add(spec.this.name.lower())
            elif isinstance(spec, exp.Column):
                dynamic.append(spec.name.lower())
            else:
                self.issues["partition-spec"] += 1
                return
        if part and (static | set(dynamic) != parts or static.intersection(dynamic)):
            self.issues["partition-mismatch"] += 1
            return
        targets = [name.lower() for name in names] if names else [
            c["name"] for c in cols if not part or not c["partition"]]
        if part and not names:
            targets.extend(dynamic)
        if (relation.unknown_width or len(targets) != len(relation.values) or set(targets) - allowed
                or len(set(targets)) != len(targets) or static.intersection(targets)):
            self.issues["target-arity"] += 1
            return
        for tgt, (_, refs, expr) in zip(targets, relation.values):
            for src, col in sorted(refs):
                key = (src, col, target, tgt)
                if self.fields.get(key, expr) != expr:
                    expr = "多分支投影"
                self.fields[key] = expr

    def analyze(self, a):
        if isinstance(a, exp.Drop) and isinstance(a.this, exp.Table):
            self.virtual.pop(self.key(a.this), None)
            return
        if isinstance(a, exp.Command) and str(a.this).upper() == "CREATE":
            self.issues["unsupported-create"] += 1
            return
        if isinstance(a, (exp.Merge, exp.Update, exp.PropertyEQ)):
            self.issues["unsupported-write"] += 1
            return
        if not isinstance(a, (exp.Insert, exp.Create)):
            return
        dest = a.this
        names = []
        if isinstance(dest, exp.Schema):
            names = [c.name for c in dest.expressions]
            dest = dest.this
        if not isinstance(dest, exp.Table):
            self.issues["unsupported-target"] += 1
            return
        key = self.key(dest)
        if a.expression is None:
            return
        env = self.ctes(a, {})
        if env is None:
            return
        rel = self.select(a.expression, env)
        if TEMP.match(dest.name.lower()) or (isinstance(a, exp.Create) and key not in self.schemas and scope(key) == "other"):
            self.virtual[key] = rel.rename(names)
            return
        self.store(key, rel, names, dest.args.get("partition"))
        if a.args.get("conflict"):
            self.issues["insert-only-on-conflict"] += 1

    def run(self):
        for sql in clean_statements(self.node["sql"]):
            if self.node["kind"] == "ODPS Script":
                sql = re.sub(r"@([a-z_]\w*)", r"tmp_kg_\1", sql, flags=re.I)
                sql = re.sub(r"^(tmp_kg_\w+)\s*:=\s*(?=select\b|with\b)", r"CREATE TABLE \1 AS ", sql, flags=re.I)
                if re.match(r"^\s*(?:function|if|end|elseif|elsif|else|begin|exception|while|for|declare|set|do|then|loop|return)\b", sql, flags=re.I):
                    if not re.search(r"\b(?:select|insert|update|delete|merge|create|alter|drop)\b", sql, flags=re.I):
                        self.issues["script-control"] += 1
                        continue
            try:
                expr = sg.parse_one(sql, read="postgres" if self.pg else "hive")
            except (sg.errors.SqlglotError, ValueError, RecursionError):
                self.issues["parse-error"] += 1
                continue
            self.analyze(expr)
        if not self.targets:
            self.issues["no-proven-target"] += 1
        return dict(issues=dict(self.issues), targets=sorted(self.targets), missing=sorted(self.missing),
                    deps=sorted(self.deps), tables=sorted(self.tables),
                    fields=[(*key, value) for key, value in sorted(self.fields.items())])


def load_batches(root):
    data = {k: {} for k in ("schemas", "nodes", "issues", "failures", "kinds", "aliases")}
    data.update(expected=set(), extra=set())
    paths = sorted(root.glob("*.b64"), key=lambda p: (p.stat().st_mtime_ns, p.name))
    if any(p.name.startswith("run-") for p in paths):
        paths = sorted(paths)
        if any(p.name != f"run-{i:05d}.b64" for i, p in enumerate(paths)):
            raise ValueError("mixed or missing refresh batches")
    for path in paths:
        raw = b"".join(path.read_bytes().splitlines())
        batch = json.loads(gzip.decompress(base64.b64decode(raw, validate=True)))
        if data.get("sealed") or ("bizDate" in batch and batch["bizDate"] != data.get("bizDate", batch["bizDate"])):
            raise ValueError("mixed or already closed collection")
        for key in ("schemas", "nodes", "issues", "failures", "kinds", "expected", "extra", "aliases"):
            data[key].update(batch.get(key, {}))
        for key in ("bizDate", "nonSQL", "childCount", "inventory", "sealed"):
            if key in batch:
                data[key] = batch[key]
    for name in data["schemas"]:
        data["failures"].pop(name, None)
    for num in data["nodes"]:
        data["issues"].pop(num, None)
    return data


def check_schemas(schemas):
    if not schemas:
        raise ValueError("empty schema set")
    for name, row in schemas.items():
        cols = row["columns"]
        if not NAME.fullmatch(name) or not cols or len({c["name"] for c in cols}) != len(cols):
            raise ValueError("invalid schema " + name)
        for c in cols:
            if (not c["name"] or not isinstance(c["partition"], bool) or
                    (not c["type"] and row["kind"] != "view")):
                raise ValueError("invalid column " + name)


def compile_nodes(data, cache=None):
    schemas = data["schemas"]
    check_schemas(schemas)
    hashes = {k: digest(v) for k, v in schemas.items()}
    version = digest([sg.__version__, Path(__file__).read_text(encoding="utf-8")])
    old = cache["nodes"] if cache and cache.get("version") == version else {}
    updated, reused = {}, 0
    for num, node in sorted(data["nodes"].items()):
        prev = old.get(num, {})
        identity = digest([node, data.get("aliases", {})])
        if (prev.get("identity") == identity and all(hashes.get(k) == val
                for k, val in prev["schemas"].items())):
            updated[num] = prev
            reused += 1
        else:
            result = Resolver(node, schemas, data.get("aliases")).run()
            dependencies = sorted(set(result["deps"] + result["missing"]))
            updated[num] = dict(identity=identity, schemas={k: hashes.get(k) for k in dependencies}, result=result)
    return {"version": version, "nodes": updated}, reused


def assemble(data, cache):
    schemas = data["schemas"]
    known = {name: {c["name"] for c in t["columns"]} for name, t in schemas.items()}
    table_edges, field_edges, log = [], [], {}
    missing = collections.defaultdict(set)
    sources, targets, by_pair = set(), collections.defaultdict(set), set()
    def add_edge(src, dst, num, title, sha, kind):
        if src not in known or dst not in known or (src, dst, num) in by_pair:
            raise ValueError("missing or duplicate edge")
        by_pair.add((src, dst, num))
        table_edges.append(dict(source=src, target=dst, nodeId=num, nodeName=title,
                                scriptSha256=sha, confidence=kind, self=src == dst))
    def add_field(src, col, dst, to, label, num, title, kind):
        if (src, dst, num) not in by_pair or col not in known[src] or to not in known[dst]:
            raise ValueError("dangling column endpoint")
        field_edges.append(dict(sourceTable=src, sourceColumn=col, targetTable=dst, targetColumn=to,
                                expression=label, nodeId=num, nodeName=title, confidence=kind))
        if src != dst:
            targets[dst].add(to)
            sources.add(src)
    for num, entry in cache["nodes"].items():
        result = entry["result"]
        node = data["nodes"][num]
        for key in result["missing"]:
            if key and len(key) < 256 and re.fullmatch(r"[a-z0-9_.]+", key):
                missing[key].add(num)
        name = node["name"]
        log[num] = dict(name=name, hash=node["hash"], targets=result["targets"], issues=result["issues"],
                        tables=len(result["tables"]), fields=len(result["fields"]))
        for src, dst in result["tables"]:
            add_edge(src, dst, num, name, node["hash"], "sql")
        for src, col, dst, to, label in result["fields"]:
            add_field(src, col, dst, to, label, num, name, "sql")
    foreign_gaps = {}
    for dst, row in sorted(schemas.items()):
        if row["kind"] != "f":
            continue
        src = row.get("foreign")
        if src not in known:
            foreign_gaps[dst] = src or "unknown-source"
            continue
        num, title = "external:" + dst, "Hologres 外表目录"
        add_edge(src, dst, num, title, "", "catalog")
        for col in sorted(known[src].intersection(known[dst])):
            add_field(src, col, dst, col, "外表同名列 · 目录推定", num, title, "catalog")
        if known[dst] - known[src]:
            foreign_gaps[dst] = sorted(known[dst] - known[src])
    tables = []
    domains = {}
    for key, meta in sorted(schemas.items()):
        proj, name = key.split(".")
        domain = scope(key) if proj in ("giikin", "giikin_aliyun", "cda") else "other"
        columns = meta["columns"]
        tables.append(dict(id=key, project=proj, name=name, domain=domain, kind=data["kinds"].get(key,meta["kind"]),
                           columns=columns, mappedColumns=len(targets.get(key, ())) ))
        counts = domains.setdefault(domain, collections.Counter())
        counts.update(tables=1, columns=len(columns), mappedTables=int(key in targets),
                      mappedColumns=len(targets.get(key, ())), missingTypes=sum(not c["type"] for c in columns))
    stats = dict(tables=len(tables), columns=sum(len(t["columns"]) for t in tables),
                 tableEdges=len(table_edges), fieldEdges=len(field_edges),
                 nonSelfTableEdges=sum(not e["self"] for e in table_edges),
                 nonSelfFieldEdges=sum(e["sourceTable"] != e["targetTable"] for e in field_edges),
                 mappedTables=len(targets), mappedColumns=sum(map(len, targets.values())),
                 catalogFields=sum(e["confidence"] == "catalog" for e in field_edges),
                 nodes=len(log), nodesWithIssues=sum(bool(v["issues"]) for v in log.values()),
                 nodesWithFields=sum(bool(v["fields"]) for v in log.values()), skippedNodes=len(data["issues"]))
    expected = data["expected"] | set(missing) | set(data["failures"]) | data["extra"]
    gaps = sorted(expected - schemas.keys())
    stats["unverified"] = len(gaps)
    stats["nodesWithParseErrors"] = sum("parse-error" in v["issues"] for v in log.values())
    stats["missingReferences"] = sum(bool(missing.get(k)) for k in gaps)
    stats["missingTypes"] = sum(d["missingTypes"] for d in domains.values())
    stats["failedReads"] = len(data["failures"])
    stats["scriptControlFragments"] = sum(v["issues"].get("script-control", 0) for v in log.values())
    report = dict(bizDate=data["bizDate"], stats=stats, domains=domains, inventory=data.get("inventory", {}),
                  failedReads=data["failures"], skippedNodes=data["issues"], nonSQL=data["nonSQL"],
                  excludedChildren=data["childCount"], missingReferences={n:sorted(missing[n]) for n in gaps},
                  foreignGaps=foreign_gaps, unresolvedTypes={k:sum(not c["type"] for c in v["columns"]) for k,v in schemas.items()
                                                           if any(not c["type"] for c in v["columns"])},
                  withoutCrossTableFields=sorted(set(schemas) - targets.keys()), nodes=log)
    graph = dict(generatedAt=dt.datetime.now(dt.timezone.utc).isoformat(), bizDate=data["bizDate"],
                 scope="营销及订单域可见目录、生产节点和直接关联表，旧仓未确认全量",
                 source="MaxCompute 元数据分区及逐表 DDL、Hologres 系统目录、DataWorks 生产 SQL",
                 stats=stats, domains=domains, tables=tables, tableEdges=table_edges, fieldEdges=field_edges)
    return graph, report


def save(path, obj, compressed=False):
    raw = json.dumps(obj, ensure_ascii=False, separators=(",", ":"), allow_nan=False).encode()
    if compressed:
        raw = gzip.compress(raw, mtime=0)
    # Never expose a half-written candidate to readers.
    tmp = path.with_suffix(path.suffix + ".next")
    with tmp.open("xb") as stream:
        stream.write(raw)
    tmp.replace(path)


def build(root, previous=None, audit=False):
    data = load_batches(root)
    cache_path = (previous or root) / "parsed.json.gz"
    prior = json.loads(gzip.decompress(cache_path.read_bytes())) if cache_path.is_file() else None
    cache, reused = compile_nodes(data, prior)
    graph, report = assemble(data, cache)
    if not graph["fieldEdges"] or not graph["tables"]:
        raise ValueError("empty lineage")
    save(root / "parsed.json.gz", cache, compressed=True)
    if not audit:
        if not data.get("sealed") or data["sealed"] != {"nodes": len(data["nodes"]), "schemas": len(data["schemas"])}:
            raise ValueError("collection incomplete, run --audit for a provisional report")
        save(root / "candidate.json", graph)
        save(root / "coverage.json", report)
        names = set(data["schemas"]) | set(data["expected"]) | set(data["failures"])
        seed = sorted(n for n in names if NAME.fullmatch(n))
        (root / "refresh-seed.txt").write_text("\n".join(seed) + "\n", encoding="utf-8")
    print(json.dumps(dict(stats=graph["stats"], domains=graph["domains"], reused=reused,
                          unresolved=len(report["missingReferences"]), audit=audit)))


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("root", type=Path)
    parser.add_argument("--previous", type=Path, help="Directory containing an earlier parsed.json.gz")
    parser.add_argument("--audit", action="store_true", help="Inspect a partial batch without replacing the candidate")
    args = parser.parse_args()
    build(args.root, args.previous, args.audit)
