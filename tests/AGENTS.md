# Testing

Use the smallest suite that covers the change. `tests/run.sh` is the exhaustive gate, not the routine loop.

## What To Test

Test behavior a user would notice: files written, kept, refused, or restored. Do not test file inventories, configuration values, version numbers, source text, or that removed things stay removed. Read versions with `repo_pin`; never repeat one.

## Focused Routing

| Changed scope                                       | Run                                                                                                           |
| --------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| Documentation only                                  | No test                                                                                                       |
| Static config, manifests, or shell source           | `tests/contract_test.sh`                                                                                      |
| Host detection or profile mapping                   | `tests/contract_test.sh`, `tests/host_test.sh`                                                                |
| `lib/areas/git.sh` or Git packages                  | `tests/contract_test.sh`, `tests/git_test.sh`                                                                 |
| GitHub `gh` wrapper or auth helper                  | `tests/contract_test.sh`, `tests/github_auth_test.sh`                                                         |
| `lib/areas/tools.sh` or mise packages               | `tests/contract_test.sh`, `tests/tools_test.sh`                                                               |
| Bash area and packages                              | `tests/contract_test.sh`, `tests/shell_test.sh`                                                               |
| `dotfiles-secret` helper                            | `tests/contract_test.sh`, `tests/secrets_test.sh`                                                             |
| Neovim area, packages, or provisioning              | `tests/contract_test.sh`, `tests/nvim_test.sh`, `tests/nvim_provision_test.sh`, `tests/nvim_launcher_test.sh` |
| Agent area, packages, or skill tooling              | `tests/contract_test.sh`, `tests/agents_test.sh`                                                              |
| Herdr area or package                               | `tests/contract_test.sh`, `tests/herdr_test.sh`                                                               |
| Desktop area or package                             | `tests/contract_test.sh`, `tests/desktop_test.sh`                                                             |
| OpenCode area, config, or launchers                 | `tests/contract_test.sh`, `tests/opencode_test.sh`                                                            |
| Upstream script, manifest, or synced file           | `tests/contract_test.sh`, affected area suites                                                                |
| Windows Terminal managed settings or merge script   | `tests/contract_test.sh`, `tests/windows_terminal_test.sh`                                                    |
| Deployment primitives, topology, or profile parsing | `tests/contract_test.sh`, `tests/lean_engine_test.sh`, affected area suites                                   |
| Public CLI or launcher                              | `tests/contract_test.sh`, `tests/cli_test.sh`                                                                 |
| Test harness or runner                              | `tests/run.sh`                                                                                                |
| One test suite                                      | That suite                                                                                                    |

## Exhaustive Gate

Run focused suites while iterating. Run `tests/run.sh` before committing a change to `dotfiles.sh`, shared deployment code, the test harness or runner, shared topology, an upstream refresh, or several areas. If scope expands or ownership is unclear, use the broader gate.

## Reference Cost

On a constrained host `desktop_test.sh` takes about nine minutes and sets the length of the full run; the other area suites take one to two minutes and `contract_test.sh` about a second. The runner prints current timings. Override concurrency with `tests/run.sh --jobs COUNT` or `TEST_JOBS=COUNT` and inspect the suite list with `tests/run.sh --list`.
