# Code smells

A smell is a clue about readability, ownership, or a weak contract. Decide whether it matters to the change at hand. These signals do not require a separate review, a justification comment, or an unrelated refactor.

## Long files

Several hundred lines of code (roughly 250 as a prompt to look closer) can make it harder to see who owns a behavior. Look for distinct responsibilities that change for different reasons, or an orchestration file that also implements I/O, policy, and serialization. A cohesive state machine, data table, generated file, or set of related test cases can be easier to follow together.

Split by responsibility, not by line count. For example, an orders module that queries storage, calculates pricing, and orchestrates fulfillment may benefit from a repository, a pure pricing module, and a service that coordinates them. Keep the public import path stable unless changing it is part of the task. Do not move unrelated code to make a small fix fit under a number.

## Long parameter lists

When a call takes several arguments (four or more is a useful prompt), see whether there are same-typed values a caller could swap, or inputs that are repeatedly passed together. Group them when the group has a domain name and a shared contract. For example, `createOrder(customer, items, shipping)` makes sense when `ShippingDetails` owns the address fields and their validation.

Untyped dictionaries, variadic arguments, and placeholder `Options` objects conceal the problem if their only purpose is to shorten a signature. An explicit longer signature is fine for independent inputs, and existing framework or public signatures need not change just to satisfy a heuristic.

## Redundant post-action checks

First ask what success guarantees. Checking an in-memory collection immediately after filtering out an item repeats a condition the filter already established. A read after a committed write is likewise redundant if it asks only whether the write reported success.

A different guarantee may need a different check. A delete can succeed without matching a row; use the affected-row result if the caller must distinguish not found from deleted. A queued operation can succeed without completing; use its completion signal if the caller needs completion. Likewise, visibility across replicas and durability are separate guarantees. Do not strip a check that protects a real contract, and do not confuse redundant production checks with tests of externally observable behavior.

## Hard-to-read negation

Prefer a name that lets the usual branch read directly: `if isReady` is clearer than `if !isNotReady`. Negative guards (`if !authorized { return }`), filters that exclude values, and terms such as `NotFound` remain useful when they express the actual intent. Keep existing public flags and configuration keys stable unless a change to them is in scope.
