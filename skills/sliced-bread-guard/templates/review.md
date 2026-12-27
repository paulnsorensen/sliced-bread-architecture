# Python boundary review

For each applicable ID record a verdict, the producer and caller file:line, and a test or other evidence in the PR.
Mark an item not applicable with a reason. A reviewer, not the guard, decides whether the evidence is sufficient.
Follow the changed seam through production callers and at least one failure path.

| ID   | Check                               | Keep                                                                 | Challenge                                                                     | Evidence to request                                                                       |
| ---- | ----------------------------------- | -------------------------------------------------------------------- | ----------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| R-01 | Invariant ownership                 | Plan derives impact from operations.                                 | Each caller computes and passes impact.                                       | Compare two builders with the decoder. Keep strict checks on untrusted input.             |
| R-02 | Exported special cases and defaults | One constructor chooses the default.                                 | Each caller branches on an exported sentinel or repeats a fallback.           | Trace both callers and a changed default.                                                 |
| R-03 | Transport orchestration             | Adapter sends one request and decodes a response.                    | Adapter schedules retries across operations, journals and commits a plan.     | Show the service lifecycle, failure test and who owns rollback.                           |
| R-04 | Mutable shared state                | Each run owns its session.                                           | Modules mutate a shared current session.                                      | Run two sessions and trace writes.                                                        |
| R-05 | God module                          | CLI parses, wires and dispatches.                                    | CLI owns planning, device policy and recovery.                                | Group unrelated reasons to change. Check file and function advisories.                    |
| R-06 | Single-use abstraction              | A port isolates one real host dependency.                            | A one-use factory mirrors a constructor without pressure.                     | Name the pressure or demonstrate the simpler call. Consumer count alone is not a verdict. |
| R-07 | Private types                       | Public annotations and return values use public contracts.           | A public function returns a private implementation or a type alias hides one. | Follow annotations, aliases and values through the type checker and a caller.             |
| R-08 | Public helpers                      | A caller uses a stable operation.                                    | A test-only convenience helper expands the seam.                              | Inspect M12 slots, real consumers, plugins and documented compatibility commitments.      |
| R-09 | Protocol ownership and wiring       | Domain owns the narrow port. Composition injects the implementation. | Adapter factories or indirect aliases leak through public APIs.               | Locate definitions and constructors, including indirect factories and runtime imports.    |
| R-10 | Events                              | An event removes a reverse dependency.                               | A dispatcher hides ordinary control flow.                                     | Draw the dependency before and after the change.                                          |

Static checks do not prove intent, runtime dispatch, annotation safety or behavior.
Retain the project's typing, dead-code, coverage, acceptance and installed-package gates.
