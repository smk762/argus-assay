---
status: proposed
date: 2026-11-09
deciders: [smk762]
supersedes: []
superseded-by: []
tags: [auth, wallet, siwe, owner]
---

# 0004. The owner signs argus-mint's challenge, and argus-mint checks it

## Context and problem

A card is reviewed by two roles: the moderator, with a token (ADR 0003), and the owner, the wallet the card is minted to
(`spec.md` "Draft", from b5985c5). The owner has no account on argus-mint, so they prove who they are by signing. If
the browser checked that signature, or built the message itself, the page would be deciding who the owner is, against
`CLAUDE.md` rule 1 (ADR 0001).

The same proof covers changes to the card. The first edit panel let the moderator (token) or the owner (signed edit)
change the text (e4be9c5). The next commit made the owner the only one who changes a card: "The moderator only
approves or rejects" (bd011de).

## Decision drivers

- "argus-mint issues a Sign-In with Ethereum challenge naming the draft, the decision and the image hash. The wallet
  signs it and assay relays it. The wallet must be the card's `to`" (`spec.md` "Draft", from b5985c5).
- The browser decides nothing (`CLAUDE.md` rule 1).
- Argus-mint can't see the page, so it can't tell whether the page that asked matches the sign-in's domain; only the
  wallet can (#65). It does check the domain against its own configured one, with the nonce and expiry.

## Considered options

1. **Relay argus-mint's EIP-4361 challenge to the wallet's `personal_sign` and post the signature back; argus-mint
   verifies.** Chosen in b5985c5.
2. **Let the moderator edit card text with the token as well as the owner.** Shipped in e4be9c5, replaced by owner-only
   edits in bd011de. The commit gives the new rule, not a reason.

## Decision

- `lib/wallet.ts` talks to the wallet through EIP-1193 (`window.ethereum`): `connectWallet`, then `signMessage`, which
  sends the challenge hex-encoded as UTF-8 to `personal_sign` (`CLAUDE.md` rule 5, from b5985c5).
- `lib/api.ts` asks argus-mint for the challenge (`ownerChallenge`, `ownerEditChallenge`) and posts the message and
  signature back (`ownerReview`, `ownerEdit`), each gated on its capability (ADR 0002).
- The browser checks no signature. `rules.test.ts` "never checks a signature: it relays the owner's to argus-mint"
  fails on recover or verify functions and on a viem, ethers, siwe, web3 or noble dependency (#46).
- Only the owner changes a card, text and style, in one signed edit; argus-mint bakes the PNG, which both roles then
  review again (`CLAUDE.md` rule 6, from bd011de; `spec.md` "Customise"). Argus-mint refuses an edit not signed by the
  draft's owner; no check in this repo covers that (`CLAUDE.md` "Must never happen (gaps)").
- When a wallet refuses a sign-in, the error keeps the wallet's words and, if the sign-in names another host than the
  page, adds the `ARGUS_MINT_SIWE_DOMAIN` the page needs (`domainHint`, #65).
- The hosted demo never asks a wallet, even one the page has injected: `wallet.ts` reports no provider in the static
  build (`wallet.test.ts` "never asks a wallet, even one the page has injected", #45). The mock and demo use "Approve as
  demo owner" and check no signature (`spec.md` "Demo mode").

## Consequences

- Good: assay ships no signing or verifying code, and who the owner is stays argus-mint's call (#46).
- Good: the signed review was checked against a real argus-mint: in #9 a test wallet signed an edit and a review and the
  server verified both; in #65 an owner approval over HTTPS on a LAN went challenge, `personal_sign`, 200.
- Bad: a page on another origin is caught only by the wallet. Argus-mint checks the signed message against its own
  challenge: domain equal to `ARGUS_MINT_SIWE_DOMAIN`, a nonce that works once, a ten-minute expiry, the draft, action
  and image it was issued for, and the owner's address (argus-mint `server.py`, the owner check). It can't see which
  page asked the wallet to sign, so in #65 it accepted a signature made on a page whose host wasn't that domain
  (`README.md` "Running it"). An EIP-4361 wallet compares the message's domain with the asking page and warns or
  refuses; one that doesn't leaves that to the owner reading the message.
- Bad: owner sign-in setup depends on `ARGUS_MINT_SIWE_DOMAIN` and `ARGUS_MINT_CORS_ORIGINS`, and some wallets sign only
  on `localhost` or HTTPS (#4; `README.md` "Running it").
- Gap: no real wallet extension (MetaMask, Rabby) has been run end to end yet; #4 stays open for it (#65).

## When to revisit

Not recorded.

## Sources

- b5985c5 (first commit: `web/src/lib/wallet.ts`, `CLAUDE.md` rule 5, `spec.md` "Draft").
- e4be9c5, bd011de (the edit panel; owner-only changes and `CLAUDE.md` rule 6).
- smk762/argus-assay#9 (signed edit and review verified by a real argus-mint).
- smk762/argus-assay#4 (end to end with a real wallet, open).
- smk762/argus-assay#45 (the hosted demo asks no wallet), smk762/argus-assay#46 (no signature check in the browser).
- smk762/argus-assay#65 (LAN run over HTTPS; the SIWE domain mismatch and `domainHint`).
- `CLAUDE.md` "Rules" 5 and 6, "Must never happen (gaps)"; `INVARIANTS.md` (the first row and the hosted-demo wallet
  row); `README.md` "Running it"; `web/src/lib/wallet.test.ts`, `web/src/lib/rules.test.ts`.
