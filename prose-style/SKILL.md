---
name: prose-style
description: Use for a deliberate editing pass on prose. Triggers include "tighten this", "too wordy", "edit this doc/README", "clean up the writing", "make this read better", "proofread", "cut this down", or a hand-off from another skill (pr-description, technical-blog, product-changelog) before it finalizes a draft. Also covers code comments and commit messages when asked to improve them. Not for marketing or promotional copy; use the copywriting skill for that.
---

# Prose style

Tighten prose without flattening its voice. Draft first, then edit with these rules. They guide a revision; they aren't a template to write against.

Edit in this order, because each pass changes what the next one sees: structure, then sentences, then words.

## 1. Structure: lead with the point

- **Answer first, explain after.** The first sentence carries the conclusion, the decision, or the answer to the question asked. Background and reasoning follow for readers who want them.
- **Cut the frame around the content.** No preamble restating the request, no closing recap of what the reader already read, no "Let me know if you have questions."
- **Match the format to the content.** Use a list for items a reader will scan or act on one by one. Use a sentence when the ideas connect, since bullets strip out the "because" and "so" between them. Skip headers on anything under a screen. Bold the one phrase a skimmer must not miss, not one per bullet.

## 2. Sentences

1. **One thought per sentence** (Zinsser). A compound-complex sentence buries its own point, so split it. This matters most where readers scan: test plans, PR summaries, changelogs.
2. **Real subjects, actions as verbs** (Joseph Williams, Pinker). Name who or what acts, and put the action in the verb. Nominalizations ("zombie nouns") hide both. "The implementation of caching resulted in a reduction in latency" becomes "Caching reduced latency." "The migration was performed by the script" becomes "The script ran the migration."
3. **Prefer the positive form** (Strunk & White), with one exception. "Did not remember" becomes "forgot", and "not often" becomes "rarely." Keep the negative when the negative is the fact. "Doesn't block the main thread" is the exact claim, and "does not fail" isn't the same as "succeeds." Never trade a precise negative for a vague positive or a cliché.

## 3. Words

1. **Omit needless words** (Strunk & White, Zinsser). "In order to" becomes "to." "Due to the fact that" becomes "because." "At this point in time" becomes "now."
2. **Cut hedges and intensifiers.** "Very", "really", "just", "simply", "basically", "actually", and "quite" rarely change the meaning. Stack no more than one hedge on a claim: "might potentially" becomes "might." When you're sure, say so plainly. When you're unsure, say what you're unsure of instead of softening every sentence.
3. **Name the property instead of praising it.** "Robust", "seamless", "powerful", "comprehensive", and "crucial" tell the reader nothing. Say what the thing does: "retries three times", "no config file", "covers every endpoint."

## 4. Patterns models fall into

These are the tells of machine-written prose. Check every draft for them.

- **"It's not X, it's Y."** The setup knocks down a claim nobody made. State Y.
- **Lists of three by reflex.** If the third item is weaker or a synonym of the second, drop it. Two strong items beat three padded ones.
- **Em dashes as all-purpose punctuation.** Allow one per paragraph at most. A comma, colon, period, or parentheses usually fits better.
- **Signposts and throat-clearing.** "Let's dive in", "Here's the thing", "It's worth noting that." Start with the point.
- **Stock vocabulary.** "Delve", "leverage", "tapestry", "testament", "streamline", "game-changing", "cutting-edge."
- **Restating the answer at the end.** If the last paragraph summarizes the first, delete it.
- **Uniform rhythm.** Every sentence the same length, every paragraph three sentences, every bullet bolded. Vary them the way a person would.

## 5. Don't over-cut

Cut filler, not connective tissue. Keep the "because", "so", and "unless" that make an argument follow. Keep articles. Spell out an abbreviation on first use unless every reader knows it. A sentence that has lost its logic to save four words is worse than the original. When a cut makes the reader work harder, put the words back.

## By kind of writing

- **Code comments:** explain why, not what. The code says what. Never describe the change itself ("now uses X", "changed from Y"); that belongs in the commit.
- **Commit messages:** an imperative subject line under about 70 characters ("Add retry to webhook sender"). The body says why, and what the reader can't see in the diff.
- **Chat replies:** answer in the first sentence. No preamble, no closing recap, no offer to help further unless there's a specific next step.
- **Docs and READMEs:** lead each section with what the reader can do or needs to know, then the detail.

## Check the draft

Run the linter on the draft. It flags the mechanical problems above: wordy phrases, hedges, stock words, "not X, it's Y", signposts, recaps, zombie nouns, and extra em dashes.

```sh
python3 <this-skill-dir>/scripts/lint.py draft.md     # or pipe text on stdin
```

It skips code, URLs, and anything in double quotes. Treat each hit as a prompt to reread the sentence, not an order to change it. "Just" is sometimes the right word. The linter can't judge structure or over-cutting, so do those passes yourself.

For a full before-and-after edit with each change labeled, see [the worked example](references/example.md).

## Marketing copy only

Apply this section only when the task is explicitly marketing or promotional copy: landing pages, ads, emails, taglines, social posts. Don't apply it to docs, PRs, or other technical writing. For the full framework, use the `copywriting` skill. These are the same discipline the classic advertising writers apply at the sentence level:

- **Specificity over vagueness** (Claude Hopkins). "Cuts build time 40%" beats "saves you time." A vague claim reads as filler; a concrete one reads as fact.
- **One big idea, argued once** (David Ogilvy). A piece of copy sells one idea. A second idea competes with the first instead of adding to it.
- **Enter the conversation already in the reader's head** (Robert Collier). Open on the reader's problem or desire, never on the product or company.
- **Match the pitch to what the reader already believes** (Eugene Schwartz). A skeptical reader needs proof before a claim; a reader who's already sold needs the offer.
