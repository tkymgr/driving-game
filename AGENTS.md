# ドライブひろば

このディレクトリーは独立したTypeScript + Vite + PlayCanvas + Ammoのドライブゲームです。このプロジェクトの外にあるコードは変更しないでください。

- 子どもが直感的に運転でき、衝突・箱崩し・ジャンプを楽しむことが中心です。
- 自車は `public/models/family-van.glb` を使い、形や塗装を維持します。
- 約150MBの元モデルはソース配布に含めません。
- 公開文書やコミットには実在の個人と車両・地域を結び付ける情報、個人の属性、端末固有の情報を記載しません。
- 運転はAmmoのbtRaycastVehicle、衝突はrigidbodyを使います。運転中に座標を直接書き換える実装へ置き換えないでください。復帰・初期化時のteleportは意図した動作です。
- タッチは複数の指でアクセル・ハンドルを同時操作できるよう維持し、blur・visibilitychange・pause時に入力を解除します。
- UI・入力・音・物理を分離し、依存はロックファイルに固定します。
- `npm run check` を実行し、変更に応じてChromeで実際の運転を確認してください。未検証のジャンプ・音・実機動作を成功扱いしないでください。
- 実際の検証結果は `docs/CODEX_HANDOFF.md` に記録します。
- ZIPからnode_modules、dist、.git、.openai、認証情報、大容量の元GLBを除きます。

## development-flow の実行

このプロジェクトで flow を使うときは、必ずリポジトリのルートで、すべてのコマンドの先頭に `direnv exec .` を付けます。開始・再開・状態確認・バックグラウンド起動・公開など、すべての工程が対象です。direnv が自動で読み込まれる環境でも省略しません。

```sh
direnv exec . python3 "${CODEX_HOME:-$HOME/.codex}/skills/development-flow/scripts/flow.py" list
```
