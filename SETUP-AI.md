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
Admin > Settings > "AI result pages (Gemini)": paste your Gemini API key (Google AI Studio), Save, then tap "Test Gemini".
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
