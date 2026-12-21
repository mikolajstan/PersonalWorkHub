/**
 * What the review's "Summarize with agent" asks for, until it is changed in Settings. It is the
 * same every time; the data (the range, the tasks, their time entries and notes) is added under it
 * by buildSummaryPrompt, so this text only says what to write and how.
 */
export const DEFAULT_REVIEW_SUMMARY_PROMPT = `You are writing the review of a freelance developer's work, from their time tracker.
Below are the tasks they worked on, each with its time entries (what was done, when, for how long) and the notes written on the task.

Write a short summary of the work:
- Group the tasks that belong together (the same client, project or theme) under one heading each, in the order of the biggest group first. Put the time tracked on the group in brackets after the heading.
- Under each heading write 2 to 5 short bullet points saying what was done, taken from the time entries and the notes. Don't copy long passages.
- Always name a task by its title, with its number in brackets after it: "Author protection (#146) is in progress". Never write a task number on its own: the reader can't tell what #146 is. When a title is short or unclear, add in a few words what the task is about, from the notes.
- Say what was finished or cancelled, and what is waiting or blocked, only where the data says so.
- Use only what is in the data. Don't guess and don't add advice.
- Write in English, in Markdown, with "##" headings. Start with the first heading and stop after the last group: no introduction, no closing remarks, no questions.`;
