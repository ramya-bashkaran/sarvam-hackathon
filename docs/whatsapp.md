# BookieBee on WhatsApp

A reader links their WhatsApp number to their Readora account, then asks BookieBee about their book by text or voice note. Answers use the book they are reading, up to the furthest chapter they have reached, so there are no spoilers. A voice note gets a spoken reply as well as the text. A text message gets text only.

Twilio carries the messages. The code is in [`lib/whatsapp`](../lib/whatsapp), [`app/api/whatsapp`](../app/api/whatsapp) and [`components/account/WhatsAppLink.tsx`](../components/account/WhatsAppLink.tsx). Sarvam is called only from `lib/sarvam/`, on the server.

## Set up the Twilio sandbox

1. In the [Twilio console](https://console.twilio.com), go to **Messaging > Try it out > Send a WhatsApp message**. Note the sandbox number and the join phrase, such as `join bright-tiger`.
2. Under **Sandbox settings**, set **When a message comes in** to your public address plus `/api/whatsapp`, with method `HTTP POST`. For example `https://your-app.vercel.app/api/whatsapp`. Save.
3. Add these to Vercel, and to `.env.local` for local work. See `.env.example`.

| Name | Value |
|---|---|
| `TWILIO_ACCOUNT_SID` | From the Twilio console home page |
| `TWILIO_AUTH_TOKEN` | From the same page. Server only |
| `TWILIO_WHATSAPP_NUMBER` | The sandbox number, as `whatsapp:+14155238886` |
| `TWILIO_WEBHOOK_URL` | The exact address from step 2. Twilio signs each request with it, so a different spelling makes every message fail with 403 |
| `TWILIO_SANDBOX_JOIN` | Optional. The join phrase. The profile page shows it to readers |
| `SUPABASE_SERVICE_ROLE_KEY` | Already needed for "Delete account". The bot uses it to read and save as the linked reader |

4. Apply the migration `supabase/migrations/20261227142000_whatsapp.sql`.

For local work, expose `npm run dev` with a tunnel such as ngrok, and use its address in steps 2 and 3.

## How a reader gets started

1. On the profile page, under **BookieBee on WhatsApp**, press the button to get a code. It works once, for 10 minutes. Guests can't link a number.
2. In WhatsApp, send the join phrase to the sandbox number.
3. Send `link CODE`. BookieBee confirms.
4. Ask a question. Send `book` to see the library, then a number to switch book.

## Things to know

- **Sandbox opt-in lasts 3 days.** After that a reader sends the join phrase again.
- **24-hour window.** WhatsApp lets us reply only within 24 hours of the reader's last message.
- **Limits.** Each reader has a daily allowance for chat, for transcribing voice notes and for voice replies (`whatsapp_voice`: 10 a day, or 60 for everyone together). Voice notes over 30 seconds are refused.
- **Voice replies.** The newest one is kept for each reader in the private `whatsapp-voice` bucket, and the link Twilio gets lasts 10 minutes. They are removed when the account is deleted.
- **Search by meaning.** Over WhatsApp, passages are found by words only. Search by meaning needs the signed-in reader's id, which the bot doesn't have.
- **Tamil.** The replies in [`lib/whatsapp/messages.ts`](../lib/whatsapp/messages.ts) should be checked by a fluent speaker.

## Check it by hand

Link a number, send a text question, send a voice note, send `book` and a number, and send a question about a later chapter to see the spoiler limit. Unlinking is on the profile page.
