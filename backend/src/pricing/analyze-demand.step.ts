import type { EventConfig, Handlers } from 'motia';
import { z } from 'zod';

// Input schema from collect-data step
const inputSchema = z.object({
  requestId: z.string(),
  productId: z.string(),
  forceUpdate: z.boolean().optional(),
  timestamp: z.string(),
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
  inventory: z.object({
    quantity: z.number(),
    reorderLevel: z.number(),
    daysOfInventory: z.number(),
    isLowStock: z.boolean(),
  }),
  sales: z.object({
    last7Days: z.number(),
    last30Days: z.number(),
    velocityDaily: z.number(),
    trend: z.string(),
    velocityTrend: z.string(),
  }),
  demand: z.object({
    score: z.number(),
    externalSignal: z.number().optional(),
    combinedScore: z.number(),
  }),
  competitor: z.object({
    price: z.number().optional(),
    priceDiff: z.number().nullable(),
  }),
  priceHistory: z.array(z.object({
    oldPrice: z.number(),
    newPrice: z.number(),
    changePercent: z.number(),
    reason: z.string(),
  })),
});

export const config: EventConfig = {
  type: 'event',
  name: 'AnalyzeDemand',
  description: 'Analyzes demand signals and calculates pricing factors',
  subscribes: ['pricing.data.collected'],
  emits: ['pricing.demand.analyzed'],
  input: inputSchema,
  flows: ['dynamic-pricing'],
};

// Pricing factor weights
const WEIGHTS = {
  demand: 0.30,        // How much demand affects price
  inventory: 0.25,     // How much inventory level affects price
  velocity: 0.20,      // How sales velocity affects price
  competitor: 0.15,    // How competitor pricing affects price
  margin: 0.10,        // Minimum margin protection
};

