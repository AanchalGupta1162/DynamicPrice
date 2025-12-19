import type { ApiRouteConfig, Handlers } from 'motia';
import { z } from 'zod';

// Request body schema
const analyzeRequestSchema = z.object({
  productId: z.string().min(1, 'Product ID is required'),
  forceUpdate: z.boolean().optional().default(false),
  competitorPrice: z.number().positive().optional(),
  externalDemandSignal: z.number().min(0).max(100).optional(),
});

export const config: ApiRouteConfig = {
  type: 'api',
  name: 'AnalyzePriceAPI',
  description: 'Triggers dynamic price analysis for a product',
  path: '/pricing/analyze',
  method: 'POST',
  bodySchema: analyzeRequestSchema,
  emits: ['pricing.analysis.requested'],
  flows: ['dynamic-pricing'],
  responseSchema: {
    202: z.object({
      success: z.boolean(),
      message: z.string(),
      requestId: z.string(),
      productId: z.string(),
      status: z.string(),
    }),
    400: z.object({
      error: z.string(),
      details: z.string().optional(),
    }),
    500: z.object({
      error: z.string(),
    }),
  },
};

export const handler: Handlers['AnalyzePriceAPI'] = async (req, { emit, logger, traceId }) => {
  const { productId, forceUpdate, competitorPrice, externalDemandSignal } = req.body;
  
  logger.info('Price analysis requested', { 
    productId, 
    forceUpdate, 
    traceId,
    hasCompetitorPrice: !!competitorPrice,
    hasExternalSignal: !!externalDemandSignal,
  });

  try {
    // Emit event to start the pricing workflow
    await emit({
      topic: 'pricing.analysis.requested',
      data: {
        productId,
        forceUpdate: forceUpdate || false,
        competitorPrice,
        externalDemandSignal,
        requestId: traceId,
        timestamp: new Date().toISOString(),
      },
    });

    logger.info('Price analysis workflow triggered', { productId, traceId });

    return {
      status: 202,
      body: {
        success: true,
        message: 'Price analysis started. Results will be available shortly.',
        requestId: traceId,
        productId,
        status: 'processing',
      },
    };
  } catch (error: any) {
    logger.error('Failed to trigger price analysis', { 
      productId, 
      error: error.message,
      traceId,
    });

    return {
      status: 500,
      body: {
        error: `Failed to start price analysis: ${error.message}`,
      },
    };
  }
};
