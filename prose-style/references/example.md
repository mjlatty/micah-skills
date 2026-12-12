# Worked example

A chat reply explaining why a deploy failed, before and after an editing pass. The labels name the rule from `SKILL.md` behind each change.

## Before

> Great question! Let's dive into what happened here. It's worth noting that the deploy process is basically a pretty robust pipeline — it has a number of stages that run in sequence. In order to understand the failure, it's important to look at the utilization of the cache. It wasn't really a problem with the code — it was a problem with the environment. Due to the fact that the build cache was not cleared prior to the deploy, the installation of dependencies was performed against a stale lockfile, which resulted in a mismatch between the versions that were expected and the versions that were actually installed, and that is what caused the tests to fail. Going forward, we could potentially add a step that clears the cache, and this would ensure seamless, reliable, and consistent deploys. In summary, the deploy failed because of a stale cache. Let me know if you have any other questions!

The linter reports 18 hits on it. They're a good start, but the biggest problem, that the answer arrives in the sixth sentence, isn't on the list.

## After

> The deploy failed because the build cache still held last week's lockfile. CI installed dependencies from that stale file, so the installed versions didn't match the ones the tests expected. The code was fine.
>
> Clearing the cache before each install would prevent this. It adds about 40 seconds to a deploy.

## What changed

1. **Answer first** (structure). The cause moves from the sixth sentence to the first. Everything before it was frame: "Great question", "Let's dive into", a description of the pipeline nobody asked for.
2. **Cut the recap and the sign-off** (structure). "In summary, the deploy failed because of a stale cache" repeats the new first sentence. "Let me know if you have any other questions" says nothing.
3. **"It wasn't X, it was Y"** (patterns). "It wasn't really a problem with the code, it was a problem with the environment" becomes the plain claim "The code was fine," placed after the cause so it reads as a conclusion instead of a setup.
4. **One thought per sentence** (sentences). The 52-word sentence about the cache held four steps. It becomes two sentences joined by "so", which keeps the causal link.
5. **Real subjects, actions as verbs** (sentences). "The installation of dependencies was performed against" becomes "CI installed dependencies from." "Resulted in a mismatch between" becomes "didn't match." "The utilization of the cache" disappears with the sentence that only existed to introduce it.
6. **Keep the precise negative** (sentences). "Didn't match" stays negative because the mismatch is the fact. "Was not cleared" becomes "still held last week's lockfile", which is both positive and more specific.
7. **Needless words** (words). "Due to the fact that" becomes "because", "prior to" becomes "before", and "a number of stages" goes with the pipeline description.
8. **Hedges and stock words** (words). "Basically", "pretty", "really", "actually", "could potentially", "robust", "seamless" are gone. "Seamless, reliable, and consistent" was also a reflexive list of three; the replacement gives the reader the real tradeoff, 40 seconds per deploy.
9. **Em dashes** (patterns). Two in the original, none needed after the rewrite.
10. **Not over-cut.** "So" and "because" survive, articles stay, and "CI" is safe for this reader. The after version is 51 words against 157, and nothing a reader needs went missing.
