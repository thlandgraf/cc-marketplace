# Cutting a spec

## Finding the concerns

Three signs, the most reliable first:

1. **How the tests are divided.** Suites that cite the spec are often named after a step or a concern. Whoever built it had to separate the concerns.
2. **Which part of the code cites which criteria.** Criteria that only one module cites belong together. If the same modules cite all of them, don't cut by module: cut by the steps the user goes through.
3. **The words of the criteria.** Recurring terms help to name a spec and to place single criteria. They don't decide a cut alone.

Name specs after what users know, never after a class or module.

## A good new spec

- **One concern**, with a name a domain expert recognises. If the title needs "and", it is probably two.
- **Self-contained:** it can be understood with its ancestors. A criterion that only makes sense next to another one goes with it.
- **Worth a file:** one or two criteria usually belong to a neighbour, unless they are a promise of their own.
- **Not too large:** past thirty criteria, look again. One behaviour with forty criteria still is one behaviour.

A new sub-feature with several behaviours gets requirements, each a single promise that can be tested alone. The sub-feature itself keeps only criteria that apply to all of them, but at least one, because every feature needs one: the outcome a user sees when all parts work together. If the source has no such criterion, don't invent one: leave a suitable one on the sub-feature, or create the requirements directly under the source.

## Where it goes

Ask: **is it a part of what the parent describes, on the same level as the parent's other children?**

- Yes: beside the source.
- No, it is a part of a narrower concern that several of the new specs share: that concern becomes the sub-feature, and they go into it.

Two mistakes: a detail beside large topics (a level is missing), and a new sub-feature whose title could be the parent's (a level too many).

## The requirement that stays

The source keeps its ID, so it keeps the concern its title names, and the references to it stay true. Give it the main concern, not leftovers. If no concern fits the title, say so and ask: a new title on a locked spec needs a Change Request.

## Text

Place each paragraph on its own; a section often mixes several concerns. A paragraph goes where the criteria are that it explains. What applies to all stays above them, in the source feature or the new sub-feature. Never in two places: link instead. Move the wording as it is; only new overviews and linking sentences are written anew, and they state no new rule.

If a paragraph serves two concerns, divide it at a sentence. If that is impossible without rewording a rule, it stays above both.

## Change Requests

An open Change Request goes where the criteria are that it changes. Read what it says; the title can mislead, and "AC2" in its text may mean its own second criterion. If it changes criteria in several new specs, it stays with the source: tell the user, because each merge has one parent. Finished and deprecated Change Requests never move.
