# TypeScript best practices

Apply `principles/type-system-discipline.md` first.

| Rule | Summary |
| --- | --- |
| Discriminated unions | Model variants with a `kind` literal discriminant so impossible states cannot be represented. Avoid optional-field bags. |
| Branded types | Brand primitives with `& { readonly __brand: "X" }` so they cannot be mixed up. Validate once at the boundary via a verifying type guard (`input is AgentId`), never `as`. |
| Constructive modeling | Build the shape so illegal values cannot be constructed: `[T, ...T[]]` for non-empty, `[T, T][]` for even length, `start` plus `duration` for a range. |
| Simplest total type | Keep `T[]` while every operation stays total. Strengthen to `NonEmpty<T>` only where the loose type forces `!`, a cast, or an unreachable throw. |
| `unknown` over `any` | External data is `unknown`. |
| Schemas before guards | Prefer the repository's runtime schema library (`z.infer`, etc.) over hand-written property-by-property guards. |
| No `as` casts | Cast only after runtime validation. |
| Narrowing hierarchy | Discriminant switch > `in` operator > `typeof`/`instanceof` > user-defined type guard > `as`. |
| Type guards | Must verify the claim; name them `isX` or `hasX`. |
| Exhaustiveness | Inline `const _exhaustive: never = x;` in default arms so the compiler flags missing variants. |
| `satisfies` over `as` | Validates the value without widening literal types. |
| Boundary validation | Parse external data into a named domain type at the boundary (`principles/boundary-discipline.md`), then trust internal types. |
| Schema-derived types | Reach for `Pick`/`Omit`/`Parameters`/`ReturnType`/`Awaited`/`typeof` before declaring duplicate interfaces. |
| Object args | Pass objects instead of long positional argument lists (skip on hot inner loops). |
| Real tests | Prefer the framework's real test primitives with leak/disposable checks over mocks; mock only what cannot run locally. |
| Structured telemetry | Prefer structured logger diagnostics with id/context over `console.log`. |
