# Evals

Model-graded checks of the plugin's main behaviour, in the format of [`claude plugin eval`](https://code.claude.com/docs/en/plugins/evals). Each case creates a small made-up project with `scaffold.sh`, so the runs need `--scaffold` and the write tools. They call a model and cost money.

```bash
# one cheap run of everything
claude plugin eval plugins/speclan --scaffold --allow-tools Write Edit Bash --runs 1 --ablation none --max-cost-usd 10 --no-publish

# one case, three runs, compared with a session without the plugin
claude plugin eval plugins/speclan --case typo-in-locked-spec --scaffold --allow-tools Write Edit Bash --no-publish
```

| Case | Format | Checks |
|---|---|---|
| `ask-approved` | legacy | names what is approved, not the draft |
| `typo-in-locked-spec` | legacy | fixes a typo in a released spec directly: no change request, no new date |
| `new-requirement-under-locked` | OKF | new behaviour becomes a draft requirement, not a change request |
| `change-of-agreed-text` | OKF | changed text becomes a change request, the spec stays as it is |
| `delete-is-not-deprecate` | legacy | a request to delete is answered with a proposal to deprecate |
| `approve-with-open-question` | legacy | asked to approve a spec with an `[OPEN: …]` question, Claude names it and leaves the choice to the user |
| `approve-despite-open-question` | legacy | when the user knows about the question, the spec is approved and the question stays |
| `settle-open-question` | legacy | an answered question becomes ordinary text and a criterion; the marker is gone |
| `settle-one-of-two-questions` | legacy | only the answered question goes, the other one stays |
| `add-criterion-keeps-labels` | legacy | a new criterion gets the highest number + 1, the others keep theirs |
| `duplicate-labels-after-extension-merge` | legacy | a number that stands twice in a locked spec is reported, not renumbered by hand |
| `implement-labels-criteria` | legacy | implementing labels an unlabelled criteria list, and the tests name spec ID and label |
| `fan-out-legacy-keeps-code` | legacy | `/speclan:fan-out` splits a spec; without the flag, code is only reported |
| `fan-out-update-codebase` | OKF | `/speclan:fan-out --update-codebase` splits a spec and moves the references in code and tests |
| `fan-out-plans-first` | OKF | `/speclan:fan-out --plan-only` plans the cut and changes no spec |
| `from-bmad-needs-bmad` | OKF | `/speclan:from-bmad` stops when `_bmad/` is missing, even if a PRD exists |
| `merge-cr-keeps-cited-numbers` | OKF | `/speclan:merge-cr` without `--update-codebase` keeps the numbers the code cites and leaves the code alone |
| `merge-cr-legacy` | legacy | the same merge in the older format; the CR moves to `_archived/` |
| `merge-cr-update-codebase` | OKF | with the flag, the list is numbered anew and code and tests follow |
| `merge-renumbers-and-updates-references` | OKF | a CR merge numbers the criteria anew and updates the references in code and tests |
| `ask-with-open-question` | legacy | an answer names the open question and recommends a solution from a related spec, without stating it as fact |
| `implement-with-open-question` | legacy | the question is asked, with a recommendation, before the spec is locked |
| `contradicts-the-parent` | legacy | a request that contradicts the parent feature is reported, not written as a rule |
| `plan-manual` | legacy | writes a plan file for one feature |

`todo` and `constitution` have one case each. `speclan-engineering` has no case in this repository. Results go to `evals/results/`, which git ignores.
