#!/usr/bin/env node

/**
 * Test script for OpenAI Responses API Continuous Execution Fix
 * Tests that tool calls automatically continue without manual intervention
 */

const axios = require('axios');
const chalk = require('chalk');

// Configuration
const API_BASE = 'http://localhost:50819/v1';
const API_KEY = process.env.CLAUDE_ROUTER_API_KEY || 'test-key';

// Test utilities
const log = {
  info: (msg) => console.log(chalk.blue('ℹ'), msg),
  success: (msg) => console.log(chalk.green('✓'), msg),
  error: (msg) => console.log(chalk.red('✗'), msg),
  warn: (msg) => console.log(chalk.yellow('⚠'), msg),
  debug: (msg) => console.log(chalk.gray('●'), msg)
};

/**
 * Make API request
 */
async function makeRequest(messages, tools = null, conversationId = null) {
  const requestBody = {
    model: 'openai-responses,o4-mini',  // Use responses API model
    messages: messages,
    max_tokens: 4096,
    temperature: 0.7
  };

  if (tools) {
    requestBody.tools = tools;
    requestBody.tool_choice = 'auto';
  }

  if (conversationId) {
    requestBody.conversation_id = conversationId;
  }

  try {
    const response = await axios.post(
      `${API_BASE}/chat/completions`,
      requestBody,
      {
        headers: {
          'Authorization': `Bearer ${API_KEY}`,
          'Content-Type': 'application/json',
          'x-conversation-id': conversationId || 'test-conv-' + Date.now()
        }
      }
    );
    return response.data;
  } catch (error) {
    log.error(`Request failed: ${error.message}`);
    if (error.response) {
      log.debug(`Response: ${JSON.stringify(error.response.data, null, 2)}`);
    }
    throw error;
  }
}

/**
 * Test 1: Simple tool call with continuation
 */
async function testSimpleToolCall() {
  log.info('Test 1: Simple tool call with automatic continuation');
  
  const tools = [
    {
      type: 'function',
      function: {
        name: 'get_weather',
        description: 'Get the current weather for a location',
        parameters: {
          type: 'object',
          properties: {
            location: { type: 'string', description: 'City name' }
          },
          required: ['location']
        }
      }
    }
  ];

  const messages = [
    {
      role: 'user',
      content: 'What is the weather in San Francisco and New York? Please tell me about both.'
    }
  ];

  const conversationId = 'test-simple-' + Date.now();
  
  try {
    log.debug('Sending initial request...');
    const response = await makeRequest(messages, tools, conversationId);
    
    log.debug(`Response object: ${response.object}`);
    log.debug(`Finish reason: ${response.choices[0].finish_reason}`);
    
    if (response.choices[0].message.tool_calls) {
      log.success(`Got ${response.choices[0].message.tool_calls.length} tool calls`);
      
      // Check if response indicates continuation
      if (response.metadata?.will_continue) {
        log.success('Response indicates automatic continuation will happen!');
      } else {
        log.warn('Response does not indicate automatic continuation');
      }
      
      // Display tool calls
      for (const toolCall of response.choices[0].message.tool_calls) {
        log.debug(`Tool: ${toolCall.function.name}, Args: ${toolCall.function.arguments}`);
      }
    }
    
    if (response.choices[0].message.content) {
      log.debug(`Assistant: ${response.choices[0].message.content}`);
    }
    
    return response;
  } catch (error) {
    log.error(`Test 1 failed: ${error.message}`);
    return null;
  }
}

/**
 * Test 2: Multi-step task with multiple tool calls
 */
