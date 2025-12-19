import type { EventConfig, Handlers } from 'motia';
import { z } from 'zod';
import { getPricingData, getProduct, getInventory, getRecentSalesVolume } from '../services/firebase.service';

// Input schema from API trigger
const inputSchema = z.object({
  productId: z.string(),
  forceUpdate: z.boolean().optional(),
  competitorPrice: z.number().optional(),
  externalDemandSignal: z.number().optional(),
  requestId: z.string(),
  timestamp: z.string(),
});

export const config: EventConfig = {
  type: 'event',
  name: 'CollectPricingData',
  description: 'Collects all relevant data for price analysis from Firebase and external sources',
  subscribes: ['pricing.analysis.requested'],
  emits: ['pricing.data.collected'],
  input: inputSchema,
  flows: ['dynamic-pricing'],
};

export const handler: Handlers['CollectPricingData'] = async (input, { emit, logger, traceId, state }) => {
  const { productId, forceUpdate, competitorPrice, externalDemandSignal, requestId } = input;
  
  logger.info('Collecting pricing data', { productId, requestId, traceId });

  try {
    // Fetch product and related data from Firebase
    const pricingData = await getPricingData(productId);
    
    if (!pricingData) {
      logger.error('Product not found for pricing analysis', { productId, traceId });
      return; // Don't emit, workflow stops
    }

    const { product, inventory, salesLast7Days, salesTrend, demandScore, recentPriceChanges } = pricingData;

    // Get additional sales metrics
    const salesLast30Days = await getRecentSalesVolume(productId, 30);
    
    // Calculate velocity (sales per day)
    const salesVelocity7d = salesLast7Days / 7;
    const salesVelocity30d = salesLast30Days / 30;
    
    // Determine if velocity is increasing or decreasing
    const velocityTrend = salesVelocity7d > salesVelocity30d * 1.1 ? 'accelerating' 
      : salesVelocity7d < salesVelocity30d * 0.9 ? 'decelerating' 
      : 'stable';

    // Calculate days of inventory remaining
    const daysOfInventory = inventory && salesVelocity7d > 0 
      ? Math.round(inventory.quantity / salesVelocity7d) 
      : 999;

    // Compile collected data
    const collectedData = {
      // Request context
      requestId,
      productId,
      forceUpdate,
      timestamp: new Date().toISOString(),
      
      // Product info
      product: {
        id: product.id,
        name: product.name,
        category: product.category,
        currentPrice: product.currentPrice,
        basePrice: product.basePrice,
        minPrice: product.minPrice,
        maxPrice: product.maxPrice,
        costPrice: product.costPrice,
      },
      
      // Inventory data
      inventory: {
        quantity: inventory?.quantity || 0,
        reorderLevel: inventory?.reorderLevel || 10,
        daysOfInventory,
        isLowStock: inventory ? inventory.quantity <= inventory.reorderLevel : false,
      },
      
      // Sales data
      sales: {
        last7Days: salesLast7Days,
        last30Days: salesLast30Days,
        velocityDaily: Math.round(salesVelocity7d * 100) / 100,
        trend: salesTrend,
        velocityTrend,
      },
      
      // Demand indicators
      demand: {
        score: demandScore,
        externalSignal: externalDemandSignal,
        combinedScore: externalDemandSignal 
          ? Math.round((demandScore + externalDemandSignal) / 2)
          : demandScore,
      },
      
      // Competitor data
      competitor: {
        price: competitorPrice,
        priceDiff: competitorPrice 
          ? Math.round((product.currentPrice - competitorPrice) / competitorPrice * 100 * 100) / 100
          : null,
      },
      
      // Recent price changes for context
      priceHistory: recentPriceChanges.slice(0, 3).map(pc => ({
        oldPrice: pc.oldPrice,
        newPrice: pc.newPrice,
        changePercent: Math.round((pc.newPrice - pc.oldPrice) / pc.oldPrice * 100 * 100) / 100,
        reason: pc.reason,
      })),
    };

    // Store in state for debugging/tracking
    await state.set('pricing-requests', requestId, {
      status: 'data-collected',
      data: collectedData,
      collectedAt: new Date().toISOString(),
    });

    logger.info('Pricing data collected successfully', { 
      productId, 
      currentPrice: product.currentPrice,
      inventory: inventory?.quantity,
      demandScore,
      traceId,
    });

    // Emit to next step
    await emit({
      topic: 'pricing.data.collected',
      data: collectedData,
    });

  } catch (error: any) {
    logger.error('Failed to collect pricing data', { 
      productId, 
      error: error.message,
      traceId,
    });
    
    // Store error in state
    await state.set('pricing-requests', requestId, {
      status: 'error',
      error: error.message,
      failedAt: new Date().toISOString(),
    });
  }
};
