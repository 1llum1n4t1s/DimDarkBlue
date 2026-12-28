---
name: run-dimdarkblue
description: Dim Dark Blue（Chrome ブラウザテーマ）の起動・実行・ビルド（梱包）・テスト・スクリーンショット・動作確認を行う。テーマを読み込んで枠やツールバーの色を確かめたい、画面を撮りたいときに使う。
---

# Dim Dark Blue の起動と動作確認

画像なしの colors テーマで、依存もビルド工程も無い。`.claude/skills/run-dimdarkblue/driver.mjs` が Chrome for Testing へ読み込み、窓だけを撮る（Windows・Bun 専用）。専用の Windows デスクトップ（`run-skills`）で動くので使用中の画面には出ない。コマンドはリポジトリ直下で実行する。

## 準備

このリポジトリに puppeteer は無い。puppeteer を導入済みの別のフォルダー（`node_modules/puppeteer` がある場所）を環境変数 `PUPPETEER_FROM` に指定する。Chrome for Testing はキャッシュ済みのものを使う。

## 実行（エージェント用）

```bash
bun --no-env-file .claude/skills/run-dimdarkblue/driver.mjs
```

- 読み込み前後の窓を撮り、上端 120px に `manifest.json` の枠色とツールバー色が現れることを画素で確かめる。
- 成功すると `OK`、終了コード 0。`%TEMP%\run-dimdarkblue\` の `before.png` と `after.png` を開いて確かめる。
- 窓は前面化しないので、枠は `frame_inactive` の色になることがある。前面の `frame` 色や新しいタブの色は、この driver では確かめられない。
- ヘッドレスではテーマの UI が描かれないため、画面ありの Chrome を専用デスクトップで起動する。

ストア掲載画像の撮り直しは `scripts/screenshots.ts`。追跡対象の `store/images/` を書き換え、窓の前面化とキー送出をするので、動作確認には使わない。

## テストと梱包

```bash
bun --no-env-file scripts/check.ts
bun --no-env-file scripts/pack.ts
```

`pack.ts` はルートに `DimDarkBlue.zip`（Git 管理外）を作り直す。
