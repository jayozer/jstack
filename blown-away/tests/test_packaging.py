from __future__ import annotations

import json
import sys
import tempfile
import types
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
REPO = ROOT.parent
sys.path.insert(0, str(ROOT / "scripts"))

try:
    import yaml  # noqa: F401
except ModuleNotFoundError:
    # The file-name check needs no YAML; the smoke suite runs the full validator.
    sys.modules["yaml"] = types.ModuleType("yaml")

from validate_skills import validate_file_names  # noqa: E402


class PackagingTests(unittest.TestCase):
    def test_plugin_manifest_matches_the_plugin_folder(self) -> None:
        manifest = json.loads((ROOT / ".claude-plugin" / "plugin.json").read_text(encoding="utf-8"))
        self.assertEqual(manifest["name"], "blown-away")
        self.assertEqual(manifest["license"], "MIT")
        self.assertTrue((ROOT / "skills" / "blown-away" / "SKILL.md").is_file())
        self.assertTrue((ROOT / "skills" / "blown-away" / "agents" / "openai.yaml").is_file())

    def test_marketplace_lists_blown_away_next_to_goal_orchestrator(self) -> None:
        marketplace = json.loads((REPO / ".claude-plugin" / "marketplace.json").read_text(encoding="utf-8"))
        names = [plugin["name"] for plugin in marketplace["plugins"]]
        self.assertEqual(names[:2], ["goal-orchestrator", "blown-away"])
        entry = next(plugin for plugin in marketplace["plugins"] if plugin["name"] == "blown-away")
        self.assertEqual(entry["source"], "./blown-away")

    def test_no_bundled_file_is_named_like_an_agent_instruction_file(self) -> None:
        self.assertEqual(validate_file_names(ROOT / "skills" / "blown-away"), [])
        for name in ("CLAUDE.md", "claude.md", "Agents.md", "GEMINI.MD"):
            with self.subTest(name=name), tempfile.TemporaryDirectory() as tmp:
                skill = Path(tmp) / "blown-away"
                skill.mkdir()
                (skill / "SKILL.md").touch()
                (skill / name).touch()
                [error] = validate_file_names(skill)
                self.assertIn(name, error)


if __name__ == "__main__":
    unittest.main()
