-- Past Betrayal & Relationship Trust Assessment: 6 scored questions. (The optional text box is added in admin: see SETUP-AI.md.)
-- Run ONCE:  npx wrangler d1 execute quiz-funnel --remote --file=seed-betrayal-quiz.sql

-- If you ran an older version of this file, keep its leads and move it out of the way first (no data is deleted):
UPDATE quizzes SET slug = 'betrayal-trust-check-old-' || id, status = 'draft' WHERE slug = 'betrayal-trust-check';

INSERT INTO quizzes (uuid, title, subtitle, description, instructions, brand_name, primary_cta, result_cta, whatsapp_cta, status, slug)
VALUES (
  lower(hex(randomblob(4))) || '-' || lower(hex(randomblob(2))) || '-4' || substr(lower(hex(randomblob(2))),2) || '-' || substr('89ab',abs(random()) % 4 + 1,1) || substr(lower(hex(randomblob(2))),2) || '-' || lower(hex(randomblob(6))),
  'How Is Past Betrayal Affecting Your Ability to Trust?',
  'A 1-minute trust check for women',
  'Have you ever wondered whether your past experiences are affecting the way you see your current relationship? Perhaps you have been betrayed before. Perhaps certain things your partner does bring back uncomfortable memories. Or perhaps something is happening in your relationship now that makes trusting difficult.',
  'Answer these 6 questions honestly. There are no right or wrong answers. Your responses will help you understand which trust-related experiences may be affecting you most.',
  'Rest & Assured',
  'Start the trust check ->',
  'Show me my result ->',
  'Send my result to WhatsApp ->',
  'published',
  'betrayal-trust-check'
);

-- Q1
INSERT INTO questions (quiz_id, type, question_text, is_required, is_active, "order")
VALUES ((SELECT id FROM quizzes WHERE slug='betrayal-trust-check'), 'single_choice', 'Has anything changed in your relationship that''s making you overthink?', 1, 1, 1);
INSERT INTO answer_options (question_id, option_text, score_value, category_weights, "order") VALUES
((SELECT MAX(id) FROM questions), 'Yes', 0, '{"present_concern":2}', 1),
((SELECT MAX(id) FROM questions), 'I don''t even know', 0, '{"constant_watchfulness":1}', 2),
((SELECT MAX(id) FROM questions), 'No', 0, '{}', 3);

-- Q2
INSERT INTO questions (quiz_id, type, question_text, is_required, is_active, "order")
VALUES ((SELECT id FROM quizzes WHERE slug='betrayal-trust-check'), 'single_choice', 'What is it that''s keeping you anxious and overthinking?', 1, 1, 2);
INSERT INTO answer_options (question_id, option_text, score_value, category_weights, "order") VALUES
((SELECT MAX(id) FROM questions), 'He''s been distant', 0, '{"present_concern":1,"constant_watchfulness":1}', 1),
((SELECT MAX(id) FROM questions), 'He''s been behaving different', 0, '{"present_concern":2,"constant_watchfulness":1}', 2),
((SELECT MAX(id) FROM questions), 'I don''t quite know', 0, '{"fear_repeating":2}', 3),
((SELECT MAX(id) FROM questions), 'He''s been lying / hiding things', 0, '{"present_concern":4,"concern_flag":1}', 4);

-- Q3
INSERT INTO questions (quiz_id, type, question_text, is_required, is_active, "order")
VALUES ((SELECT id FROM quizzes WHERE slug='betrayal-trust-check'), 'single_choice', 'What do you usually do in response to this anxiety?', 1, 1, 3);
INSERT INTO answer_options (question_id, option_text, score_value, category_weights, "order") VALUES
((SELECT MAX(id) FROM questions), 'I try to talk to him calmly, but it comes out as overthinking', 0, '{"constant_watchfulness":2,"reassurance_struggle":1}', 1),
((SELECT MAX(id) FROM questions), 'I start accusing him', 0, '{"unhealed_betrayal":2,"fear_repeating":1}', 2),
((SELECT MAX(id) FROM questions), 'I keep asking questions, trying to confirm if what I''m feeling is true', 0, '{"reassurance_struggle":3}', 3),
((SELECT MAX(id) FROM questions), 'I start avoiding him, until he responds', 0, '{"fear_repeating":2,"constant_watchfulness":1}', 4);

-- Q4
INSERT INTO questions (quiz_id, type, question_text, is_required, is_active, "order")
VALUES ((SELECT id FROM quizzes WHERE slug='betrayal-trust-check'), 'single_choice', 'Have you been betrayed or lied to before — by him, or by someone before him?', 1, 1, 4);
INSERT INTO answer_options (question_id, option_text, score_value, category_weights, "order") VALUES
((SELECT MAX(id) FROM questions), 'Yes, by him before', 0, '{"unhealed_betrayal":3,"present_concern":1}', 1),
((SELECT MAX(id) FROM questions), 'Yes, by someone before him', 0, '{"unhealed_betrayal":3}', 2),
((SELECT MAX(id) FROM questions), 'Yes, by both', 0, '{"unhealed_betrayal":3,"fear_repeating":1}', 3),
((SELECT MAX(id) FROM questions), 'No, but I''m still scared it will happen', 0, '{"fear_repeating":3}', 4);

-- Q5
INSERT INTO questions (quiz_id, type, question_text, is_required, is_active, "order")
VALUES ((SELECT id FROM quizzes WHERE slug='betrayal-trust-check'), 'single_choice', 'When he reassures you or explains himself, what happens?', 1, 1, 5);
INSERT INTO answer_options (question_id, option_text, score_value, category_weights, "order") VALUES
((SELECT MAX(id) FROM questions), 'I feel better, but it doesn''t last', 0, '{"reassurance_struggle":3}', 1),
((SELECT MAX(id) FROM questions), 'I feel better for a while, then I start overthinking again', 0, '{"reassurance_struggle":3}', 2),
((SELECT MAX(id) FROM questions), 'I don''t believe him, even when I want to', 0, '{"reassurance_struggle":2,"present_concern":1}', 3),
((SELECT MAX(id) FROM questions), 'I feel worse, because I feel like I''m being too much', 0, '{"reassurance_struggle":2,"unhealed_betrayal":1}', 4);

-- Q6
INSERT INTO questions (quiz_id, type, question_text, is_required, is_active, "order")
VALUES ((SELECT id FROM quizzes WHERE slug='betrayal-trust-check'), 'single_choice', 'What''s the biggest thing you wish you could change about how you experience relationships?', 1, 1, 6);
INSERT INTO answer_options (question_id, option_text, score_value, category_weights, "order") VALUES
((SELECT MAX(id) FROM questions), 'I want to stop expecting betrayal', 0, '{"fear_repeating":3}', 1),
((SELECT MAX(id) FROM questions), 'I want to trust without constantly needing reassurance', 0, '{"reassurance_struggle":3}', 2),
((SELECT MAX(id) FROM questions), 'I want to stop letting past experiences affect my present relationship', 0, '{"unhealed_betrayal":3}', 3),
((SELECT MAX(id) FROM questions), 'I want to recognise genuine red flags without second-guessing myself', 0, '{"present_concern":3,"constant_watchfulness":1}', 4);