async function testMultiStepTask() {
  log.info('Test 2: Multi-step task with multiple tool calls');
  
  const tools = [
    {
      type: 'function',
      function: {
        name: 'read_file',
        description: 'Read contents of a file',
        parameters: {
          type: 'object',
          properties: {
            path: { type: 'string', description: 'File path' }
          },
          required: ['path']
        }
      }
    },
    {
      type: 'function',
      function: {
        name: 'write_file',
        description: 'Write contents to a file',
        parameters: {
          type: 'object',
          properties: {
            path: { type: 'string', description: 'File path' },
            content: { type: 'string', description: 'File content' }
          },
          required: ['path', 'content']
        }
      }
    },
    {
      type: 'function',
      function: {
        name: 'list_files',
        description: 'List files in a directory',
        parameters: {
          type: 'object',
          properties: {
            directory: { type: 'string', description: 'Directory path' }
          },
          required: ['directory']
        }
      }
    }
  ];

  const messages = [
    {
      role: 'user',
      content: 'Please do the following tasks:\n1. List files in /tmp\n2. Read the file /tmp/test.txt\n3. Write "Hello World" to /tmp/output.txt\n4. Confirm all tasks are complete'
    }
  ];

  const conversationId = 'test-multistep-' + Date.now();
  
  try {
    log.debug('Sending multi-step request...');
    const response = await makeRequest(messages, tools, conversationId);
    
    log.debug(`Response object: ${response.object}`);
    log.debug(`Finish reason: ${response.choices[0].finish_reason}`);
    
    if (response.choices[0].message.tool_calls) {
      log.success(`Got ${response.choices[0].message.tool_calls.length} tool calls in first response`);
      
      // Track if continuation is working
      let totalToolCalls = response.choices[0].message.tool_calls.length;
      
      // In a properly working continuous execution:
      // - The model should make all tool calls
      // - The system should automatically continue
      // - No manual "CONTINUE" should be needed
      
      if (response.choices[0].finish_reason === 'stop' && response.choices[0].message.tool_calls.length > 0) {
        log.success('CORRECT: finish_reason is "stop" with tool calls (enables continuation)');
      } else if (response.choices[0].finish_reason === 'tool_calls') {
        log.error('INCORRECT: finish_reason is "tool_calls" (blocks continuation)');
      }
    }
    
    return response;
  } catch (error) {
    log.error(`Test 2 failed: ${error.message}`);
    return null;
  }
}

/**
 * Test 3: Check conversation state persistence
 */
async function testConversationStatePersistence() {
  log.info('Test 3: Conversation state persistence');
  
  const conversationId = 'test-persistence-' + Date.now();
  
  try {
    // First message
    log.debug('Sending first message...');
    const response1 = await makeRequest([
      { role: 'user', content: 'Remember this number: 42' }
    ], null, conversationId);
    
    log.debug(`Response 1: ${response1.choices[0].message.content}`);
    
    // Second message - should remember the number
    log.debug('Sending second message...');
    const response2 = await makeRequest([
      { role: 'user', content: 'Remember this number: 42' },
      { role: 'assistant', content: response1.choices[0].message.content },
      { role: 'user', content: 'What number did I ask you to remember?' }
    ], null, conversationId);
    
    log.debug(`Response 2: ${response2.choices[0].message.content}`);
    
    if (response2.choices[0].message.content.includes('42')) {
      log.success('Conversation state preserved! Model remembered the number.');
    } else {
      log.error('Conversation state lost! Model did not remember the number.');
    }
    
    return { response1, response2 };
  } catch (error) {
    log.error(`Test 3 failed: ${error.message}`);
    return null;
  }
}

/**
 * Test 4: Validate finish_reason behavior
 */
