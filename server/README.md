# Filosfera AI serveri

Saytdagi AI yordamchini Claude API'ga ulaydigan Cloudflare Worker. API kalit faqat Cloudflare'da Secret bo'lib turadi; uni saytga yoki repoga yozmang.

## Ishga tushirish

1. Claude Console (platform.claude.com): hisobni to'ldiring, oylik sarf chegarasini qo'ying, API kalit yarating.
2. Cloudflare: Workers bo'limida shu GitHub reposini import qiling. Root directory: `server`, deploy buyrug'i: `npx wrangler deploy`.
3. Worker sozlamalarida `ANTHROPIC_API_KEY` nomli **Secret** qo'shing.
4. Worker manzilini `index.html` dagi `AI_SERVER` ga yozing.

Tekshirish: Worker manzilini brauzerda oching, `{"holat":"tayyor"}` chiqishi kerak.

## Sozlamalar (`wrangler.jsonc`)

- `KUNLIK_JAMI`: butun sayt uchun kunlik savollar soni
- `KUNLIK_KISHI`: bitta IP manzil uchun kunlik savollar soni
- `MODEL`: Claude modeli
- `RUXSAT_MANZIL`: savol yuborishi mumkin bo'lgan sayt
