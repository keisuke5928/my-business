#!/usr/bin/env bash
# 外国人スタッフ版だけを、無料のプラン（Spark）の Firebase プロジェクトに公開する。
# 使い方: bash scripts/deploy-global-free.sh <FirebaseのプロジェクトID>
# 先に docs/deploy-global-free.md の「1. 吉田さんが用意するもの」を済ませておく。
# 公開するのは、読み書きの決まり（Firestore）とページ（Hosting）だけ。サーバーの関数、Storage、AI のキーは使わない。
# apps/global/config/plan.json の server が false のときだけ動く。
set -euo pipefail

PROJECT="${1:-}"
if [ -z "$PROJECT" ]; then echo "使い方: bash scripts/deploy-global-free.sh <FirebaseのプロジェクトID>"; exit 1; fi
cd "$(dirname "$0")/.."
ROOT="$(pwd)"
FB=(npx --yes firebase-tools@15.36.0)

SERVER="$(python3 -c "import json;print(json.load(open('apps/global/config/plan.json'))['server'])")"
if [ "$SERVER" != "False" ]; then echo "apps/global/config/plan.json の server が false ではありません。無料の形でだけ使えます。"; exit 1; fi

CFG="firebase/config.global.json"
if [ ! -f "$CFG" ]; then echo "$CFG がありません。docs/deploy-global-free.md の手順3を見て作ってください。"; exit 1; fi
CFG_PROJECT="$(python3 -c "import json;print(json.load(open('$CFG'))['config'].get('projectId',''))")"
if [ "$CFG_PROJECT" != "$PROJECT" ]; then echo "$CFG の projectId（$CFG_PROJECT）と、指定したプロジェクトID（$PROJECT）が違います。"; exit 1; fi

if ! "${FB[@]}" projects:list >/dev/null 2>&1; then
  echo "Firebase にログインします。表示されるURLを開いて、Googleのアカウントでログインしてください。"
  "${FB[@]}" login --no-localhost
fi

# 公開する中身を、作業用のフォルダに集める（旅館向けアプリや新人向けアプリは入れない）
OUT="$(mktemp -d)"
mkdir -p "$OUT/public"
(cd apps/global && npm ci --no-audit --no-fund && GLOBAL_CONFIG="$ROOT/$CFG" npx vite build --outDir "$OUT/public/global" --emptyOutDir)
cp firebase/firestore.rules firebase/firestore.indexes.json "$OUT/"
printf '%s\n' '<!doctype html><meta charset="utf-8"><meta http-equiv="refresh" content="0;url=/global/"><a href="/global/">宿のはじめて帳 外国人スタッフ版</a>' > "$OUT/public/index.html"
cat > "$OUT/firebase.json" <<'JSON'
{
  "firestore": { "rules": "firestore.rules", "indexes": "firestore.indexes.json" },
  "hosting": {
    "public": "public",
    "ignore": ["**/.*"],
    "headers": [
      { "source": "**/*.html", "headers": [{ "key": "Cache-Control", "value": "no-cache" }] },
      { "source": "/global/assets/**", "headers": [{ "key": "Cache-Control", "value": "public, max-age=31536000, immutable" }] },
      { "source": "**", "headers": [{ "key": "X-Content-Type-Options", "value": "nosniff" }, { "key": "Referrer-Policy", "value": "no-referrer" }] }
    ]
  }
}
JSON
(cd "$OUT" && "${FB[@]}" deploy --project "$PROJECT" --only firestore,hosting --non-interactive)
rm -rf "$OUT"
echo
echo "公開しました。  外国人スタッフ版  https://$PROJECT.web.app/global/"
echo "チームは、firebase/functions-global/scripts/team-create.mjs で作ります（docs/deploy-global-free.md の手順5）。"
