"""Build the portrait artwork with Patternflow's module SDK. Does not install anything."""
from pathlib import Path
import argparse
import os
import shutil
import subprocess
import sys
import tempfile

parser = argparse.ArgumentParser()
parser.add_argument('sdk', type=Path, help='Patternflow source root')
parser.add_argument('out', type=Path, help='Output directory for the JSON and PFM')
args = parser.parse_args()
builder = args.sdk.resolve() / 'firmware' / 'toolchain' / 'build_module.py'
if not builder.is_file():
    parser.error('Expected firmware/toolchain/build_module.py under the SDK root')
source = Path(__file__).resolve().parent
out = args.out.resolve()
out.mkdir(parents=True, exist_ok=True)
with tempfile.TemporaryDirectory(dir=out) as work:
    module = Path(work) / 'neon_shift'
    module.mkdir()
    for name in ['pattern.cpp', 'module.json']:
        shutil.copyfile(source / name, module / name)
    env = dict(os.environ, PYTHONDONTWRITEBYTECODE='1', PF_TARGET_ABI='2', TEMP=work, TMP=work)
    xtensa = Path.home() / '.platformio/packages/toolchain-xtensa-esp32s3/bin'
    if xtensa.is_dir():
        env.setdefault('PF_XTENSA_BIN', str(xtensa))
    subprocess.run([sys.executable, '-X', 'utf8', builder, '--opt', 's', '--out', out, module],
                   cwd=work, env=env, check=True)
