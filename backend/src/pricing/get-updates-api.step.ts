import type { ApiRouteConfig, Handlers } from 'motia';
import { z } from 'zod';
import { getRecentPriceChanges } from '../services/firebase.service';

export const config: ApiRouteConfig = {
  type: 'api',
  name: 'GetPricingUpdates',
  description: 'Get recent pricing updates from Firebase',
  path: '/pricing/updates',
  method: 'GET',
  emits: [],
  flows: ['dynamic-pricing'],
};

export const handler: Handlers['GetPricingUpdates'] = async (req, { logger, traceId }) => {
  logger.info('Fetching pricing updates from Firebase', { traceId });

  try {
    // Get recent price changes from Firebase
    const priceChanges = await getRecentPriceChanges(50);
    
    // Transform to updates format
    const updates = priceChanges.map(pc => ({
      id: pc.id,
      productId: pc.productId,
      action: pc.newPrice > pc.oldPrice ? 'increase' : pc.newPrice < pc.oldPrice ? 'decrease' : 'maintain',
      oldPrice: pc.oldPrice,
      newPrice: pc.newPrice,
      priceChange: Math.round((pc.newPrice - pc.oldPrice) * 100) / 100,
      changePercent: Math.round((pc.newPrice - pc.oldPrice) / pc.oldPrice * 100 * 100) / 100,
      confidence: pc.confidence,
      reasoning: pc.reason,
      demandScore: pc.demandScore,
      inventoryLevel: pc.inventoryLevel,
      timestamp: pc.timestamp instanceof Date ? pc.timestamp.toISOString() : pc.timestamp,
    }));

    return {
      status: 200,
      body: {
        success: true,
        data: {
          updates,
          totalCount: updates.length,
          lastUpdated: updates[0]?.timestamp || null,
        },
      },
    };

  } catch (error: any) {
    logger.error('Failed to fetch pricing updates', { error: error.message, traceId });
    return {
      status: 500,
      body: {
        success: false,
        error: 'Failed to fetch pricing updates',
      },
    };
  }
};
