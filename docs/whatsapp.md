# BookieBee on WhatsApp

A reader links their WhatsApp number to their Readora library, then asks BookieBee about their book by text or voice note. Answers use the book they are reading, up to the furthest chapter they have reached, so there are no spoilers.

Twilio carries the messages. The code is in [`lib/whatsapp`](../lib/whatsapp), [`app/api/whatsapp`](../app/api/whatsapp) and [`components/account/WhatsAppLink.tsx`](../components/account/WhatsAppLink.tsx). Sarvam is called only from `lib/sarvam/`, on the server.

## What a reader can send

| Message | What happens |
|---|---|
| A question, in Tamil or English | BookieBee answers from the book, in the same language |
| A voice note, up to 30 seconds | Sarvam hears it in the reader's profile language. The answer comes as text, then as sound |
| `book` or `புத்தகம்` | A list of their books. A number switches to that book |
| `help`, `hi` or `உதவி` | What BookieBee can do |
| `link CODE` | Links the number. Codes come from Profile, work once and last 10 minutes |
| `answer` or `பதில்` | Brings an answer that took too long. Needed only when `TWILIO_REPLY` is `webhook` |

Guests can link too. A fresh code moves a number from an older library to the new one.

## Set it up

1. Apply the WhatsApp migration in `supabase/migrations/` **before** deploying the code.
2. In the Twilio console, open **Try out WhatsApp**. Note the number and the join words, such as `join twilio-trial`, and send those words from your phone.
3. Add these to Vercel, and to `.env.local` for local work. Then redeploy.

| Name | Value |
|---|---|
| `TWILIO_ACCOUNT_SID` | From the Twilio console home page |
| `TWILIO_AUTH_TOKEN` | From the same page. Server only. Mark it Sensitive |
| `TWILIO_WHATSAPP_NUMBER` | The number from step 2, as `whatsapp:+14155238886` |
| `TWILIO_WEBHOOK_URL` | Your public address plus `/api/whatsapp`, such as `https://your-app.vercel.app/api/whatsapp` |
| `TWILIO_SANDBOX_JOIN` | The join words. While it is set, Profile says that this is a test for numbers the team has added |
| `TWILIO_REPLY` | Leave it out at first. See below |
| `SUPABASE_SERVICE_ROLE_KEY` | Already needed for "Delete account". The bot uses it to read and save as the linked reader |

4. In Twilio, choose **Inbound**, then **Custom** in **Auto-Reply settings**, and enter exactly the same address as `TWILIO_WEBHOOK_URL`. Twilio signs each request with it, so a different spelling makes every message fail with 403.
5. In Readora, open Settings, choose **WhatsApp**, tap **Link WhatsApp**, and send the code.

## Two ways to reply

| `TWILIO_REPLY` | How the reply travels |
|---|---|
| Left out | We answer Twilio at once and send the reply as its own message. Voice notes also get a spoken reply |
| `webhook` | The reply goes back inside Twilio's own request, which allows 15 seconds. A slower answer waits until the reader sends `answer`. Text only |

**A Twilio trial refuses our messages.** We saw this on Dec 28, 2026: every reply failed with error 21654, "ContentSid Required", because a trial sends only Twilio's own templates. With `webhook`, our answer went out and no reply arrived. Twilio's trial page says that it doesn't accept TwiML, which is what `webhook` sends. So the account has to be upgraded. After that, leave `TWILIO_REPLY` out, and use the number and join words of Twilio's **WhatsApp Sandbox**, which anyone can join by sending the words.

## Things to know

- **A trial is small.** It reaches only numbers verified in the Twilio account, up to five, and includes about 100 WhatsApp messages. A voice note uses two for its reply.
- **24 hours.** WhatsApp lets us reply only within 24 hours of the reader's last message. BookieBee never writes first.
- **Limits.** Questions and voice notes use the same daily limits as the app (`chat` and `speech`). Spoken replies have their own, `whatsapp_voice`.
- **Sound.** The newest spoken reply is kept for each reader in the private `whatsapp-voice` bucket. The link Twilio gets lasts 10 minutes. Deleting the account removes it.
- **Privacy.** The bot has no signed-in reader, so it uses the server key, which passes every privacy rule. Every lookup starts from the linked reader's own library. Keep it that way when you change `lib/whatsapp/handle.ts`.
- **Search.** Passages are found by words only. Search by meaning needs a signed-in reader.
- **Tamil.** A fluent speaker should check the replies in [`lib/whatsapp/messages.ts`](../lib/whatsapp/messages.ts).

## When nothing comes back

| In the Vercel log | What to do |
|---|---|
| Nothing at all | Twilio isn't calling us. Check the address in Auto-Reply settings |
| "A WhatsApp request was refused" | Check `TWILIO_AUTH_TOKEN` and `TWILIO_WEBHOOK_URL` |
| "SUPABASE_SERVICE_ROLE_KEY is not set" | Add it in Vercel and redeploy |
| "Twilio 21654" | The account is on a trial. See "Two ways to reply" |
| Nothing wrong, and `TWILIO_REPLY` is `webhook` | Look in Twilio's own error log. Error 12300 means that it refused our reply |
| "The voice note could not be downloaded" | The reason is in brackets. For status 401 or 403, check `TWILIO_ACCOUNT_SID` and `TWILIO_AUTH_TOKEN` |
| "Twilio 21608" | Verify the phone number in Twilio, or upgrade |
