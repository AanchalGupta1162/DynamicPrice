import type { ApiRouteConfig, Handlers } from 'motia';
import { z } from 'zod';
import { getProduct, getInventory, getPriceHistory, getPricingData } from '../services/firebase.service';

export const config: ApiRouteConfig = {
  type: 'api',
  name: 'GetProductPriceAPI',
  description: 'Get current price and pricing data for a product',
  path: '/pricing/:productId',
  method: 'GET',
  emits: [],
  flows: ['dynamic-pricing'],
  responseSchema: {
    200: z.object({
      productId: z.string(),
      name: z.string(),
      currentPrice: z.number(),
      basePrice: z.number(),
      minPrice: z.number(),
      maxPrice: z.number(),
      priceChange24h: z.number(),
      inventory: z.object({
        quantity: z.number(),
        reorderLevel: z.number(),
      }).nullable(),
      demandScore: z.number(),
      salesTrend: z.string(),
      lastUpdated: z.string(),
      recentPriceChanges: z.array(z.object({
        oldPrice: z.number(),
        newPrice: z.number(),
        reason: z.string(),
        timestamp: z.string(),
      })),
    }),
    404: z.object({
      error: z.string(),
    }),
    500: z.object({
      error: z.string(),
    }),
  },
};

export const handler: Handlers['GetProductPriceAPI'] = async (req, { logger, traceId }) => {
  const productId = req.params.productId;
  
  logger.info('Getting product price data', { productId, traceId });

  try {
    const pricingData = await getPricingData(productId);
    
    if (!pricingData) {
      logger.warn('Product not found', { productId, traceId });
      return {
        status: 404,
        body: {
          error: `Product not found: ${productId}`,
        },
      };
    }

    const { product, inventory, salesLast7Days, salesTrend, demandScore, recentPriceChanges } = pricingData;

    // Calculate 24h price change
    const priceChange24h = recentPriceChanges.length > 0
      ? ((product.currentPrice - recentPriceChanges[0].oldPrice) / recentPriceChanges[0].oldPrice) * 100
      : 0;

    logger.info('Product price data retrieved', { 
      productId, 
      currentPrice: product.currentPrice,
      demandScore,
      traceId,
    });

    return {
      status: 200,
      body: {
        productId: product.id,
        name: product.name,
        currentPrice: product.currentPrice,
        basePrice: product.basePrice,
        minPrice: product.minPrice,
        maxPrice: product.maxPrice,
        priceChange24h: Math.round(priceChange24h * 100) / 100,
        inventory: inventory ? {
          quantity: inventory.quantity,
          reorderLevel: inventory.reorderLevel,
        } : null,
        demandScore,
        salesTrend,
        lastUpdated: product.updatedAt?.toString() || new Date().toISOString(),
        recentPriceChanges: recentPriceChanges.slice(0, 5).map(pc => ({
          oldPrice: pc.oldPrice,
          newPrice: pc.newPrice,
          reason: pc.reason,
          timestamp: pc.timestamp?.toString() || new Date().toISOString(),
        })),
      },
    };
  } catch (error: any) {
    logger.error('Failed to get product price', { 
      productId, 
      error: error.message,
      traceId,
    });

    return {
      status: 500,
      body: {
        error: `Failed to get product price: ${error.message}`,
      },
    };
  }
};
