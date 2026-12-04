# Container likely runs as root because no USER is set in the final stag

## Night conductor remediation

I could not open any file in . from this context, so nothing below is source-verified. This is a triage of the scanner hits only, and I have confirmed no finding. (1) Dockerfile:20 missing USER: plausible and the most likely real hardening issue. I am recording it as one unconfirmed candidate. Still to check: the final stage, the base image's default user, and whether the container is deployed or only used for local dev. (2) web/src/lib/links.test.ts:26 RegExp(name): this is test-only code and is not shipped or reachable by an attacker. The input is a test-controlled function name. Likely false positive; dismiss unless the same pattern exists in non-test code under web/src/lib/links.ts. (3) generic-api-key in .dh-shared.json:15 and web/vendor/dh/manifest.json:14 across 4 commits: these look like the same value in a shared/vendored 'dh' config. It is most likely a content hash, integrity digest or public identifier, not a credential. I cannot tell without reading the value and its consumers. If it is a real secret, it is in git history (commits ac49e5f, 1a3c4d3, d99e6f3, 4a3e1b8) and must be rotated, not just deleted. Needs manual confirmation; not reported. (4) Dependency CVEs (minimatch@10.2.6, cross-spawn@7.0.6, @vitest/mocker@4.1.11): these are build/test-toolchain transitive dependencies (vitest, eslint/glob, npm-run tooling). They are not in the shipped web bundle and do not process attacker-controlled input at runtime. Treat as low-priority dependency bumps, not reachable vulnerabilities; I need to confirm they are devDependencies-only in package-lock.json. None of these overlap PR#84 or issues #4/#69/#70/#77/#81, though ISSUE#4 (real argus-mint end-to-end, CORS, LAN) is where runtime exposure of the container would matter. Recommended next step: re-run with repo read access to verify Dockerfile stages, the dh manifest key semantics, and dependency scopes.

### Finding
```json
{
  "category": "container-hardening",
  "file": "Dockerfile",
  "line": 20,
  "symbol": "final stage (no USER directive)",
  "severity": "MEDIUM",
  "title": "Container likely runs as root because no USER is set in the final stage",
  "call_path": [
    "Dockerfile final stage -> CMD/ENTRYPOINT -> process runs as uid 0"
  ],
  "missing_evidence": "Unverified; based only on the scanner hit. Need to read the Dockerfile to confirm (a) line 20 is in the final runtime stage, (b) the base image does not already set a non-root user (e.g. node:*-alpine with USER node, or distroless:nonroot), and (c) the image is actually deployed (for example in the argus-mint setup in ISSUE#4) rather than dev-only. Severity is downgraded from the scanner's HIGH because this is defense-in-depth, not a directly exploitable flaw."
}
```

### Agent work pack
- id: `pack-argus-assay-bd14177fa0` (look it up in the audit API's pack list)

Draft PR — do not auto-merge.

