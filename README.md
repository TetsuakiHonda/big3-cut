# BIG3 Cut

BIG3（スクワット・ベンチ・デッド）と減量を記録する、自分専用の iPhone PWA。データはすべて端末内（IndexedDB）。

## 開発

```powershell
npm install
npm run dev        # http://localhost:5181
npm test           # ドメインロジックの単体テスト
npm run build      # 型チェック + 本番ビルド（dist/）
npm run design     # デザインモック http://localhost:5180
```

## 公開（GitHub Pages）

1. `npm run deploy` — テスト・ビルドして `gh-pages` ブランチへ push（Pages は gh-pages ブランチから配信）
2. 公開先: https://tetsuakihonda.github.io/big3-cut/
3. iPhone の Safari で開き、共有 → 「ホーム画面に追加」

## 食品データ（日本食品標準成分表 八訂）

`public/foods.json` は現在、よく使う食品の暫定データです。正式データへの置き換え:

1. 文部科学省「日本食品標準成分表（八訂）増補2023年」本表の Excel を入手
2. Excel で本表シートを「CSV UTF-8」で保存
3. `node scripts/build-foods.mjs <保存したCSV>`

## 構成

- `src/domain/` 純関数（プログラム生成・RPE/e1RM・ウォームアップ・プレート・TDEE・栄養）＋テスト
- `src/db/` Dexie スキーマ、トレーニング/食事/バックアップ処理
- `src/features/` 画面（ホーム・開始・ワークアウト・トレーニング・食事・分析・設定）
- `design/` 承認済みデザインモックとトークン
