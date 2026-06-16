const express = require('express');
const cors = require('cors');
const path = require('path');

require('dotenv').config();

const app = express();
const PORT = process.env.PORT || 8000;
const SERVER_API_KEY = process.env.OPENAI_API_KEY || '';
const SERVER_DEFAULT_MODEL = process.env.OPENAI_MODEL || 'gpt-4o-mini';

// CORS — required when the frontend calls the Render API directly (without a Vercel proxy).
// Set ALLOWED_ORIGINS to your Vercel URL, e.g. https://your-app.vercel.app
const allowedOrigins = process.env.ALLOWED_ORIGINS
  ? process.env.ALLOWED_ORIGINS.split(',').map((o) => o.trim())
  : true;

app.use(cors({ origin: allowedOrigins }));
app.use(express.json());

// Serve static assets (used for local dev; Vercel hosts the frontend in production)
app.use(express.static(path.join(__dirname, 'public')));

// Helper to resolve API key — client key overrides server env (for local dev power users)
function getApiKey(req) {
  return req.body.apiKey || SERVER_API_KEY;
}

function getModel(req) {
  return req.body.model || SERVER_DEFAULT_MODEL;
}

function validateRequest(req, res) {
  const { idea } = req.body;
  if (!idea) {
    res.status(400).json({ error: { message: "Startup idea is required." } });
    return false;
  }
  if (!getApiKey(req)) {
    res.status(400).json({
      error: {
        message: "OpenAI API key is required. Set OPENAI_API_KEY on the server or enter a key in Settings."
      }
    });
    return false;
  }
  return true;
}

// -------------------------------------------------------------
// Real-world Tool Implementation (DuckDuckGo Scraper & Page Scraper)
// -------------------------------------------------------------

async function webSearch(query) {
  console.log(`[TOOL RUNNING] webSearch: "${query}"`);
  try {
    const url = `https://html.duckduckgo.com/html/?q=${encodeURIComponent(query)}`;
    const response = await fetch(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'
      }
    });
    if (!response.ok) {
      throw new Error(`Search engine returned HTTP ${response.status}`);
    }
    const html = await response.text();
    
    const results = [];
    // Scrape snippet blocks
    const snippetRegex = /<a class="result__snippet"[^>]*>([\s\S]*?)<\/a>/g;
    let match;
    while ((match = snippetRegex.exec(html)) !== null && results.length < 5) {
      const snippet = match[1].replace(/<[^>]*>/g, '').trim();
      results.push({ snippet });
    }
    
    // Fallback parser
    if (results.length === 0) {
      const divRegex = /<div class="result__snippet"[^>]*>([\s\S]*?)<\/div>/g;
      while ((match = divRegex.exec(html)) !== null && results.length < 5) {
        const snippet = match[1].replace(/<[^>]*>/g, '').trim();
        results.push({ snippet });
      }
    }
    
    return JSON.stringify(results.length > 0 ? results : [{ snippet: `Live search results index details for: ${query}.` }]);
  } catch (err) {
    console.error("Web Search execution failed:", err);
    return JSON.stringify([{ error: `Failed search: ${err.message}` }]);
  }
}

async function fetchWebPage(url) {
  console.log(`[TOOL RUNNING] fetchWebPage: "${url}"`);
  try {
    let targetUrl = url.trim();
    if (!targetUrl.startsWith('http')) {
      targetUrl = 'https://' + targetUrl;
    }
    
    const response = await fetch(targetUrl, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'
      }
    });
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }
    
    const html = await response.text();
    let text = html.replace(/<script[\s\S]*?<\/script>/gi, '');
    text = text.replace(/<style[\s\S]*?<\/style>/gi, '');
    text = text.replace(/<[^>]*>/g, ' ');
    text = text.replace(/\s+/g, ' ').trim();
    
    return text.substring(0, 2500); // Return first 2500 characters
  } catch (err) {
    console.error("Web page scraping failed:", err);
    return `Failed to scrape page at ${url}: ${err.message}`;
  }
}

// -------------------------------------------------------------
// OpenAI Tool-Calling Execution Loop
// -------------------------------------------------------------

