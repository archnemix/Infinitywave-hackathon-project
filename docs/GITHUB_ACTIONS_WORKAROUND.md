# GITHUB_ACTIONS_WORKAROUND.md — Remote Agent Execution

## 1. Purpose

Arena agents may have restricted sandboxes: they might not have terminal access, package installation, unrestricted networking, or the ability to inspect GitHub Actions logs.

Use **GitHub Actions as remote execution** so agents can run tests and commands against their GitHub branch.

Agents use the GitHub connector to create workflow files, commit code, trigger execution, and read committed results.

## 2. Directory Convention

Every agent owns a separate output directory:

```text
.ci_outputs/
  agent-a/
    trigger/
      request.json
    results/
      report.md
      test.log
  agent-b/
    trigger/
    results/
```

Rules:
- `trigger/` contains execution requests.
- `results/` contains reports and relevant logs written by Actions.
- Each agent may write only to its own directory.
- Do not commit secrets, `.env` files, huge binaries, or sensitive test data.
- Keep committed logs concise.

## 3. Execution Workflow

Each agent follows this sequence:

1. Complete its assigned code changes on its own branch.
2. Add a workflow under `.github/workflows/`.
3. Configure the workflow to run only for its own branch and trigger path.
4. Commit and push the code and workflow.
5. Create or update its own `trigger/request.json`.
6. Commit and push that trigger file.
7. GitHub Actions checks out the branch and executes the requested commands.
8. The workflow writes a report and relevant logs into the agent's `results/` directory.
9. The workflow commits and pushes those results.
10. The agent reads the committed report through the GitHub connector and reports the outcome.

**Important:** Push the implementation before pushing the trigger. This ensures the workflow tests the latest committed code.

## 4. Workflow Example

This is a starting template. Adapt the branch, paths, Node version, and test commands to the actual project.

```yaml
name: Agent A Execution

on:
  push:
    branches:
      - agent/agent-a
    paths:
      - '.ci_outputs/agent-a/trigger/**'

permissions:
  contents: write

concurrency:
  group: agent-a-execution
  cancel-in-progress: false

jobs:
  execute:
    runs-on: ubuntu-latest
    steps:
      - name: Checkout agent branch
        uses: actions/checkout@v4
        with:
          ref: ${{ github.ref }}

      - name: Set up Node
        uses: actions/setup-node@v4
        with:
          node-version: 22

      - name: Install dependencies
        run: npm ci

      - name: Run tests
        id: tests
        continue-on-error: true
        run: npm test 2>&1 | tee test-output.log

      - name: Write execution report
        if: always()
        run: |
          mkdir -p .ci_outputs/agent-a/results
          {
            echo "# Agent A Test Report"
            echo ""
            echo "Commit: $GITHUB_SHA"
            echo "Test outcome: ${{ steps.tests.outcome }}"
            echo ""
            echo "## Test output"
            cat test-output.log 2>/dev/null || true
          } > .ci_outputs/agent-a/results/report.md

      - name: Commit results
        if: always()
        run: |
          git config user.name "github-actions[bot]"
          git config user.email "41898282+github-actions[bot]@users.noreply.github.com"
          git add .ci_outputs/agent-a/results/
          git diff --cached --quiet || {
            git commit -m "ci: record agent-a execution results"
            git push
          }
```

The example assumes an npm project with a test script. Replace commands to match the task. Add build, lint, type-check, or other checks when required.

The workflow uses `continue-on-error` so it can record a failed test result. The report must still clearly show failure; recording a result does not mean the tests passed.

## 5. Preventing Unwanted Runs

- Give every agent its own workflow, branch, and trigger path.
- Trigger only on that agent's `trigger/` path.
- Do not include `results/` in the trigger paths. This prevents result commits from retriggering the workflow.
- Do not use broad filters such as `src/**` for agent-specific execution. Other agents' changes could consume the run.
- Use `concurrency` to prevent simultaneous runs for the same agent. It does not enforce a lifetime run limit.
- The default policy is **one execution per agent**. The main AI must authorize any additional run.
- If a workflow must be triggered by a push, ensure the workflow file exists on the repository's default branch; GitHub's push-event workflow discovery depends on it.

## 6. Permissions and Security

- Grant only the permissions the workflow needs.
- `contents: write` is needed for committing result files.
- Never print environment secrets or tokens.
- Never write secrets into reports, logs, or repository files.
- Use GitHub repository secrets for credentials required by Actions.
- Do not run untrusted scripts with access to secrets.
- Use trusted actions and review third-party actions before adding them.
- Avoid exposing private test data in committed output.

## 7. Main AI Responsibilities

The main AI owns the integration and end-to-end execution workflow.

It must:
- Ensure each agent has a unique branch, workflow, and output directory.
- Check that workflow triggers are correctly scoped.
- Review test reports and distinguish failures from unverified tests.
- Inspect logs when available and request fixes where necessary.
- Avoid authorizing unnecessary repeat executions.
- Run integrated tests after merging agent contributions.

Subagents must not trigger another agent's workflow or overwrite another agent's results.

## 8. Completion Report

Each agent reports:

- Branch and latest commit.
- Files changed.
- Commands executed.
- Test outcome: passed, failed, or not run.
- Relevant errors and report location.
- Remaining issues or blockers.

**Never claim a test passed just because a workflow was created or triggered.** Confirm the committed result report and its outcome.

## 9. Limitations

GitHub Actions provides remote execution, not a fully interactive terminal for Arena agents.

Agents may be unable to inspect live logs or download artifacts directly. Committing concise reports to their own output directory makes results accessible through the GitHub connector.

For large artifacts, use GitHub Actions artifacts when appropriate, but do not assume the agent can retrieve them. Keep essential results in the committed report.

If execution fails because of workflow configuration, permissions, missing secrets, or unavailable dependencies, report the actual blocker rather than inventing a successful result.