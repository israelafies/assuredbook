# New in this version: betrayal quiz + AI-written result pages

## 1. Deploy
Replace `src/index.js` and deploy (`npx wrangler deploy`). Do NOT run schema.sql on your live database.
The new `ai_pages` table is created automatically.

## 2. Add the new quiz (run once)
    npx wrangler d1 execute quiz-funnel --remote --file=seed-betrayal-quiz.sql
This creates a published quiz at `/q/betrayal-trust-check` with 10 questions.
Point your Facebook ad at that link. The old quiz is untouched.
(The same questions are in `betrayal-quiz-questions.json` for reading.)

## 3. Gemini
Admin > Settings > "AI result pages (Gemini)": paste your Gemini API key (Google AI Studio; new keys start with `AQ.`, older ones with `AIza`), Save, then tap "Test Gemini".
If Test Gemini says 401, create a key in Google Cloud Console (APIs & Services > Credentials), restrict it to the Gemini API, and paste that one instead.
Model defaults to `gemini-flash-latest`. Change it there if Google renames models.
Turn the AI off any time with the "AI result pages" switch. The written pages are then used.

## 4. Optional text box ("tell me what's happening")
Admin > the new quiz > Questions > Add question > type **Text**, not required, placed last.
Whatever she types is read by the AI. No text box = the AI uses her answers only.

## How the result is chosen
- 10 answers add points to 5 patterns (unhealed_betrayal, fear_repeating, constant_watchfulness, reassurance_struggle, present_concern).
- Each pattern is scored as a % of its own maximum, so patterns with fewer questions are not disadvantaged.
- Highest % = her pattern. A tie goes to present_concern first, then unhealed_betrayal, fear_repeating, constant_watchfulness, reassurance_struggle.
- A close runner-up is mentioned as a second theme. She is never shown a label.
- Q8 answers about lies / broken promises set `concern_flag`, which adds a clear line even when another pattern wins.

## What the AI can and cannot do
- It writes the whole page with the same shortcodes you use in the editor (it is told what each one means).
- It can only use the two proof screenshots. Audio, video, links and other images are stripped.
- If Gemini fails, is slow (28s limit), or writes banned wording (guarantee, refund, diagnosis words, "he is cheating", etc.), the written fallback page for her pattern is used. Edit those at Admin > Offer pages.
- If her typed words mention violence, threats, abuse or self-harm, she gets a support message and no sale. Gemini is not called.
- The page is written once per quiz attempt and saved, so reloads cost nothing.

---

## Things to know before you turn the AI on (added after research)

**1. Location error (the most likely problem).** Google refuses Gemini calls that come from some regions. Cloudflare Workers run in whichever data centre is near the visitor, so a call can occasionally be refused with `400 FAILED_PRECONDITION: User location is not supported`. Press **Test Gemini** in admin; if you see "location not supported", the quiz still works (visitors get your own result pages), but the AI is skipped. Fix: add this to `wrangler.jsonc` and redeploy, which pins the Worker near Google's servers:

```
"placement": { "region": "gcp:us-east4" }
```

If it still fails, leave the AI off. Nothing else breaks.

**2. Free keys use stories for training.** On Gemini's free tier Google may use prompts to improve its products. Women's typed stories are sensitive. Turn on billing for the key's project (it costs very little per page) before you switch the text box on.

**3. Rate limits.** Free keys allow only a handful of requests a minute. When the limit is hit, the visitor quietly gets your own result page. Billing removes this.

**4. Keys that start with `AQ.`** are accepted. The Worker sends them in the `x-goog-api-key` header. Google is retiring older `AIza` keys, so `AQ.` is fine.

**5. Model name.** The default is `gemini-flash-latest`, an alias that always points to Google's newest Flash. If Google retires a model, change the name in admin (AI settings). The Worker sets thinking to "low" so the page is not cut off, and retries without it if a model rejects that setting.

**6. Timing.** The visitor waits up to about 20 seconds for the AI page, then sees your own page if it is not ready.

## Copy to check on your landing page
The landing page says "FREE 1-MINUTE QUIZ" and "Takes 60 seconds". With 10 questions that is tight. Consider "Takes about 2 minutes" and a longer timer.

---

## The built-in writer (no AI service needed)

Your result page is now written by a small writer inside the Worker. It reads the 6 answers and builds the page from a bank of about 56 hand-written sentence templates with 83 word-swap groups, so two women with the same answers still get different wording (the wording is chosen from her attempt id, so her page never changes when she reloads). It costs nothing, never fails, and sends no one's story anywhere.

- It runs whenever the AI is switched off, has no key, or fails.
- If the AI is switched on and works, the AI page is used instead.
- The skeleton is your own page: voice note, images, "I was you" story, price and checkout. Only the middle changes per woman.
- If she mentioned danger or self-harm in the optional text box, she still gets the support page and no sale.
- If she says he has been lying or hiding things, the page never tells her it is only her anxiety.
- To add or change wording, edit `WRITER` near `compose_offer_page` in `src/index.js`. `{a|b|c}` means "pick one".
- Saving a page in the admin Offer editor for a pattern replaces the writer for that pattern. Leave those pages untouched if you want the writer.

Installing the 6-question quiz: **you do not need to do anything.** The first time the deployed site gets a visit, it installs the quiz by itself (once only). An older version of the quiz is moved to "draft" with its leads kept, and the new quiz takes the same link. If you already ran `seed-betrayal-quiz.sql` by hand, it notices and does nothing. After it has run, your edits in admin are never overwritten. `seed-betrayal-quiz.sql` is still included as a manual backup.


## Result responses (v9): Gemini writes the pages ahead of time

1. Write your questions in Admin > Quizzes (choice questions: single choice, yes/no, dropdown).
2. Save your Gemini key in Settings.
3. Open Admin > Responses, choose the quiz, press **Generate responses**. Each press writes a few pages (3 to 10). Tick "Keep going until finished" to loop.
4. When someone finishes the quiz, her page is looked up in the database. Gemini is not called.

Notes: one page is written per combination of answers. If her exact combination is not written yet, she gets the closest written page. If nothing is written, she sees only the picture and the payment button. Changing a question or its options makes old pages stale: use Start over, then generate again. The automatic sample quiz is no longer installed.
