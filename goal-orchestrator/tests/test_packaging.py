from __future__ import annotations

import json
import sys
import tempfile
import types
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))

try:
    import yaml  # noqa: F401
except ModuleNotFoundError:
    # The file-name check needs no YAML; the smoke suite runs the full validator.
    sys.modules["yaml"] = types.ModuleType("yaml")

from validate_skills import validate_file_names  # noqa: E402


class PackagingTests(unittest.TestCase):
    def test_hooks_file_has_the_hooks_object_muse_requires(self) -> None:
        manifest = json.loads((ROOT / "hooks" / "hooks.json").read_text(encoding="utf-8"))
        self.assertEqual(manifest, {"hooks": {}, "modules": ["./register.tsx"]})

    def test_no_bundled_file_is_named_like_an_agent_instruction_file(self) -> None:
        self.assertEqual(validate_file_names(ROOT / "skills" / "goal-orchestrator"), [])
        for name in ("CLAUDE.md", "claude.md", "Agents.md", "GEMINI.MD"):
            with self.subTest(name=name), tempfile.TemporaryDirectory() as tmp:
                references = Path(tmp) / "references"
                references.mkdir()
                (references / "claude-code.md").touch()
                (references / name).touch()
                [error] = validate_file_names(Path(tmp))
                self.assertIn(name, error)


if __name__ == "__main__":
    unittest.main()
