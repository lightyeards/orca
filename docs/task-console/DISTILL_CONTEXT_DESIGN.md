# Manual context preparation with `@distill`

1. In **Chat discussion**, choose the model that should answer. Selecting it starts no model call. Set **Distillation preset** to a low-cost preset, or use the configured balanced preset.
2. Type `@distill` or `@提炼`, a space, and the question. This is a leading application command, not a Harness command. Quoted, embedded, or fenced mentions are treated as text. A bare command lets you fill in the question without a model call.
3. Orca collects the current topic's eligible user text and, **only when selected**, completed model opinions. The preparation model processes bounded batches based on relevance to the question. Earlier messages are not dropped just because newer ones exist. If the complete range cannot be read or safely fits neither the batch nor application bounds, the card reports the problem rather than silently discarding evidence. File bodies, media, credentials detected in historical text, task logs, and unrelated topics are not blindly included.
4. Check the card: target, actual preparation model when reported, original question, approximate before/after input size, cited local source IDs, evidence text, and optional opinions. Opinions are marked unverified. Edit the material, choose a budget (300/800/1,500 or custom up to 3,000), or prepare again. The estimate covers the context only, not the provider's system prompt, current question, output or later turns.
5. **Confirm and send** opens a clean target session and sends the confirmed text plus the question once. **Send question only** opens a clean target session without any prepared history or existing draft attachments. **Cancel** does not call the target. An explicitly chosen preparation preset may be the target itself and incur that cost; an implicit balanced preset that resolves to the same target/flagship is blocked instead of using it silently.
6. Follow-up questions reuse the warm native session; Orca does not manually inject the prepared context again. A new `@distill` on the same topic creates a new isolated target session. Provider-side history or caching can still affect native follow-up billing.

## Delivery safeguards

The exact editable card revision and model route are rechecked. The client saves the attempt and exact derived native session ID before sending, then uses a stable operation key. Duplicate clicks, conflicting storage revisions and already-sent cards cannot initiate a second send. On restart, pending attempts are not automatically replayed. Journal receipts can prove rejection or acceptance; if delivery remains unknown, the UI blocks retransmission and allows a separate topic to be opened without discarding the prior record.

A failed preparation never calls the target as a fallback. It keeps the question for another preparation attempt or a question-only send. A past confirmation cannot be used after changing the question, budget, context, model, or underlying provider route.

## Scope

This feature does not introduce automatic history compression, embeddings, a knowledge base, cross-project memory, or an automatic task/merge path. Verified Windows desktop behavior and actual provider accounting are separate from mocked tests.
