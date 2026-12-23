# Working a Change Request into its spec

## What goes in

Ask of every sentence: **could a tester who has never seen the code disagree with it by using the product?** If yes, it is spec. If no, it stays in the CR.

| Goes into the spec | Stays in the CR |
|---|---|
| the changed rule, as the product's behaviour, in the present tense | why it was decided, rejected alternatives |
| conditions: roles, states, inputs, edge cases a user can reach | files, tables, components, internal design |
| what does **not** happen or is not allowed: often the most valuable part | how it was found, built and tested |
| values, labels and places a user sees; interfaces and formats others rely on | background that repeats the spec |
| the acceptance criteria | remarks about the CR itself ("out of scope here") |

The length of a CR says nothing about its effect. Three hundred words often become one clause. A CR with nothing a user can notice changes no text; say so instead of inventing a sentence.

## Where it goes

- Change the sentence that states the rule today. A new section is only for something the spec has no place for yet.
- A rule the CR takes back is **replaced**, not kept struck through. The footnote and the CR show what it was.
- A rule that gets an exception is reworded in place, so that rule and exception stand together.
- Don't repeat what an ancestor states. Write in the spec's own language, terms and tone.
- Don't write footnotes or CR references yourself: `finalise-cr` adds them.

## Criteria

Compare what is claimed, not the wording. Two criteria are the same when one test run settles both.

| The CR's criterion | In the parent's list |
|---|---|
| is new | added **at the end** of the list, so that the fewest references change; keeps the CR's marker |
| repeats one of the parent's | not added; the parent's line stays with its marker |
| is more precise than, or replaces, one of the parent's | takes its place **with the CR's marker**: the old evidence was for the old claim |
| removes one of the parent's | that line is dropped |
| was taken back by a later CR of the same run | never enters the parent |

- A line you don't replace keeps its text and marker exactly.
- Name every marker that was further along before, for example `[x]` replaced by `[~]`, so that nobody takes it for a loss.
- A replaced criterion that keeps the old number (no renumbering) keeps the old label, unless the claim is a different one. Then it takes the highest number + 1, so that old references don't silently mean something else.

## Example

CR: "The quick links did not cover the new role 'Groomer'. `buildLinks()` falls back to Home. We considered the dashboard, but a groomer only uses the calendar, so the link goes there. Covered by `links.test.js`."

Into the spec goes one table row: `| Groomer | Calendar |`. Everything else stays in the CR.
