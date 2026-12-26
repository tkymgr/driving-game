"""Build a self-contained source ZIP without dependencies or original assets."""
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED

root = Path(__file__).resolve().parents[1]
output = root.parent / 'my-car-playground-source.zip'
excluded = {'node_modules', 'dist', '.git', '.openai', '.codex', 'source-assets', '__pycache__'}
files = [p for p in root.rglob('*') if p.is_file()
         and not any(part in excluded for part in p.relative_to(root).parts)
         and p.name != '.DS_Store' and not p.name.startswith('.env')
         and p.suffix not in {'.log', '.zip'}]
for path in files:
    if path.stat().st_size > 10_000_000:
        raise SystemExit(f'Unexpected large source file: {path.relative_to(root)}')
with ZipFile(output, 'w', ZIP_DEFLATED) as archive:
    for path in sorted(files):
        archive.write(path, Path('my-car-playground') / path.relative_to(root))
with ZipFile(output) as archive:
    assert archive.testzip() is None
    assert 'my-car-playground/public/models/family-van.glb' in archive.namelist()
print(f'{output}\n{len(files)} files, {output.stat().st_size:,} bytes')
