"""Compiles all Blood examples in README.md and gpu-scene.md: python3 docs/check-examples.py"""
import os
import pathlib
import re
import subprocess
import tempfile

root = pathlib.Path(__file__).resolve().parent.parent
code = []
for name in ("README.md", "docs/gpu-scene.md"):
    for block in re.findall(r"```rust\n(.*?)```", (root / name).read_text(), re.S):
        if "fn " not in block:
            if block.startswith("grants"):
                continue
            block = "fn example_%d(json: [u8]) fails { gltf_load.Error } {\n%s}\n" % (len(code), block)
        code.append(block.replace("namespace app\n", ""))
deps = ["gltf", "gltf_compress", "gltf_validate", "gltf_load", "blood_ktx2", "blood_icc", "blood_avif", "blood_gain_map"]
with tempfile.TemporaryDirectory() as folder:
    top = pathlib.Path(folder)
    for entry in root.iterdir():
        if entry.is_dir() and not entry.name.startswith(".") and entry.name != "wasm":
            subprocess.run(["cp", "-R", entry, top / entry.name], check=True)
    workspace = (root / "workspace.blood").read_text()
    (top / "workspace.blood").write_text(workspace.replace("members: [", 'members: ["app", ', 1))
    (top / "app").mkdir()
    (top / "app/package.blood").write_text('Package {\n    name: "app"\n    entry: "app.main"\n    deps: [%s]\n}\n' % ", ".join('Dep { name: "%s", caps: [.Scheduler] }' % d for d in deps))
    (top / "app/main.blood").write_text("namespace app\n\n" + "\n".join(code))
    blood = os.environ.get("BLOOD", os.path.expanduser("~/.blood/bin/blood"))
    raise SystemExit(subprocess.run([blood, "check", "app"], cwd=top).returncode)
