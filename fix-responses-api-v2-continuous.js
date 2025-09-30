// CORRECT Responses API v2 Implementation with Continuous Execution

class ResponsesApiV2Transformer {
  constructor(options) {
    this.options = {
      enableStateful: true,
      preserveReasoning: true, 
      continuousExecution: true,
      alwaysContinueWithTools: true,
      maxRetries: 10,  // Keep retrying with tool results
      ...options
    };
    
    // CRITICAL: Conversation state must persist for entire session
    this.conversationStates = new Map();
    this.toolCallMap = new Map();
  }

  async transformResponse(response, conversationId = 'default') {
    console.log('[ResponsesApiV2] Processing response...');
    
    // 1. Parse the response
    const hasToolCalls = this.detectToolCalls(response);
    
    if (hasToolCalls && this.options.continuousExecution) {
      console.log('[ResponsesApiV2] Tool calls detected - entering continuous execution loop');
      
      // 2. Extract tool calls from response
      const toolCalls = this.extractToolCalls(response);
      
      // 3. Execute tools (this would be done by the client)
      // But we need to signal that execution should continue
      response.continueExecution = true;
      response.toolCalls = toolCalls;
      
      // 4. DON'T mark as complete - signal continuation needed
      response.status = 'requires_tool_execution';
      
      return response;
    }
    
    // Only mark complete if TRULY done
    response.status = 'completed';
    return response;
  }

  async handleToolResults(toolResults, conversationId = 'default') {
    console.log('[ResponsesApiV2] Processing tool results for continuation...');
    
    // 1. Get existing conversation state
    let state = this.conversationStates.get(conversationId);
    if (!state) {
      throw new Error('No conversation state found - cannot continue!');
    }
    
    // 2. Add tool results to conversation
    state.messages.push({
      role: 'user',
      content: toolResults.map(result => ({
        type: 'tool_result',
        tool_use_id: result.id,
        content: result.output
      }))
    });
    
    // 3. AUTOMATICALLY continue execution
    const continuationRequest = {
      model: state.model,
      input: state.messages,
      max_output_tokens: state.maxTokens,
      reasoning: { effort: 'high' }
    };
    
    // 4. Send continuation request to OpenAI
    const continuationResponse = await this.sendToOpenAI(continuationRequest);
    
    // 5. Check if MORE tools needed
    if (this.detectToolCalls(continuationResponse)) {
      // Recursively continue
      return this.transformResponse(continuationResponse, conversationId);
    }
    
    // 6. Finally complete
    return continuationResponse;
  }

  detectToolCalls(response) {
    // Check for various tool call patterns
    if (response.tool_calls && response.tool_calls.length > 0) {
      return true;
    }
    
    // Check for text-based tool indicators
    const content = this.getResponseContent(response);
    const toolPatterns = [
      /\[Tool: (\w+) \(([^)]+)\)\]/,
      /\[Executing \d+ tools?:/,
      /\[Tool Result/
    ];
    
    return toolPatterns.some(pattern => pattern.test(content));
  }

  extractToolCalls(response) {
    const toolCalls = [];
    
    // Extract from structured tool_calls
    if (response.tool_calls) {
      return response.tool_calls;
    }
    
    // Extract from text content
    const content = this.getResponseContent(response);
    const toolRegex = /\[Tool: (\w+) \(([^)]+)\)\]/g;
    let match;
    
    while ((match = toolRegex.exec(content)) !== null) {
      toolCalls.push({
        id: match[2],
        type: 'function',
        function: {
          name: match[1],
          arguments: '{}'  // Would need to parse actual args
        }
      });
    }
    
    return toolCalls;
  }

  async sendToOpenAI(request) {
    // Make actual API call to OpenAI Responses endpoint
    const response = await fetch('https://api.openai.com/v1/responses', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${this.apiKey}`
      },
      body: JSON.stringify(request)
    });
    
    return response.json();
  }

  getResponseContent(response) {
    if (typeof response.content === 'string') {
      return response.content;
    }
    if (response.choices?.[0]?.message?.content) {
      return response.choices[0].message.content;
    }
    if (response.output?.[0]?.content?.[0]?.text) {
      return response.output[0].content[0].text;
    }
    return '';
  }
}

// CORRECT FLOW:
async function handleConversation(initialRequest) {
  const transformer = new ResponsesApiV2Transformer();
  const conversationId = 'default';
  
  // Initialize conversation state
  transformer.conversationStates.set(conversationId, {
    model: initialRequest.model,
    messages: initialRequest.messages,
    maxTokens: initialRequest.max_tokens || 100000
  });
  
  let response = await transformer.sendToOpenAI(initialRequest);
  let iterations = 0;
  const maxIterations = 50;  // Safety limit
  
  // CONTINUOUS EXECUTION LOOP
  while (iterations < maxIterations) {
    iterations++;
    
    console.log(`[Iteration ${iterations}] Processing response...`);
    
    const transformed = await transformer.transformResponse(response, conversationId);
    
    if (transformed.status === 'requires_tool_execution') {
      console.log('Executing tools and continuing...');
      
      // Execute tools (would be done by client)
      const toolResults = await executeTools(transformed.toolCalls);
      
      // AUTOMATICALLY continue without user intervention
      response = await transformer.handleToolResults(toolResults, conversationId);
    } else if (transformed.status === 'completed') {
      console.log('Conversation complete!');
      return transformed;
    } else {
      console.log('Unexpected status:', transformed.status);
      break;
    }
  }
  
  console.warn('Max iterations reached - stopping');
  return response;
}

// Example: This should run to completion WITHOUT any user "CONTINUE" prompts
async function example() {
  const request = {
    model: 'o3',
    messages: [
      {
        role: 'user',
        content: 'Analyze the codebase and fix all security issues'
      }
    ],
    tools: [/* ... tool definitions ... */],
    max_tokens: 100000
  };
  
  // This should:
  // 1. Plan the task
  // 2. Read files
  // 3. Find issues  
  // 4. Fix issues
  // 5. Verify fixes
  // 6. Complete
  // ALL AUTOMATICALLY without stopping!
  
  const result = await handleConversation(request);
  console.log('Final result:', result);
}

module.exports = { ResponsesApiV2Transformer };