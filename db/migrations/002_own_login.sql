-- Set when someone got their login by themselves on the sign-in page. Until the administrator
-- clears it, the courses of that person send practice mails only. Empty for everybody else.
alter table app.users add column practice_since timestamptz;