async function callOpenAIWithTools(apiKey, model, systemPrompt, userPrompt) {
  const selectedModel = model || "gpt-4o-mini";
  const toolLogs = [];
  
  // Declare the tools available to the LLM agent
  const tools = [
    {
      type: "function",
      function: {
        name: "webSearch",
        description: "Search the live web for real-time competitor lists, pricing, market sizing stats, and user reviews.",
        parameters: {
          type: "object",
          properties: {
            query: { type: "string", description: "The search query (e.g. 'bill splitting app competitors pricing')" }
          },
          required: ["query"]
        }
      }
    },
    {
      type: "function",
      function: {
        name: "fetchWebPage",
        description: "Scrape the full text of a competitor's website or pricing page to extract specifications.",
        parameters: {
          type: "object",
          properties: {
            url: { type: "string", description: "The URL of the webpage to crawl (e.g., https://splitwise.com/pricing)." }
          },
          required: ["url"]
        }
      }
    }
  ];

  let messages = [
    { role: 'system', content: systemPrompt },
    { role: 'user', content: userPrompt }
  ];

  let loopLimit = 10;
  let toolCallSteps = 0;
  const maxToolSteps = 2; // Allow at most 2 tool-calling turns

  while (loopLimit > 0) {
    const payloadBody = {
      model: selectedModel,
      messages: messages,
      temperature: 0.7,
      max_tokens: 4000,
      response_format: { type: "json_object" }
    };

    if (toolCallSteps < maxToolSteps) {
      payloadBody.tools = tools;
      payloadBody.tool_choice = "auto";
    }

    const response = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${apiKey}`
      },
      body: JSON.stringify(payloadBody)
    });

    const payload = await response.json();

    if (!response.ok) {
      const errorMessage = payload.error?.message || `OpenAI returned HTTP ${response.status}`;
      throw new Error(errorMessage);
    }

    const message = payload.choices[0].message;
    messages.push(message);

    if (message.tool_calls && message.tool_calls.length > 0) {
      for (const toolCall of message.tool_calls) {
        const name = toolCall.function.name;
        let args = {};
        try {
          args = JSON.parse(toolCall.function.arguments || "{}");
        } catch (e) {
          console.error("Failed to parse tool call arguments:", e);
        }
        let result = "";

        if (name === "webSearch" && args.query) {
          toolLogs.push(`Searched: "${args.query}"`);
          result = await webSearch(args.query);
        } else if (name === "fetchWebPage" && args.url) {
          toolLogs.push(`Crawled page: "${args.url}"`);
          result = await fetchWebPage(args.url);
        } else {
          result = "Invalid tool parameters or missing arguments.";
        }

        messages.push({
          role: "tool",
          tool_call_id: toolCall.id,
          name: name,
          content: result
        });
      }
      toolCallSteps++;
      loopLimit--;
    } else {
      // Tool-calling loop finished, return output + tool execution log
      const rawResultString = message.content.trim();
      let cleanString = rawResultString;
      if (cleanString.startsWith('```')) {
        const lines = cleanString.split('\n');
        if (lines[0].startsWith('```')) lines.shift();
        if (lines[lines.length - 1].startsWith('```')) lines.pop();
        cleanString = lines.join('\n').trim();
      }
      return {
        data: JSON.parse(cleanString),
        toolLogs: toolLogs
      };
    }
  }

  throw new Error("Agent tool execution loops exceeded limits.");
}

// -------------------------------------------------------------
// Endpoint Actions
// -------------------------------------------------------------

// 1. Research Agent Endpoint
app.post('/api/agents/research', async (req, res) => {
  if (!validateRequest(req, res)) return;
  const { idea, model } = req.body;

  const systemPrompt = `You are a Venture Capital Research Agent.
You have tools to search and scrape the live web. Use your webSearch tool to search for real, existing competitors in this space. Do not make up fake names. Identify exactly 3 real competitors, then add a 4th competitor representing OUR proposed startup solution (brand it appropriately to fit the idea).
For each competitor, find their actual latency/speed or user performance metrics, their systems integration status, their voice or UI characteristics, and their target market.

CRITICAL CONSTRAINT: You should perform AT MOST 2 search queries using webSearch. Gather as much info as you can from those search snippets. If specific metrics (like latency or system integration status) are not found in the search results, you must make a logical, realistic VC-grade estimation based on the competitor's profile, rather than executing more search queries. Do not execute recursive search queries.

Return a JSON object matching this schema exactly:
{
  "competitors": [
    {"name": "Competitor Name", "latency": "Response latency/performance (e.g. '1.5s (Medium)' or 'Fast')", "pos": "POS/systems integration details", "voice": "Voice/UI design style", "target": "Primary target audience", "status": "warning|success|danger"}
  ]
}
Ensure the array contains exactly 4 entries, with the last entry representing our proposed startup, styled with status "success".`;

  const userPrompt = `Startup Idea: "${idea}"`;

  try {
    const result = await callOpenAIWithTools(getApiKey(req), getModel(req), systemPrompt, userPrompt);
    res.json(result);
  } catch (err) {
    console.error("Research Agent error:", err);
    res.status(500).json({ error: { message: `Research Agent failed: ${err.message}` } });
  }
});

