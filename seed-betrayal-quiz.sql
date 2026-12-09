-- Past Betrayal & Relationship Trust Assessment: 10 scored questions. (The optional text box is added in admin: see SETUP-AI.md.)
-- Run ONCE:  npx wrangler d1 execute quiz-funnel --remote --file=seed-betrayal-quiz.sql

INSERT INTO quizzes (uuid, title, subtitle, description, instructions, brand_name, primary_cta, result_cta, whatsapp_cta, status, slug)
VALUES (
  lower(hex(randomblob(4))) || '-' || lower(hex(randomblob(2))) || '-4' || substr(lower(hex(randomblob(2))),2) || '-' || substr('89ab',abs(random()) % 4 + 1,1) || substr(lower(hex(randomblob(2))),2) || '-' || lower(hex(randomblob(6))),
  'How Is Past Betrayal Affecting Your Ability to Trust?',
  'A 2-minute trust check for women',
  'Have you ever wondered whether your past experiences are affecting the way you see your current relationship? Perhaps you have been betrayed before. Perhaps certain things your partner does bring back uncomfortable memories. Or perhaps something is happening in your relationship now that makes trusting difficult.',
  'Answer these questions honestly. There are no right or wrong answers. Your responses will help you understand which trust-related experiences may be affecting you most.',
  'Rest & Assured',
  'Start the trust check ->',
  'Show me my result ->',
  'Send my result to WhatsApp ->',
  'published',
  'betrayal-trust-check'
);

-- Q1
INSERT INTO questions (quiz_id, type, question_text, is_required, is_active, "order")
VALUES ((SELECT id FROM quizzes WHERE slug='betrayal-trust-check'), 'single_choice', 'Have you ever experienced infidelity, dishonesty or betrayal in a romantic relationship?', 1, 1, 1);
INSERT INTO answer_options (question_id, option_text, score_value, category_weights, "order") VALUES
((SELECT MAX(id) FROM questions), 'Yes. Someone I trusted deeply betrayed me.', 0, '{"unhealed_betrayal":3}', 1),
((SELECT MAX(id) FROM questions), 'Yes. I experienced dishonesty or broken trust, even if it wasn''t infidelity.', 0, '{"unhealed_betrayal":2}', 2),
((SELECT MAX(id) FROM questions), 'I''ve been hurt in other ways that made trusting people difficult.', 0, '{"unhealed_betrayal":1}', 3),
((SELECT MAX(id) FROM questions), 'No. I don''t think I''ve experienced anything like this.', 0, '{}', 4);

-- Q2
INSERT INTO questions (quiz_id, type, question_text, is_required, is_active, "order")
VALUES ((SELECT id FROM quizzes WHERE slug='betrayal-trust-check'), 'single_choice', 'When you think about what happened in the past, how does it affect you today?', 1, 1, 2);
INSERT INTO answer_options (question_id, option_text, score_value, category_weights, "order") VALUES
((SELECT MAX(id) FROM questions), 'It still hurts, even though I rarely talk about it.', 0, '{"unhealed_betrayal":3}', 1),
((SELECT MAX(id) FROM questions), 'I sometimes feel afraid that another person will do the same thing.', 0, '{"unhealed_betrayal":2}', 2),
((SELECT MAX(id) FROM questions), 'I don''t think about it much until something happens in my current relationship.', 0, '{"unhealed_betrayal":1}', 3),
((SELECT MAX(id) FROM questions), 'I genuinely feel I''ve moved on from it.', 0, '{}', 4);

