import type { EventConfig, Handlers } from 'motia';
import { z } from 'zod';
import { updateProductPrice, recordPriceChange, getProduct } from '../services/firebase.service';

// Input from AI pricing agent
const inputSchema = z.object({
  requestId: z.string(),
  productId: z.string(),
  decision: z.object({
    action: z.enum(['increase', 'decrease', 'maintain']),
    currentPrice: z.number(),
    newPrice: z.number(),
    confidence: z.number(),
    reasoning: z.string(),
    marketInsights: z.string().optional(),
    source: z.string().optional(),
  }),
  context: z.object({
    demandScore: z.number(),
    inventoryLevel: z.number(),
    competitorPrice: z.number().optional(),
  }),
  decidedAt: z.string(),
});

export const config: EventConfig = {
  type: 'event',
  name: 'UpdateFirebasePrice',
  description: 'Updates the product price in Firebase and records the change',
  subscribes: ['pricing.decision.made'],
  emits: ['pricing.updated'],
  input: inputSchema,
  flows: ['dynamic-pricing'],
};

export const handler: Handlers['UpdateFirebasePrice'] = async (input, { emit, logger, traceId, state }) => {
  const { requestId, productId, decision, context } = input;
  
  logger.info('Updating price in Firebase', { 
    productId, 
    action: decision.action,
    newPrice: decision.newPrice,
    traceId,
  });

  try {
    // Get current product to verify
    const product = await getProduct(productId);
    
    if (!product) {
      logger.error('Product not found for price update', { productId, traceId });
      return;
    }

    // Skip update if maintaining price
    if (decision.action === 'maintain') {
      logger.info('Price maintained - no update needed', { 
        productId, 
        currentPrice: decision.currentPrice,
        traceId,
      });
      
      // Still emit event for tracking
      await emit({
        topic: 'pricing.updated',
        data: {
          requestId,
          productId,
          productName: product.name,
          action: 'maintain',
          oldPrice: decision.currentPrice,
          newPrice: decision.currentPrice,
          priceChange: 0,
          changePercent: 0,
          confidence: decision.confidence,
          reasoning: decision.reasoning,
          demandScore: context.demandScore,
          inventoryLevel: context.inventoryLevel,
          updatedAt: new Date().toISOString(),
        },
      });
      
      return;
    }

    // Validate new price against bounds
    const newPrice = Math.max(
      product.minPrice, 
      Math.min(product.maxPrice, decision.newPrice)
    );

    // Only update if price actually changed
    if (Math.abs(newPrice - product.currentPrice) < 0.01) {
      logger.info('Price change too small - skipping update', { 
        productId, 
        currentPrice: product.currentPrice,
        newPrice,
        traceId,
      });
      return;
    }

    const oldPrice = product.currentPrice;
    const priceChange = newPrice - oldPrice;
    const changePercent = (priceChange / oldPrice) * 100;

    // Update product price in Firebase
    await updateProductPrice(productId, newPrice);

    // Record price history
    await recordPriceChange({
      productId,
      oldPrice,
      newPrice,
      reason: decision.reasoning,
      demandScore: context.demandScore,
      inventoryLevel: context.inventoryLevel,
      competitorPrice: context.competitorPrice,
      confidence: decision.confidence,
      timestamp: new Date(),
    });

    // Update state for request tracking
    await state.set('pricing-requests', requestId, {
      status: 'completed',
      result: {
        action: decision.action,
        oldPrice,
        newPrice,
        priceChange,
        changePercent,
      },
      completedAt: new Date().toISOString(),
    });

    logger.info('Price updated successfully', { 
      productId,
      oldPrice,
      newPrice,
      changePercent: Math.round(changePercent * 100) / 100,
      confidence: decision.confidence,
      traceId,
    });

    // Emit completion event
    await emit({
      topic: 'pricing.updated',
      data: {
        requestId,
        productId,
        productName: product.name,
        action: decision.action,
        oldPrice,
        newPrice,
        priceChange: Math.round(priceChange * 100) / 100,
        changePercent: Math.round(changePercent * 100) / 100,
        confidence: decision.confidence,
        reasoning: decision.reasoning,
        demandScore: context.demandScore,
        inventoryLevel: context.inventoryLevel,
        updatedAt: new Date().toISOString(),
      },
    });

  } catch (error: any) {
    logger.error('Failed to update price in Firebase', { 
      productId, 
      error: error.message,
      traceId,
    });
    
    await state.set('pricing-requests', requestId, {
      status: 'error',
      error: error.message,
      failedAt: new Date().toISOString(),
    });
  }
};