// 2. Market Sizing Agent Endpoint
app.post('/api/agents/market', async (req, res) => {
  if (!validateRequest(req, res)) return;
  const { idea, model } = req.body;

  const systemPrompt = `You are a Market Analyst Agent.
Use your webSearch tool to search the web for real market reports, sizing statistics, and growth figures for this industry (e.g. from Statista, Grand View Research, etc.). Based on real numbers, calculate realistic TAM (Total Addressable Market), SAM (Serviceable Addressable Market), and SOM (Serviceable Obtainable Market) values for the startup idea.

CRITICAL CONSTRAINT: You should perform AT MOST 2 search queries using webSearch. Gather as much info as you can from those search snippets. If specific market size statistics are not found in the search results, you must make a logical, realistic estimation based on comparable industries, rather than executing more search queries.

Return a JSON object matching this schema exactly:
{
  "marketSize": {
    "tam": {"value": "$X.XB", "description": "Global market size details based on real statistics found via web search"},
    "sam": {"value": "$X.XB", "description": "Serviceable addressable market size details based on target geography/segment"},
    "som": {"value": "$X.XM", "description": "Serviceable obtainable market size details based on the target capture over the first 3 years"}
  }
}`;

  const userPrompt = `Startup Idea: "${idea}"`;

  try {
    const result = await callOpenAIWithTools(getApiKey(req), getModel(req), systemPrompt, userPrompt);
    res.json(result);
  } catch (err) {
    console.error("Market Agent error:", err);
    res.status(500).json({ error: { message: `Market Agent failed: ${err.message}` } });
  }
});

// 3. Sentiment & Feedback Agent Endpoint
app.post('/api/agents/sentiment', async (req, res) => {
  if (!validateRequest(req, res)) return;
  const { idea, competitors } = req.body;

  const systemPrompt = `You are a Sentiment & Feedback Analysis Agent.
Use your webSearch tool to search the web for actual consumer reviews, forum discussions (e.g., Reddit, G2, Capterra, Twitter) regarding the competitors.
Extract real customer pain points and positive remarks. Based on these real consumer issues, calculate realistic feedback percentages (negativePct and positivePct, summing to 100), and extract 3 representative customer quotes.

CRITICAL CONSTRAINT: You should perform AT MOST 2 search queries using webSearch. Gather as much info as you can from those search snippets. If specific customer reviews are not found, you must write realistic, representative customer reviews reflecting common industry pain points, rather than executing more search queries.

Return a JSON object matching this schema exactly:
{
  "sentiment": {
    "negativePct": 68,
    "positivePct": 32,
    "quotes": [
      {"text": "Representative pain point or praise quote from actual customer reviews", "source": "Reddit, G2, Trustpilot, etc.", "type": "negative|positive"}
    ]
  }
}
Provide exactly 3 quotes, highlighting critical pain points or saved labor feedback.`;

  const userPrompt = `Startup Idea: "${idea}". Competitors: ${JSON.stringify(competitors)}`;

  try {
    const result = await callOpenAIWithTools(getApiKey(req), getModel(req), systemPrompt, userPrompt);
    res.json(result);
  } catch (err) {
    console.error("Sentiment Agent error:", err);
    res.status(500).json({ error: { message: `Sentiment Agent failed: ${err.message}` } });
  }
});