-- Q3
INSERT INTO questions (quiz_id, type, question_text, is_required, is_active, "order")
VALUES ((SELECT id FROM quizzes WHERE slug='betrayal-trust-check'), 'single_choice', 'When your current partner behaves differently or does something you don''t understand, what is your first reaction?', 1, 1, 3);
INSERT INTO answer_options (question_id, option_text, score_value, category_weights, "order") VALUES
((SELECT MAX(id) FROM questions), 'I immediately wonder whether he''s hiding something.', 0, '{"constant_watchfulness":2,"fear_repeating":1}', 1),
((SELECT MAX(id) FROM questions), 'I worry that I''m about to experience the same betrayal again.', 0, '{"fear_repeating":3}', 2),
((SELECT MAX(id) FROM questions), 'I start looking for other signs or changes in his behaviour.', 0, '{"constant_watchfulness":3}', 3),
((SELECT MAX(id) FROM questions), 'I consider what happened and try to understand the situation before concluding anything.', 0, '{}', 4);

-- Q4
INSERT INTO questions (quiz_id, type, question_text, is_required, is_active, "order")
VALUES ((SELECT id FROM quizzes WHERE slug='betrayal-trust-check'), 'single_choice', 'Which thought feels most familiar when you become uncertain about your partner?', 1, 1, 4);
INSERT INTO answer_options (question_id, option_text, score_value, category_weights, "order") VALUES
((SELECT MAX(id) FROM questions), '"What if he''s doing the same thing my ex did?"', 0, '{"fear_repeating":3,"unhealed_betrayal":1}', 1),
((SELECT MAX(id) FROM questions), '"What if I''m trusting someone who will eventually hurt me?"', 0, '{"fear_repeating":3}', 2),
((SELECT MAX(id) FROM questions), '"I need to be careful so I don''t miss the warning signs."', 0, '{"constant_watchfulness":2}', 3),
((SELECT MAX(id) FROM questions), '"I don''t want my past to determine what I believe about him."', 0, '{}', 4);

-- Q5
INSERT INTO questions (quiz_id, type, question_text, is_required, is_active, "order")
VALUES ((SELECT id FROM quizzes WHERE slug='betrayal-trust-check'), 'single_choice', 'When you become uncomfortable about something your partner does, what do you tend to do?', 1, 1, 5);
INSERT INTO answer_options (question_id, option_text, score_value, category_weights, "order") VALUES
((SELECT MAX(id) FROM questions), 'Recheck his online activity, messages or last seen.', 0, '{"constant_watchfulness":3}', 1),
((SELECT MAX(id) FROM questions), 'Pay close attention to small changes in his behaviour.', 0, '{"constant_watchfulness":2}', 2),
((SELECT MAX(id) FROM questions), 'Replay conversations and look for things that don''t add up.', 0, '{"constant_watchfulness":3}', 3),
((SELECT MAX(id) FROM questions), 'I usually address what concerns me directly rather than monitor him.', 0, '{}', 4);

-- Q6
INSERT INTO questions (quiz_id, type, question_text, is_required, is_active, "order")
VALUES ((SELECT id FROM quizzes WHERE slug='betrayal-trust-check'), 'single_choice', 'When your partner explains something or reassures you, what usually happens afterwards?', 1, 1, 6);
INSERT INTO answer_options (question_id, option_text, score_value, category_weights, "order") VALUES
((SELECT MAX(id) FROM questions), 'I feel better briefly, but the worry comes back.', 0, '{"reassurance_struggle":3}', 1),
((SELECT MAX(id) FROM questions), 'I struggle to believe him, even when he sounds convincing.', 0, '{"reassurance_struggle":3}', 2),
((SELECT MAX(id) FROM questions), 'I need his actions to remain consistent before I feel secure.', 0, '{"reassurance_struggle":1,"present_concern":1}', 3),
((SELECT MAX(id) FROM questions), 'His explanation usually helps me settle the concern.', 0, '{}', 4);

