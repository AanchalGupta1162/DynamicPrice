import type { ApiRouteConfig, Handlers } from 'motia';
import { z } from 'zod';
import { getProduct, updateProductPrice, recordPriceChange } from '../services/firebase.service';

// Request body schema for manual price update
const updatePriceSchema = z.object({
  productId: z.string().min(1),
  newPrice: z.number().positive(),
  reason: z.string().min(1).default('Manual price update'),
});

export const config: ApiRouteConfig = {
  type: 'api',
  name: 'UpdatePriceAPI',
  description: 'Manually update a product price (admin override)',
  path: '/pricing/update',
  method: 'POST',
  bodySchema: updatePriceSchema,
  emits: ['pricing.manually.updated'],
  flows: ['dynamic-pricing'],
  responseSchema: {
    200: z.object({
      success: z.boolean(),
      productId: z.string(),
      oldPrice: z.number(),
      newPrice: z.number(),
      message: z.string(),
    }),
    400: z.object({
      error: z.string(),
    }),
    404: z.object({
      error: z.string(),
    }),
    500: z.object({
      error: z.string(),
    }),
  },
};

export const handler: Handlers['UpdatePriceAPI'] = async (req, { emit, logger, traceId }) => {
  const { productId, newPrice, reason } = req.body;
  
  logger.info('Manual price update requested', { 
    productId, 
    newPrice, 
    reason,
    traceId,
  });

  try {
    // Get current product
    const product = await getProduct(productId);
    
    if (!product) {
      return {
        status: 404,
        body: {
          error: `Product not found: ${productId}`,
        },
      };
    }

    // Validate price bounds
    if (newPrice < product.minPrice || newPrice > product.maxPrice) {
      return {
        status: 400,
        body: {
          error: `Price must be between $${product.minPrice} and $${product.maxPrice}`,
        },
      };
    }

    const oldPrice = product.currentPrice;

    // Update the price
    await updateProductPrice(productId, newPrice);

    // Record the price change
    await recordPriceChange({
      productId,
      oldPrice,
      newPrice,
      reason: `[MANUAL] ${reason}`,
      demandScore: 0, // Manual updates don't have demand score
      inventoryLevel: 0,
      confidence: 1.0, // Manual = 100% confidence
      timestamp: new Date(),
    });

    // Emit event for tracking
    await emit({
      topic: 'pricing.manually.updated',
      data: {
        productId,
        oldPrice,
        newPrice,
        reason,
        updatedBy: 'admin',
        timestamp: new Date().toISOString(),
      },
    });

    logger.info('Price manually updated', { 
      productId, 
      oldPrice, 
      newPrice,
      traceId,
    });

    return {
      status: 200,
      body: {
        success: true,
        productId,
        oldPrice,
        newPrice,
        message: `Price updated from $${oldPrice.toFixed(2)} to $${newPrice.toFixed(2)}`,
      },
    };
  } catch (error: any) {
    logger.error('Failed to update price', { 
      productId, 
      error: error.message,
      traceId,
    });

    return {
      status: 500,
      body: {
        error: `Failed to update price: ${error.message}`,
      },
    };
  }
};
