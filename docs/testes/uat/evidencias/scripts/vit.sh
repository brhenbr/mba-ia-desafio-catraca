# usage: vit.sh <jar> <url> <nonce>: one storefront purchase, prints status and form-error text
code=$(curl -s -b "$1" -o "$1.out" -w '%{http_code}' -X POST "$2" -H "Origin: $WEB" --data-urlencode cardNumber=4000000000000001 --data-urlencode "nonce=$3")
msg=$(sed -n 's/.*data-testid="form-error"[^>]*>\([^<]*\)<.*/\1/p' "$1.out" | head -1 | tr ' ' '_')
echo "vitrine:$code:$msg"