-- Q7
INSERT INTO questions (quiz_id, type, question_text, is_required, is_active, "order")
VALUES ((SELECT id FROM quizzes WHERE slug='betrayal-trust-check'), 'single_choice', 'Which experience is most difficult for you?', 1, 1, 7);
INSERT INTO answer_options (question_id, option_text, score_value, category_weights, "order") VALUES
((SELECT MAX(id) FROM questions), 'Remembering how deeply someone hurt me.', 0, '{"unhealed_betrayal":3}', 1),
((SELECT MAX(id) FROM questions), 'Imagining that the same thing could happen again.', 0, '{"fear_repeating":3}', 2),
((SELECT MAX(id) FROM questions), 'Feeling like I must always be alert to avoid being deceived.', 0, '{"constant_watchfulness":3}', 3),
((SELECT MAX(id) FROM questions), 'Finding it difficult to feel secure, even after reassurance.', 0, '{"reassurance_struggle":3}', 4);

-- Q8
INSERT INTO questions (quiz_id, type, question_text, is_required, is_active, "order")
VALUES ((SELECT id FROM quizzes WHERE slug='betrayal-trust-check'), 'single_choice', 'Has your current partner done anything specific that has affected your ability to trust him?', 1, 1, 8);
INSERT INTO answer_options (question_id, option_text, score_value, category_weights, "order") VALUES
((SELECT MAX(id) FROM questions), 'Yes. I''ve discovered dishonesty or lies.', 0, '{"present_concern":4,"concern_flag":1}', 1),
((SELECT MAX(id) FROM questions), 'Yes. There have been repeated inconsistencies or broken promises.', 0, '{"present_concern":4,"concern_flag":1}', 2),
((SELECT MAX(id) FROM questions), 'Something about his behaviour has changed, but I don''t fully understand why.', 0, '{"present_concern":2}', 3),
((SELECT MAX(id) FROM questions), 'No specific incident. My fear is more about what might happen.', 0, '{}', 4);

-- Q9
INSERT INTO questions (quiz_id, type, question_text, is_required, is_active, "order")
VALUES ((SELECT id FROM quizzes WHERE slug='betrayal-trust-check'), 'single_choice', 'When you notice something that makes you uncomfortable, what usually happens?', 1, 1, 9);
INSERT INTO answer_options (question_id, option_text, score_value, category_weights, "order") VALUES
((SELECT MAX(id) FROM questions), 'I keep questioning him because I don''t feel I''ve received the full truth.', 0, '{"present_concern":2,"constant_watchfulness":1}', 1),
((SELECT MAX(id) FROM questions), 'I become worried and find it difficult to concentrate on anything else.', 0, '{"constant_watchfulness":2}', 2),
((SELECT MAX(id) FROM questions), 'I investigate, check or look for more information before I can relax.', 0, '{"constant_watchfulness":3}', 3),
((SELECT MAX(id) FROM questions), 'I try to discuss the specific behaviour and understand what''s happening.', 0, '{"present_concern":3}', 4);

-- Q10
INSERT INTO questions (quiz_id, type, question_text, is_required, is_active, "order")
VALUES ((SELECT id FROM quizzes WHERE slug='betrayal-trust-check'), 'single_choice', 'If you could change one thing about how you experience trust in your relationship, what would it be?', 1, 1, 10);
INSERT INTO answer_options (question_id, option_text, score_value, category_weights, "order") VALUES
((SELECT MAX(id) FROM questions), 'I want the pain of what happened before to stop affecting me.', 0, '{"unhealed_betrayal":2}', 1),
((SELECT MAX(id) FROM questions), 'I want to stop expecting that every relationship will end in betrayal.', 0, '{"fear_repeating":2}', 2),
((SELECT MAX(id) FROM questions), 'I want to stop constantly looking for signs that something is wrong.', 0, '{"constant_watchfulness":2}', 3),
((SELECT MAX(id) FROM questions), 'I want to feel secure without needing repeated reassurance.', 0, '{"reassurance_struggle":3}', 4),
((SELECT MAX(id) FROM questions), 'I want to know how to recognise genuine warning signs without confusing them with fear.', 0, '{"present_concern":3}', 5);

