#!/bin/zsh
# README のデモ GIF を、Ghostty（数式とグラフを画像で描ける端末）で撮る。
#   docs/demo/record.sh <名前> <台本.json> <教材の id>   → docs/assets/<名前>.gif
# 要るもの：macOS、Ghostty、ffmpeg、swiftc、画面収録の許可（この端末アプリに）、tmath（数式の画像）
set -euo pipefail
cd "${0:A:h}"
name=$1 plan=$2 lesson=$3
work=$(mktemp -d)
swiftc -O window.swift -o "${work}/window" 2>/dev/null
dur=$(python3 -c "import json,sys;print(int(json.load(open(sys.argv[1]))['end']) + 1)" "$plan")
# 起動（数式の画像の準備）を待つ部分は切る：台本の start 秒から
skip=$(python3 -c "import json,sys;print(json.load(open(sys.argv[1])).get('start', 6))" "$plan")
title="lpl-demo-${name}"
pkill -f "ghostty --title=${title}" || true
# Ghostty に open で渡すと -e のあとの引数が落ちるので、起動用のスクリプトを一つ作って渡す
cat > "${work}/run.sh" <<RUN
#!/bin/zsh
clear
export PATH="$PATH" LPL_LANG=en LPL_PRIVATE=0 LPL_LEAN_SERVER=0 LPL_MOUSE=0 LPL_DATA_DIR=/tmp/lpl-demo
exec "$(command -v python3)" "${PWD}/driver.py" "${PWD}/${plan}" "$(command -v plens)" "${lesson}"
RUN
chmod +x "${work}/run.sh"
open -na /Applications/Ghostty.app --args --title="${title}" --window-width=150 --window-height=44 --font-size=13 \
  --confirm-close-surface=false --quit-after-last-window-closed=true --wait-after-command=false \
  --window-save-state=never -e "${work}/run.sh"
wid=""
for i in {1..40}; do wid=$("${work}/window" "${title}" 2>/dev/null) && break; sleep 0.25; done
[[ -n "$wid" ]] || { echo "Ghostty の窓（${title}）が見つかりません" >&2; exit 1; }
# その窓だけを撮り続ける（画面の範囲を撮ると、上に重なったほかの窓まで映る）
python3 frames.py "$wid" "$dur" "${work}/frames" "$skip"
# 撮り終えたら、このデモの Ghostty を閉じる（残ると、次に同じ題名の古い窓を拾ってしまう）
pkill -f "ghostty --title=${title}" || true
# 撮った時刻どおりの長さで並べ、パレットを作ってから幅 1280 の GIF に
# 同じコマは間引き（mpdecimate）、コマごとの長さのまま書く（そうしないと GIF が数十 MB になる）
ffmpeg -loglevel error -y -f concat -safe 0 -i "${work}/frames/list.txt" -vf "scale=1280:-1:flags=lanczos,mpdecimate,palettegen=stats_mode=diff" "${work}/pal.png"
ffmpeg -loglevel error -y -f concat -safe 0 -i "${work}/frames/list.txt" -i "${work}/pal.png" -lavfi "scale=1280:-1:flags=lanczos,mpdecimate[x];[x][1:v]paletteuse=dither=bayer:bayer_scale=4:diff_mode=rectangle" -fps_mode vfr "../assets/${name}.gif"
rm -rf "${work}"
echo "../assets/${name}.gif"
