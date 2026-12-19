---
name: storefront-upstream-news
description: Tells Wouter in plain words what is new in upstream T3 Code since we last looked, and whether it is interesting enough for Storefront Code to spend time on now. Compares only how far upstream has gone past us; no conflict analysis, dry-run merge, guards, rebase or build. Use when asked "wat is er nieuw in T3 Code", "er zijn weer nieuwe commits in T3 Code", "is er iets interessants bij in T3 Code", "what's new upstream", or /storefront-upstream-news. If he then asks whether a rebase is worth it, or to look deeper, that is the second question: storefront-upstream-check.
---

# Storefront Code: what is new upstream

A quick read for Wouter, in a few minutes: what upstream T3 Code has added since we last looked,
and whether it matters to us. **Do not** analyse conflicts, run a dry-run merge, run the guards,
rebase, build or restart anything. If it is worth it, Wouter asks next; that is
`storefront-upstream-check` (the costs and the advice to rebase), and then the rebase itself.

## 1. Gather

Run `fork/scripts/upstream-news.sh` from the repo (a few seconds, reads refs only). It prints the
fork base, the newest stable tag and nightly, the commits since the previous run grouped by type
and scope, every feat and perf line, fixes in areas we use or carry, iPhone and iPad fixes, and
privacy lines. All commit titles are in `/tmp/storefront-upstream-news/commits.txt`. The script then
marks upstream `main` as seen in the local ref `refs/storefront/upstream-news-seen`, so the next run
shows only what is new; it prints the command that shows the same range again.

The first run on a checkout starts at the newest stable tag, which a check has usually covered.

## 2. Judge, briefly

Read the Overview table and the patch list at the top of
[fork/GOAL-CURRENT-STATUS.md](../../../fork/GOAL-CURRENT-STATUS.md), and the newest sync log rows
(what Wouter already decided). Then go through the titles with our setup in mind, as in
`storefront-upstream-check` step 2: the server on the Omarchy PC, Claude Code as the provider, the
web UI over Tailscale, the iOS app on iPhone and iPad, Deepgram voice, our own push, sleep and wake.
Android, Windows, the desktop app, providers and trackers we do not run, and T3 Connect count only
for privacy.

- Read the PR (`gh pr view <n> -R pingdotgg/t3code --json body -q .body`) for the few items that
  seem to matter most, or that seem to fix something we carry (B1-B3, F2-F8, N1-N3). Say "seems
  to" unless you read the code; proving it is the check's work.
- Note what changes for Wouter after an update (a new question, a setting, something switched on).
- Commits on `main` are not ours until a stable tag (`vX.Y.Z`) holds them: say which part is
  released and which is still coming.

## 3. Report

In Dutch, short, in your own words, no PR dump:

1. **Worth time now?** One or two sentences: yes or no, and why (urgent fixes for our setup, a bug
   he runs into, a patch we may drop, or just "nice, not urgent").
2. **What stands out for us:** at most about eight points, grouped by what he uses (iPhone, web,
   threads and subagents, usage, voice, connection), each with its PR number.
3. **What we carry that upstream now seems to fix**, or "geen".
4. **Privacy:** one line, from the titles and the watched paths (not the guard).
5. **Not for us:** one line on the bulk (for example file previews, Android, Jira).

End by saying that a rebase check is the next step when he wants it. Record nothing in the status
doc and commit nothing: this is news, not a decision. A decision he makes in reply (wait, rebase
later) goes in the sync log as in `storefront-upstream-check`.