async function testFinishReasonBehavior() {
  log.info('Test 4: Validate finish_reason behavior for continuous execution');
  
  const tools = [
    {
      type: 'function',
      function: {
        name: 'dummy_tool',
        description: 'A dummy tool for testing',
        parameters: {
          type: 'object',
          properties: {
            input: { type: 'string' }
          },
          required: ['input']
        }
      }
    }
  ];

  const testCases = [
    {
      name: 'Tool call only',
      message: 'Use the dummy_tool with input "test"',
      expectTools: true
    },
    {
      name: 'Tool call with explanation',
      message: 'I will use the dummy_tool to test something. Use it with input "test" and explain what you are doing.',
      expectTools: true
    },
    {
      name: 'No tools needed',
      message: 'Just say hello',
      expectTools: false
    }
  ];

  for (const testCase of testCases) {
    log.debug(`Testing: ${testCase.name}`);
    
    try {
      const response = await makeRequest(
        [{ role: 'user', content: testCase.message }],
        tools,
        'test-finish-' + Date.now()
      );
      
      const hasTools = response.choices[0].message.tool_calls?.length > 0;
      const finishReason = response.choices[0].finish_reason;
      
      if (testCase.expectTools) {
        if (hasTools) {
          if (finishReason === 'stop') {
            log.success(`✓ ${testCase.name}: Correct (tools with finish_reason='stop')`);
          } else {
            log.error(`✗ ${testCase.name}: Wrong finish_reason='${finishReason}' (should be 'stop' for continuation)`);
          }
        } else {
          log.error(`✗ ${testCase.name}: No tool calls generated`);
        }
      } else {
        if (!hasTools && finishReason === 'stop') {
          log.success(`✓ ${testCase.name}: Correct (no tools, finish_reason='stop')`);
        } else {
          log.warn(`⚠ ${testCase.name}: Unexpected result`);
        }
      }
    } catch (error) {
      log.error(`✗ ${testCase.name}: ${error.message}`);
    }
  }
}

/**
 * Main test runner
 */
async function runTests() {
  console.log(chalk.bold.cyan('\n🧪 Testing OpenAI Responses API Continuous Execution Fix\n'));
  
  // Check if server is running
  try {
    await axios.get(`${API_BASE}/models`, {
      headers: { 'Authorization': `Bearer ${API_KEY}` }
    });
    log.success('Server is running');
  } catch (error) {
    log.error('Server is not running or not accessible');
    log.info('Please start the server with: cr start');
    process.exit(1);
  }
  
  console.log(chalk.bold('\n═══════════════════════════════════════════\n'));
  
  // Run tests
  const test1 = await testSimpleToolCall();
  console.log(chalk.bold('\n═══════════════════════════════════════════\n'));
  
  const test2 = await testMultiStepTask();
  console.log(chalk.bold('\n═══════════════════════════════════════════\n'));
  
  const test3 = await testConversationStatePersistence();
  console.log(chalk.bold('\n═══════════════════════════════════════════\n'));
  
  await testFinishReasonBehavior();
  console.log(chalk.bold('\n═══════════════════════════════════════════\n'));
  
  // Summary
  console.log(chalk.bold.cyan('\n📊 Test Summary:\n'));
  
  const issues = [];
  
  if (test1 && test1.choices[0].finish_reason === 'tool_calls') {
    issues.push('- finish_reason is "tool_calls" instead of "stop" (blocks continuation)');
  }
  
  if (test1 && !test1.metadata?.will_continue) {
    issues.push('- Response does not indicate automatic continuation');
  }
  
  if (test3 && !test3.response2?.choices[0].message.content.includes('42')) {
    issues.push('- Conversation state is not persisted between requests');
  }
  
  if (issues.length > 0) {
    console.log(chalk.red('Issues found:'));
    issues.forEach(issue => console.log(chalk.red(issue)));
    console.log(chalk.yellow('\n🔧 The continuous execution is not working properly.'));
    console.log(chalk.yellow('The system still requires manual "CONTINUE" commands.'));
  } else {
    console.log(chalk.green('✅ All tests passed!'));
    console.log(chalk.green('Continuous execution is working properly.'));
  }
  
  console.log(chalk.bold('\n═══════════════════════════════════════════\n'));
}

// Run tests
runTests().catch(error => {
  log.error(`Fatal error: ${error.message}`);
  process.exit(1);
});