"""Run with python -B scripts/test_lineage.py and sqlglot installed."""
import unittest
from unittest.mock import patch
from lineage_build import Resolver, compile_nodes, check_schemas


def schema(*names):
    return {"kind": "table", "columns": [dict(name=n, type="STRING", partition=n in ("dt", "ht")) for n in names]}


def node(sql):
    return {"sql": sql, "kind": "ODPS SQL", "project": "giikin", "hash": "a" * 64}


class LineageTests(unittest.TestCase):
    def setUp(self):
        self.tables = {"giikin.a": schema("a", "b"), "giikin.b": schema("a", "c"),
                       "giikin.dst": schema("x", "y", "dt")}

    def run_sql(self, sql):
        result = Resolver(node(sql), self.tables).run()
        return {(x, c, y, k) for x, c, y, k, _ in result["fields"]}, result

    def test_union_cte_and_static_partition(self):
        fields, r = self.run_sql("WITH t AS (SELECT a,b FROM a) INSERT OVERWRITE TABLE dst PARTITION(dt=1) "
                                 "SELECT * FROM t UNION ALL SELECT c,a FROM b")
        self.assertEqual(r["issues"], {})
        self.assertEqual(fields, {("giikin.a", "a", "giikin.dst", "x"), ("giikin.b", "c", "giikin.dst", "x"),
                                  ("giikin.a", "b", "giikin.dst", "y"), ("giikin.b", "a", "giikin.dst", "y")})

    def test_dynamic_partition_and_semi(self):
        fields, r = self.run_sql("CREATE TABLE tmp_x LIFECYCLE 1 AS SELECT * FROM a LEFT SEMI JOIN b ON a.a=b.a; "
                                 "INSERT OVERWRITE TABLE dst PARTITION(dt) SELECT t.*,t.b FROM tmp_x t")
        self.assertIn(("giikin.a", "b", "giikin.dst", "dt"), fields)
        self.assertIn(("giikin.b", "giikin.dst"), r["tables"])
        self.assertFalse(any(f[0] == "giikin.b" for f in fields))

    def test_ambiguity_does_not_guess(self):
        fields, r = self.run_sql("INSERT INTO dst (x,y) SELECT a,t.b FROM a t JOIN b u ON t.a=u.a")
        self.assertEqual(fields, {("giikin.a", "b", "giikin.dst", "y")})
        self.assertTrue(r["issues"]["unresolved-column"])

    def test_bad_arity_keeps_only_table(self):
        fields, r = self.run_sql("INSERT OVERWRITE TABLE dst PARTITION(dt=1) SELECT a FROM a")
        self.assertFalse(fields)
        self.assertTrue(r["tables"] and r["issues"]["target-arity"])

    def test_explode(self):
        fields, _ = self.run_sql("INSERT INTO dst(x) SELECT v.item FROM a t LATERAL VIEW OUTER EXPLODE(t.b)v AS item "
                                 "LEFT JOIN b z ON t.a=z.a UNION ALL SELECT c FROM b")
        self.assertEqual({f[1] for f in fields}, {"b", "c"})

    def test_no_missing_or_duplicate_columns(self):
        for bad in (schema(), schema("a", "a")):
            with self.assertRaises(ValueError):
                check_schemas({"giikin.a": bad})

    def test_incremental_invalidation(self):
        data = {"schemas": self.tables, "nodes": {"1": node("INSERT INTO dst(x) SELECT a FROM a"),
                                                 "2": node("INSERT INTO dst(x) SELECT c FROM unknown")}}
        initial, _ = compile_nodes(data)
        self.assertEqual(compile_nodes(data, initial)[1], 2)
        self.tables["giikin.a"] = schema("a", "d")
        self.assertEqual(compile_nodes(data, initial)[1], 1)
        self.tables["giikin.unknown"] = schema("c")
        self.assertEqual(compile_nodes(data, initial)[1], 0)
        data["nodes"].pop("2")
        data["nodes"]["1"]["hash"] = "b" * 64
        updated, reused = compile_nodes(data, initial)
        self.assertEqual((list(updated["nodes"]), reused), (["1"], 0))


    def test_odps_script_control_fragments_are_not_sql_errors(self):
        sql = ("FUNCTION get_order_attribute; IF condition; END ELSE; WHILE condition; FOR item; "
               "DECLARE value; SET value=1; INSERT INTO dst(x) SELECT a FROM a")
        result = Resolver({**node(sql), "kind": "ODPS Script"}, self.tables).run()
        self.assertIsNone(result["issues"].get("parse-error"))
        self.assertEqual(result["issues"].get("script-control"), 7)
        self.assertIn(("giikin.a", "a", "giikin.dst", "x", "a"), result["fields"])

    def test_odps_additional_control_keywords_keep_dml_lineage(self):
        sql = ("ELSEIF condition; ELSIF condition; DO; THEN; LOOP; RETURN value; "
               "INSERT INTO dst(x) SELECT a FROM a")
        result = Resolver({**node(sql), "kind": "ODPS Script"}, self.tables).run()
        self.assertIsNone(result["issues"].get("parse-error"))
        self.assertEqual(result["issues"].get("script-control"), 6)
        self.assertIn(("giikin.a", "a", "giikin.dst", "x", "a"), result["fields"])

    def test_odps_control_prefix_with_dml_reaches_sql_parser(self):
        sql = "IF condition INSERT INTO dst(x) SELECT a FROM a"
        with patch("lineage_build.sg.parse_one", side_effect=ValueError("test parse")) as parse:
            result = Resolver({**node(sql), "kind": "ODPS Script"}, self.tables).run()
        parse.assert_called_once()
        self.assertFalse(result["issues"].get("script-control"))
        self.assertEqual(result["issues"].get("parse-error"), 1)

if __name__ == "__main__":
    unittest.main()
