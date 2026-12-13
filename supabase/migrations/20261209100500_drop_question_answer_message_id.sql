-- The Student message names its Question (chat_messages.answer), so the link
-- from the Question back to the message was written and never read.
alter table public.questions drop column answer_message_id;