export const handler: Handlers['AnalyzeDemand'] = async (input, { emit, logger, traceId, state }) => {
  const { requestId, productId, product, inventory, sales, demand, competitor } = input;
  
  logger.info('Analyzing demand and pricing factors', { productId, requestId, traceId });

  try {
    // === Calculate individual pricing factors ===
    
    // 1. DEMAND FACTOR (-1 to +1)
    // High demand (>70) = positive factor (increase price)
    // Low demand (<30) = negative factor (decrease price)
    const demandFactor = (demand.combinedScore - 50) / 50; // Normalize to -1 to +1
    
    // 2. INVENTORY FACTOR (-1 to +1)
    // Low inventory = positive factor (increase price to slow sales)
    // High inventory = negative factor (decrease price to move stock)
    let inventoryFactor = 0;
    if (inventory.daysOfInventory < 7) {
      inventoryFactor = 0.8; // Very low stock - increase price significantly
    } else if (inventory.daysOfInventory < 14) {
      inventoryFactor = 0.4; // Low stock - increase price moderately
    } else if (inventory.daysOfInventory > 60) {
      inventoryFactor = -0.6; // Excess stock - decrease price
    } else if (inventory.daysOfInventory > 30) {
      inventoryFactor = -0.3; // High stock - slight decrease
    }
    
    // Amplify if below reorder level
    if (inventory.isLowStock) {
      inventoryFactor = Math.min(inventoryFactor + 0.3, 1.0);
    }
    
    // 3. VELOCITY FACTOR (-1 to +1)
    // Accelerating sales = positive factor
    // Decelerating sales = negative factor
    let velocityFactor = 0;
    if (sales.velocityTrend === 'accelerating') {
      velocityFactor = 0.4; // Sales increasing - can increase price
    } else if (sales.velocityTrend === 'decelerating') {
      velocityFactor = -0.4; // Sales decreasing - consider decreasing price
    }
    
    // 4. COMPETITOR FACTOR (-1 to +1)
    // If we're more expensive = negative factor
    // If we're cheaper = positive factor (room to increase)
    let competitorFactor = 0;
    if (competitor.price && competitor.priceDiff !== null) {
      if (competitor.priceDiff > 10) {
        competitorFactor = -0.5; // We're 10%+ more expensive
      } else if (competitor.priceDiff > 5) {
        competitorFactor = -0.25; // We're 5-10% more expensive
      } else if (competitor.priceDiff < -10) {
        competitorFactor = 0.4; // We're 10%+ cheaper - room to increase
      } else if (competitor.priceDiff < -5) {
        competitorFactor = 0.2; // We're 5-10% cheaper
      }
    }
    
    // 5. MARGIN PROTECTION
    // Ensure we don't go below minimum margin
    const minMarginPrice = product.costPrice * 1.15; // 15% minimum margin
    const currentMargin = (product.currentPrice - product.costPrice) / product.costPrice;
    
    let marginFactor = 0;
    if (currentMargin < 0.20) {
      marginFactor = 0.3; // Low margin - push price up
    } else if (currentMargin > 0.50) {
      marginFactor = -0.1; // High margin - some room to decrease
    }
    
    // === Calculate weighted price adjustment ===
    const weightedAdjustment = 
      (demandFactor * WEIGHTS.demand) +
      (inventoryFactor * WEIGHTS.inventory) +
      (velocityFactor * WEIGHTS.velocity) +
      (competitorFactor * WEIGHTS.competitor) +
      (marginFactor * WEIGHTS.margin);
    
    // Convert to percentage adjustment (-15% to +15% max)
    const maxAdjustment = 0.15;
    const adjustmentPercent = Math.max(-maxAdjustment, Math.min(maxAdjustment, weightedAdjustment * 0.20));
    
    // Calculate suggested price
    let suggestedPrice = product.currentPrice * (1 + adjustmentPercent);
    
    // Enforce bounds
    suggestedPrice = Math.max(product.minPrice, Math.min(product.maxPrice, suggestedPrice));
    suggestedPrice = Math.max(minMarginPrice, suggestedPrice); // Ensure minimum margin
    
    // Round to 2 decimal places
    suggestedPrice = Math.round(suggestedPrice * 100) / 100;
    
    // Calculate confidence based on data quality
    let confidence = 0.5; // Base confidence
    if (sales.last7Days > 10) confidence += 0.15; // Good sales data
    if (demand.externalSignal !== undefined) confidence += 0.10; // External validation
    if (competitor.price) confidence += 0.10; // Competitor data
    if (inventory.quantity > 0) confidence += 0.10; // Have inventory data
    confidence = Math.min(0.95, confidence);
    
    // Determine action
    const priceChange = suggestedPrice - product.currentPrice;
    const changePercent = (priceChange / product.currentPrice) * 100;
    
    let action: 'increase' | 'decrease' | 'maintain' = 'maintain';
    if (Math.abs(changePercent) < 1) {
      action = 'maintain';
      suggestedPrice = product.currentPrice; // Don't change for tiny adjustments
    } else if (changePercent > 0) {
      action = 'increase';
    } else {
      action = 'decrease';
    }
    
    // Build reasoning
    const reasons: string[] = [];
    if (Math.abs(demandFactor) > 0.3) {
      reasons.push(demandFactor > 0 ? 'High demand' : 'Low demand');
    }
    if (Math.abs(inventoryFactor) > 0.3) {
      reasons.push(inventoryFactor > 0 ? 'Low inventory' : 'Excess inventory');
    }
    if (Math.abs(velocityFactor) > 0.2) {
      reasons.push(velocityFactor > 0 ? 'Increasing sales velocity' : 'Decreasing sales velocity');
    }
    if (Math.abs(competitorFactor) > 0.2) {
      reasons.push(competitorFactor > 0 ? 'Priced below competitors' : 'Priced above competitors');
    }
    
    const analysis = {
      requestId,
      productId,
      product,
      
      // Analysis results
      factors: {
        demand: { value: demandFactor, weight: WEIGHTS.demand, score: demand.combinedScore },
        inventory: { value: inventoryFactor, weight: WEIGHTS.inventory, daysRemaining: inventory.daysOfInventory },
        velocity: { value: velocityFactor, weight: WEIGHTS.velocity, trend: sales.velocityTrend },
        competitor: { value: competitorFactor, weight: WEIGHTS.competitor, priceDiff: competitor.priceDiff },
        margin: { value: marginFactor, weight: WEIGHTS.margin, currentMargin: Math.round(currentMargin * 100) },
      },
      
      // Recommendation
      recommendation: {
        action,
        currentPrice: product.currentPrice,
        suggestedPrice,
        priceChange: Math.round(priceChange * 100) / 100,
        changePercent: Math.round(changePercent * 100) / 100,
        confidence,
        reasons,
      },
      
      // Bounds
      bounds: {
        minPrice: product.minPrice,
        maxPrice: product.maxPrice,
        minMarginPrice: Math.round(minMarginPrice * 100) / 100,
      },
      
      // Context
      context: {
        inventory: inventory.quantity,
        salesLast7Days: sales.last7Days,
        demandScore: demand.combinedScore,
        competitorPrice: competitor.price,
      },
      
      analyzedAt: new Date().toISOString(),
    };

    // Store analysis
    await state.set('pricing-requests', requestId, {
      status: 'demand-analyzed',
      analysis,
      analyzedAt: new Date().toISOString(),
    });

    logger.info('Demand analysis complete', { 
      productId,
      action,
      currentPrice: product.currentPrice,
      suggestedPrice,
      changePercent: Math.round(changePercent * 100) / 100,
      confidence,
      traceId,
    });

    // Emit to AI agent for final decision
    await emit({
      topic: 'pricing.demand.analyzed',
      data: analysis,
    });

  } catch (error: any) {
    logger.error('Failed to analyze demand', { 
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
