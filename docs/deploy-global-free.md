# 外国人スタッフ版を、無料で公開する手順

2026年12月12日。外国人スタッフ版だけを、Firebase の無料のプラン（Spark）で公開する手順です。お金はかかりません。支払い方法の登録も要りません。
旅館向けアプリ、新人向けアプリとは別の、外国人スタッフ版だけのプロジェクトを作ります（無料の枠を分け合わないため）。
無料の形でできること、できないこと、何施設まで無料かは、docs/global-app.md の22章にあります。

## 1. 吉田さんが用意するもの

### 手順1 Firebase のプロジェクトを作る
1. https://console.firebase.google.com/ を開き、Googleのアカウントでログインする。
2. 「プロジェクトを作成」。名前は例えば `yado-global`。Googleアナリティクスはオフでよい。
3. 「プロジェクトID」を控える（例 `yado-global-1a2b3`）。
4. 料金プランは **Spark（無料）のまま** にする。アップグレードはしない。

### 手順2 データベースとログインを有効にする
1. 「Firestore Database」→「データベースを作成」。場所は **asia-northeast1（東京）**（あとから変えられません）。「本番環境モード」で作る。
2. 「Authentication」→「始める」→「Sign-in method」で「匿名」をオンにする。
3. Storage は使わない（無料のプランでは使えません）。

### 手順3 ウェブアプリの設定を写す
1. 「プロジェクトの設定」（歯車）→「マイアプリ」→「</>」（ウェブ）でアプリを足す。
2. `apiKey`、`authDomain`、`projectId`、`appId`、`storageBucket` を、`firebase/config.global.json` に入れる（形は `firebase/config.example.json` と同じ。`inns` は要りません）。このファイルは GitHub に入りません。

## 2. 公開する

### 手順4 公開の命令を動かす（Google Cloud Shell で）
```bash
cd my-business
bash scripts/deploy-global-free.sh yado-global-1a2b3
```
公開されるのは、読み書きの決まりとページだけです。終わると `https://<プロジェクトID>.web.app/global/` が出ます。

### 手順5 チームを作る
1. 「プロジェクトの設定」→「サービスアカウント」→「新しい秘密鍵を生成」で、鍵（JSON）をダウンロードする。**リポジトリの中には置かない。チャットにも貼らない。**
2. 次を動かす。宿の部署ごとに1つ作ります。
```bash
cd my-business/firebase/functions-global
npm ci
GOOGLE_APPLICATION_CREDENTIALS=$HOME/鍵.json node scripts/team-create.mjs "〇〇旅館 客室係"
```
   モニター（お試しの期限なし、ずっと無料。docs/global-app.md 26章の11）のチームは `--monitor` を足す。
   宿ごとの教材（宿パック、docs/global-app.md 27章の5）も入れるときは、JSONファイルを Cloud Shell にアップロードしてから `--pack ~/ファイル名.json` を足す。あとから入れかえる・外すのは `node scripts/team-pack.mjs <チームのID> <ファイル | --remove>`。ファイルは使い終わったら消す（リポジトリには入れない）。
3. 出てきた「担当者」のコードを、宿の担当者に渡す。ほかのコード（現場リーダー、日本人スタッフ、外国人スタッフ）は、担当者がアプリの「今日」の画面で見られます。作り直すこともできます。
4. 使い終わった鍵は消してよい（もう一度要るときは、また作れます）。

## 3. 気をつけること
1. 無料の枠をこえると、その日はアプリが読み書きできなくなります（お金はかかりません。次の日に戻ります）。目安は docs/global-app.md 22章の表。
2. 試験に出すのは、吉田さんの確認のあとです。結果を評価、雇用、契約の判断に使わない約束を、宿と本人の両方に先に出します。
