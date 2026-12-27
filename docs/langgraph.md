# Genie LangGraph execution

![Genie LangGraph execution](langgraph.svg)

## How the graph runs

The graph in `backend/app/agent.py` uses `MessagesState` and has two executable nodes.

1. FastAPI loads the conversation and profile, determines the turn mode, and starts the graph with the message history.
2. The `agent` node runs `call_model`. It handles an explicitly confirmed pending order, checks the tool-call limit, and otherwise invokes the configured model with the available tools.
3. LangGraph's `tools_condition` routes an AI message with tool calls to `ToolNode`. Tool results return to the agent for the next step. A message without tool calls ends the graph.
4. The tool wrappers call the MCP server, which uses the shared commerce service. At the tool limit, the agent can also request a preview directly if the cart changed.
5. FastAPI relays message and tool events to the browser over SSE while the graph runs, then saves the completed response and pending confirmation state.

## Turn behavior

- Discovery turns expose search, menus and cart viewing, plus order tracking and cancellation tools. The agent can show verified options for the user to choose.
- Ordering turns also expose cart addition, preview and placement tools. The placement wrapper requires the stored confirmation and an explicit user confirmation.
- The tool-call limit is 10 per turn. The API sets the graph recursion limit to 24.
- Conversation history is stored in PostgreSQL. The conversation ID is also passed as the graph thread ID for model session routing.

The diagram shows the graph's actual nodes and routing. Dashed arrows represent calls to services outside the graph.


