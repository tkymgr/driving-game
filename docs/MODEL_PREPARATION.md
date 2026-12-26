# 車のモデル

車両モデルをブラウザー向けに軽量化した手順です。

| 項目 | 元データ | 同梱データ |
| --- | --- | --- |
| サイズ | 149,847,828 bytes | 1,996,856 bytes |
| 三角形数 | 4,991,538 | 39,926 |
| ファイル | 同梱しない | public/models/family-van.glb |
| SHA-256 | b762f55d3895fda3123249f8ccba9a2f43940311effed6eccb1df61c8b089e16 | 95bda879164c8fc18f693c0fb67a412cfdb36bfe5cb777b3841639ca78897725 |

元は1ノード・1メッシュで、車体とタイヤが一体です。見た目のタイヤを独立して回転・操舵させる実装はありません。車両運動は別の衝突ボディと4輪のレイキャスト式サスペンションで計算します。

モデルの長手方向をZ、上をYとして、スケール4.8、車両ボディからの描画オフセットY=-1.08で配置しています。当たり判定は簡略化した箱です。変形・部品破損は未実装です。

## 軽量化の再現

通常の起動には再実行不要です。元モデルから再作成する場合だけ、glTF Transform CLI 4.2.1を使います。パスは自分の保管場所へ変更してください。中間ファイルは配布不要です。

```sh
npx --yes @gltf-transform/cli@4.2.1 weld "/path/to/input.glb" /tmp/van-weld.glb
npx --yes @gltf-transform/cli@4.2.1 simplify /tmp/van-weld.glb /tmp/van-simple.glb --ratio 0.008 --error 0.006
npx --yes @gltf-transform/cli@4.2.1 resize /tmp/van-simple.glb public/models/family-van.glb --width 1024 --height 1024
```

JPEG/PNGのテクスチャを同梱した通常のGLBです。DracoやKTX2など追加デコーダーを必要とする圧縮は使っていません。再生成時はツール依存の変更によりバイト列が一致しない場合があります。