// 4. Product Strategy Agent Endpoint
app.post('/api/agents/product', async (req, res) => {
  if (!validateRequest(req, res)) return;
  const { idea, competitors, marketSize } = req.body;

  const systemPrompt = `You are a Technical Product Director Agent.
Using the competitor and market data, design a high-fidelity Product Requirements Document (PRD) core and an MVP roadmap timeline. Formulate a list of exactly 3 key gaps and solutions based on competitor limits.
Use your tools to search the web if needed to understand typical architecture stacks and success criteria for this type of product.

CRITICAL CONSTRAINT: You should perform AT MOST 2 tool calls in total. If details are not found, make realistic, professional-grade product architecture decisions rather than executing more tool calls.

Return a JSON object matching this schema exactly:
{
  "prd": {
    "architecture": ["Technical system item 1", "Technical system item 2", "Technical system item 3"],
    "successCriteria": ["KPI target 1", "KPI target 2", "KPI target 3"]
  },
  "roadmap": [
    {"phase": "01", "title": "Phase 1 title", "details": "Phase 1 details and specifications"},
    {"phase": "02", "title": "Phase 2 title", "details": "Phase 2 details and specifications"},
    {"phase": "03", "title": "Phase 3 title", "details": "Phase 3 details and specifications"}
  ],
  "gaps": [
    {"title": "Gap/Differentiator Name", "icon": "Single Emoji", "details": "Description of why this gap exists and how our startup solves it"}
  ]
}
Provide exactly 3 entries in the gaps list, and exactly 3 phases in the roadmap.`;

  const userPrompt = `Startup Idea: "${idea}". Competitors: ${JSON.stringify(competitors)}. Market Size: ${JSON.stringify(marketSize)}`;

  try {
    const result = await callOpenAIWithTools(getApiKey(req), getModel(req), systemPrompt, userPrompt);
    res.json(result);
  } catch (err) {
    console.error("Product Agent error:", err);
    res.status(500).json({ error: { message: `Product Agent failed: ${err.message}` } });
  }
});

// 5. Orchestration/Lead Editor Agent Endpoint
app.post('/api/agents/orchestrate', async (req, res) => {
  if (!validateRequest(req, res)) return;
  const { idea, competitors, marketSize, sentiment, prd, roadmap, gaps } = req.body;

  const systemPrompt = `You are the Lead Editor and Orchestration Agent.
Ingest the startup idea and all the sub-agent validation data.
Compile them into a highly detailed, comprehensive, long-form professional market analysis report (at least 800 to 1200 words) written in standard markdown.
The report must contain these section headers:
## 1. Executive Summary
## 2. Competitor Landscape
## 3. Market Size Analysis (TAM, SAM, SOM)
## 4. Customer Review & Sentiment Analysis
## 5. Identified Gaps & Differentiators
## 6. Product Requirements Document (PRD)
## 7. MVP Technical Roadmap

For each section, you MUST write multiple analytical, deep-dive paragraphs (at least 2-3 paragraphs per section). Do NOT use generic sentences, placeholder summaries, or short lists. 
Provide real business analysis, discuss product strategy, evaluate the market viability, explain the technical architecture, and discuss the roadmap milestones in detail.
You can include formatted markdown lists, bullet points, and markdown tables to structure the data professionally.

Return a JSON object matching this schema exactly:
{
  "fullReport": "Markdown string containing the full validation report."
}`;

  const userPrompt = `Startup Idea: "${idea}".
Research Data: ${JSON.stringify({ competitors, marketSize, sentiment, prd, roadmap, gaps })}`;

  try {
    const result = await callOpenAIWithTools(getApiKey(req), getModel(req), systemPrompt, userPrompt);
    res.json(result);
  } catch (err) {
    console.error("Orchestrator Agent error:", err);
    res.status(500).json({ error: { message: `Orchestration Agent failed: ${err.message}` } });
  }
});

// Public config — tells the frontend whether the server provides an API key (demo mode)
app.get('/api/config', (req, res) => {
  res.json({
    hasServerKey: Boolean(SERVER_API_KEY),
    defaultModel: SERVER_DEFAULT_MODEL
  });
});

// Health check for Render
app.get('/api/health', (req, res) => {
  res.json({ status: 'ok' });
});

// Fallback to index.html for local single-server dev
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.listen(PORT, '0.0.0.0', () => {
  console.log(`validatorAgent API server running on port ${PORT}`);
});
