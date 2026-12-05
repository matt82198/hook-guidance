# Hook guidance

Claude sees one evidence reminder in the first model request after startup or a context rebuild. When it discovers Agent, Task or SendMessage through ToolSearch, the tool description includes the corresponding usage hint before Claude composes the call. The dispatch tools share one hint. Existing enforcement hooks continue to decide whether a particular call or claim is supported.

From a checkout of this marketplace, run `claude plugin marketplace add .` and `claude plugin install hook-guidance@checkpoint-tools --scope user`. Start a fresh conversation or reload the plugin and clear the conversation. The plugin uses the native `tool.describe` and `prompt.context` module events and requests deferred placement for its three built-ins. This delivery path requires a host and model configuration that support tool search. A host that keeps tool definitions eager can include their hints in its first request.

To cover another action, add its built-in tool name and short instruction to the table in `hooks/register.js` and exercise it in `guidance.test.ts`. Each tool keeps its original description, and its hint is appended after it as a separate paragraph. Detailed policy and live worker state stay with their owning hooks. Run `claude plugin test plugins/hook-guidance` from the repository root.
