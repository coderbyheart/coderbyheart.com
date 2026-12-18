---
title: A small software factory with Opengeni and Melious on GitHub Actions
subtitle: Experiment in augmented coding pipelines
abstract: >-
  Four review agents check every pull request, and a separate improvement agent
  fixes what they find, one commit per finding. After three attempts the loop
  stops, and I judge the result.
date: 2026-12-18T17:00:00+01:00
tags:
  - softwarecraft
  - llms
---

> **tl;dr** Four review agents check every pull request for the Codefreeze
> registration, and a separate improvement agent fixes what they find, one
> commit per finding. After three attempts the loop stops, and I judge the
> result.

In October I wrote that
[LLMs should write the code and humans should judge the result](/let-llms-write-the-code).
Human source code review has become the bottleneck. Now I finally had time to
build an experimental pipeline. I wanted something that is easy to extend with
small checks. The checks are managed centrally for the GitHub organization, and
each repository opts in to the checks it wants.

It is deliberately small:

- [GitHub Actions](https://docs.github.com/en/actions) runs the workflow.
- [Opengeni](https://opengeni.ai) runs the agents.
- [Melious](https://melious.ai) hosts the open-weight models, in the EU.
- A private [GitHub App](https://docs.github.com/en/apps) named
  `codefreeze-geni` gives the bot its own identity.

All of it is in two public repositories:
[`codefreezefi/opengeni-agents`](https://github.com/codefreezefi/opengeni-agents)
holds the agents and the two runners, and
[`codefreezefi/registration`](https://github.com/codefreezefi/registration)
holds the workflows that use them.

## Four checks, not one verdict

Every pull request gets four review agents: [`clarity`](https://github.com/codefreezefi/opengeni-agents/blob/f01059ff7d32a280ecf291e8a4b18fe147237f89/.opengeni/agents/pr-review-clarity.md), [`documentation`](https://github.com/codefreezefi/opengeni-agents/blob/f01059ff7d32a280ecf291e8a4b18fe147237f89/.opengeni/agents/pr-review-documentation.md),
[`security`](https://github.com/codefreezefi/opengeni-agents/blob/f01059ff7d32a280ecf291e8a4b18fe147237f89/.opengeni/agents/pr-review-security.md) and [`test-coverage`](https://github.com/codefreezefi/opengeni-agents/blob/f01059ff7d32a280ecf291e8a4b18fe147237f89/.opengeni/agents/pr-review-test-coverage.md). Each one is its own job in a matrix in
[`pr-review.yaml`](https://github.com/codefreezefi/registration/blob/saga/.github/workflows/pr-review.yaml),
so each one is its own GitHub check. A pull request does not fail as one
anonymous blob. It fails on the check that has something to say and stays
green on the others.

```yaml
strategy:
  fail-fast: false
  matrix:
    check:
      - clarity
      - documentation
      - security
      - test-coverage
```

The agents are defined as code: one YAML file and one Markdown file with the
instructions per agent in
[`.opengeni/agents`](https://github.com/codefreezefi/opengeni-agents/tree/saga/.opengeni/agents),
deployed with the
[`opengeni` CLI](https://docs.opengeni.ai/integrate/agents-as-code). The four
reviewers run DeepSeek V4 Flash on Melious. They have no tools and no sandbox.
The runner,
[`src/pr-review.ts`](https://github.com/codefreezefi/opengeni-agents/blob/saga/src/pr-review.ts),
puts everything a reviewer needs into one prompt: the PR description and the
diff, plus the current README for `documentation`, the `npm outdated` report
for `security` and the existing tests of the changed modules for
`test-coverage`.

Each agent has to reply with JSON only:

```json
{
  "check": "clarity",
  "pass": false,
  "findings": [
    {
      "file": "lambdas/register.spec.ts",
      "line": 22,
      "problem": "One sentence: what is unclear.",
      "fix": "One sentence: the simpler version."
    }
  ]
}
```

The runner parses that, writes the findings to the step summary and to a PR
comment, and sets the exit code. A reply that is not valid JSON fails the
check, too. I prefer that over a reviewer that _sounds_ convincing but cannot
be parsed.

## The fixer has to know the reviewers' rules

When at least one check fails,
[`pr-improvement.yaml`](https://github.com/codefreezefi/registration/blob/saga/.github/workflows/pr-improvement.yaml)
starts the improvement agent, `pr-review-improvement`. It runs GLM 5.3 on
Melious with a high reasoning effort.

The runner,
[`src/pr-improve.ts`](https://github.com/codefreezefi/opengeni-agents/blob/saga/src/pr-improve.ts),
sends it the PR title and description, the diff, the findings, the review
comments that people write on the diff, and the full contents of the changed
files and of every file a finding or comment names. The agent
returns one entry per finding, each with complete replacement files, and the
runner turns every entry into its own commit:

```text
chore: Drop the redundant return type annotation from the mock... (attempt 3) [opengeni-improvement]

Finding: clarity #1 (`lambdas/register.spec.ts` line 22): the mocked
getEmailByToken carries a redundant return annotation that only repeats what
TypeScript infers.

…

Opengeni-Improvement-Attempt: 3
```

One commit per finding is the same rule I apply to humans:
[do not change two different things at once](/do-not-change-two-different-things-in-one-pull-request).
A bad fix can be reverted on its own, and the history explains itself.

The runner also reads the `check` matrix from the repository's own
`pr-review.yaml`, fetches the published instructions of those review agents
from Opengeni, and adds them to the prompt. The fixer works against the same
rules it will be judged by.

## Example pull request

[Pull request #23](https://github.com/codefreezefi/registration/pull/23) adds
the registration details to the confirmation email. My
[feature commit](https://github.com/codefreezefi/registration/pull/23/commits/394d5e37608a35d4d00e7ac1f83a6722590ea8bd)
changed 6 files with 128 added lines. Then the factory took over:

1. _Attempt 1_: 5 findings, 5 commits. One from `documentation` (describe the
   email contents in the README), two from `test-coverage` (handler tests and a
   missing spec case) and two from `clarity` (an implicit default and a dead
   `URL` branch).
1. _Attempt 2_, four minutes later: 3 more `test-coverage` findings, 3 commits.
   All three were about the new validation branches in the request handler.
1. _Attempt 3_, two minutes after that: 2 commits. One more test, and a
   `clarity` finding in `register.spec.ts`, a file the improvement agent had
   [written itself](https://github.com/codefreezefi/registration/pull/23/commits/7b18d736e0710910c153252380c196009c881ef5)
   in attempt 1.

Ten commits by `codefreeze-geni[bot]` in about six minutes, adding 121 lines,
most of them tests. I like the last one best: the reviewers don't care who
wrote the code, so they reviewed the fixer just as strictly as they reviewed
me.

Then it was my turn. I wanted the spec to stop mocking the whole
`getEmailByToken` module, so I left one comment on the diff: extract a command
handler that takes its dependencies, and mock those with `mock.fn()`. After
`@codefreeze-geni Address the PR comments.`,
[attempt 4](https://github.com/codefreezefi/registration/pull/23/commits/c5b87cff4847629097b1fde666fca91fcc4daef1)
had done exactly that, in one commit.

## Three attempts, then a human

The automatic loop stops after three attempts. The runner counts them from the
`Opengeni-Improvement-Attempt` trailer in the commits, so the limit survives
re-runs. Without it, two kinds of agents could keep each other busy forever.

After that, it's my turn. If I want another pass, I ask for it in a comment:

```text
@codefreeze-geni Address the PR comments.
```

[`geni-command.yaml`](https://github.com/codefreezefi/registration/blob/saga/.github/workflows/geni-command.yaml)
passes the text after the mention to the improvement agent as an instruction.
Every command is one more attempt, and it skips the limit. Only owners, members
and collaborators can use it, and only on pull requests from the repository
itself, not from forks.

## One package, many repositories

The agents and both runners ship as one package,
[`@codefreezefi/opengeni-agents`](https://github.com/orgs/codefreezefi/packages/npm/package/opengeni-agents),
on GitHub Packages. A repository opts in by listing the checks it wants in its
`pr-review.yaml` matrix. `registration` uses all four. A repository that only
wants `security` lists only `security`, the fixer only applies
the rules of the checks that are enabled.

Adding a check is cheap. A new release, [0.6.0](https://github.com/codefreezefi/opengeni-agents/pkgs/npm/opengeni-agents/1799172510), adds a fifth one,
`domain-rules`, which fails [when a change breaks a rule](https://github.com/codefreezefi/opengeni-agents/blob/f01059ff7d32a280ecf291e8a4b18fe147237f89/.opengeni/agents/pr-review-domain-rules.md) in the repository's
rules document (`docs/rules.md` by default) without updating it. It took one
YAML file, one Markdown file and 32 lines in the runner.

What a repository does have to copy is the glue: three workflows and two small
composite actions. I'm fine with that. The glue is boring, and the parts that
change (the instructions, the output format, the commit-per-finding rule and the
three-attempt limit) stay in one place. One catch: the improvement workflow
runs the runner version that the action file on the pull request branch pins,
so a long-lived pull request has to be updated from `saga` to get a new one.

## Conclusion

This was an experiment to try out how a bunch of small agentic tasks can be
turned into a pipeline. It has not been tested extensively. But the result
looks promising, and the underlying tools (Opengeni for the runtime
environments, Melious for running the inference, and GitHub Actions for the
orchestration) don't get in the way and get the job done.

None of this is a platform. It is four reviewers, one fixer, a limit of three,
and a bot with its own name, all in plain files you can read and link to. The
agents argue with each other so that I don't have to read every line. What I
still do is the part that matters: decide whether the result is fit for the
task.

However it also shows a path on how to implement a flexible pipeline for standardized tasks to get a fix or small new features 95% ready ... whether they are authored by a bot or a human.
