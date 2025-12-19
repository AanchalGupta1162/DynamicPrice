import type { EventConfig, Handlers } from 'motia';
import { z } from 'zod';
import { spawn } from 'child_process';
import path from 'path';

// Input schema from demand analysis
const inputSchema = z.object({
  requestId: z.string(),
  productId: z.string(),
  product: z.object({
    id: z.string(),
    name: z.string(),
    category: z.string(),
    currentPrice: z.number(),
    basePrice: z.number(),
    minPrice: z.number(),
    maxPrice: z.number(),
    costPrice: z.number(),
  }),
  factors: z.object({
    demand: z.object({ value: z.number(), weight: z.number(), score: z.number() }).optional(),
    inventory: z.object({ value: z.number(), weight: z.number(), daysRemaining: z.number() }).optional(),
    velocity: z.object({ value: z.number(), weight: z.number(), trend: z.string() }).optional(),
    competitor: z.object({ value: z.number(), weight: z.number(), priceDiff: z.number().nullable() }).optional(),
    margin: z.object({ value: z.number(), weight: z.number(), currentMargin: z.number() }).optional(),
  }),
  recommendation: z.object({
    action: z.enum(['increase', 'decrease', 'maintain']),
    currentPrice: z.number(),
    suggestedPrice: z.number(),
    priceChange: z.number(),
    changePercent: z.number(),
    confidence: z.number(),
    reasons: z.array(z.string()),
  }),
  bounds: z.object({
    minPrice: z.number(),
    maxPrice: z.number(),
    minMarginPrice: z.number(),
  }),
  context: z.object({
    inventory: z.number().optional(),
    salesLast7Days: z.number().optional(),
    demandScore: z.number().optional(),
    competitorPrice: z.number().optional(),
  }),
  analyzedAt: z.string(),
});

export const config: EventConfig = {
  type: 'event',
  name: 'AIPricingDecision',
  description: 'Uses Google ADK AI agent to make final pricing decision',
  subscribes: ['pricing.demand.analyzed'],
  emits: ['pricing.decision.made'],
  input: inputSchema,
  flows: ['dynamic-pricing'],
};

// Interface for AI decision
interface AIDecision {
  action: 'increase' | 'decrease' | 'maintain';
  currentPrice: number;
  newPrice: number;
  confidence: number;
  reasoning: string;
  marketInsights?: string;
  source: string;
}

/**
 * Call the Python AI agent to get pricing decision
 */
async function callPythonAgent(data: any): Promise<AIDecision> {
  return new Promise((resolve, reject) => {
    const agentPath = path.resolve(__dirname, '../../../agents/pricing_agent.py');
    
    const pythonProcess = spawn('python', ['-c', `
import sys
import json
sys.path.insert(0, '${path.dirname(agentPath).replace(/\\/g, '/')}')
from pricing_agent import process_pricing_request

data = json.loads('''${JSON.stringify(data)}''')
result = process_pricing_request(data)
print(json.dumps(result))
`]);
    
    let stdout = '';
    let stderr = '';
    
    pythonProcess.stdout.on('data', (chunk) => {
      stdout += chunk.toString();
    });
    
    pythonProcess.stderr.on('data', (chunk) => {
      stderr += chunk.toString();
    });
    
    pythonProcess.on('close', (code) => {
      if (code !== 0) {
        reject(new Error(`Python process exited with code ${code}: ${stderr}`));
        return;
      }
      
      try {
        const result = JSON.parse(stdout.trim());
        resolve(result);
      } catch (err) {
        reject(new Error(`Failed to parse Python output: ${stdout}`));
      }
    });
    
    pythonProcess.on('error', (err) => {
      reject(err);
    });
  });
}

/**
 * Fallback decision logic if AI agent is unavailable
 */
function makeFallbackDecision(input: any): AIDecision {
  const { recommendation, product } = input;
  
  return {
    action: recommendation.action,
    currentPrice: product.currentPrice,
    newPrice: recommendation.suggestedPrice,
    confidence: recommendation.confidence * 0.9, // Slightly lower confidence for fallback
    reasoning: `Algorithm recommendation: ${recommendation.reasons.join(', ')}`,
    source: 'algorithm-fallback',
  };
}

export const handler: Handlers['AIPricingDecision'] = async (input, { emit, logger, traceId, state }) => {
  const { requestId, productId, product, recommendation } = input;
  
  logger.info('Requesting AI pricing decision', { 
    productId,
    currentPrice: product.currentPrice,
    suggestedPrice: recommendation.suggestedPrice,
    traceId,
  });

  let decision: any;

  try {
    // Check if GEMINI_API_KEY is available
    if (!process.env.GEMINI_API_KEY) {
      logger.warn('GEMINI_API_KEY not set, using fallback decision', { traceId });
      decision = {
        requestId,
        productId,
        decision: makeFallbackDecision(input),
        context: {
          demandScore: input.context?.demandScore || 50,
          inventoryLevel: input.context?.inventory || 0,
          competitorPrice: input.context?.competitorPrice,
        },
        decidedAt: new Date().toISOString(),
      };
    } else {
      // Call Python AI agent
      try {
        decision = await callPythonAgent(input);
      } catch (pythonError: any) {
        logger.warn('Python agent failed, using fallback', { 
          error: pythonError.message,
          traceId,
        });
        decision = {
          requestId,
          productId,
          decision: makeFallbackDecision(input),
          context: {
            demandScore: input.context?.demandScore || 50,
            inventoryLevel: input.context?.inventory || 0,
            competitorPrice: input.context?.competitorPrice,
          },
          decidedAt: new Date().toISOString(),
        };
      }
    }

    // Store decision in state
    await state.set('pricing-requests', requestId, {
      status: 'ai-decision-made',
      decision: decision.decision,
      decidedAt: new Date().toISOString(),
    });

    logger.info('AI pricing decision made', { 
      productId,
      action: decision.decision?.action,
      newPrice: decision.decision?.newPrice,
      confidence: decision.decision?.confidence,
      source: decision.decision?.source,
      traceId,
    });

    // Emit to Firebase update step
    await emit({
      topic: 'pricing.decision.made',
      data: decision,
    });

  } catch (error: any) {
    logger.error('AI pricing decision failed', { 
      productId, 
      error: error.message,
      traceId,
    });
    
    // Use fallback and continue the flow
    decision = {
      requestId,
      productId,
      decision: makeFallbackDecision(input),
      context: {
        demandScore: input.context?.demandScore || 50,
        inventoryLevel: input.context?.inventory || 0,
        competitorPrice: input.context?.competitorPrice,
      },
      decidedAt: new Date().toISOString(),
    };

    await emit({
      topic: 'pricing.decision.made',
      data: decision,
    });
  }
};
